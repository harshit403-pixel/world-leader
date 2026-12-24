import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { test } from "node:test";
import * as crypto from "node:crypto";
import { NextResponse } from "next/server.js";
import { PGlite } from "@electric-sql/pglite";

// Execute the real handlers, game logic, cookie signing and schema with an
// in-memory database and request-local cookie adapter. Never load project .env.
test("API separation, privacy, voting rules and round transitions", async (t) => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");
  const context = vm.createContext({
    console, Buffer, Date, URL, Request, Response, AbortSignal,
    fetch: async () => Response.json({ success: true, hostname: "vote.test", action: "vote", challenge_ts: new Date().toISOString() }),
    process: { env: { NODE_ENV: "production", TURNSTILE_SECRET_KEY: "test-only-secret", NEXT_PUBLIC_SITE_URL: "https://vote.test", VOTE_SECRET: "isolated-test-secret", ADMIN_KEY: "test-admin", MAX_VOTES_PER_IP: "2" } },
  });
  let jar = new Map();
  let writes = [];
  let forbidCookies = false;
  let database;
  const queries = [];
  const modules = new Map();
  function synthetic(id, exports) {
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
    }, { context, identifier: id });
  }
  const mocks = {
    "server-only": {},
    "node:crypto": crypto,
    "next/server": { NextResponse },
    "next/headers": { cookies: async () => {
      assert.equal(forbidCookies, false, "public state must not access cookies");
      return {
        get: (key) => jar.has(key) ? { value: jar.get(key) } : undefined,
        set: (key, value, options) => { jar.set(key, value); writes.push(options); },
      };
    } },
    "@electric-sql/pglite": { PGlite: { create: async () => {
      database = await PGlite.create();
      const query = database.query.bind(database);
      database.query = (sql, params) => { queries.push(sql); return query(sql, params); };
      return database;
    } } },
  };
  async function load(specifier, parent = path.join(root, "entry.ts")) {
    const id = specifier in mocks ? specifier : specifier.startsWith("@/")
      ? path.join(root, specifier.slice(2)) : path.resolve(path.dirname(parent), specifier);
    const file = id in mocks || path.extname(id) ? id : `${id}.ts`;
    if (modules.has(file)) return modules.get(file);
    let module;
    if (file in mocks) module = synthetic(file, mocks[file]);
    else if (file.endsWith(".json")) module = synthetic(file, { default: JSON.parse(await readFile(file, "utf8")) });
    else module = new vm.SourceTextModule(stripTypeScriptTypes(await readFile(file, "utf8"), { mode: "transform" }), {
      context, identifier: file,
      importModuleDynamically: async (name, ref) => {
        const dependency = await load(name, ref.identifier);
        if (dependency.status === "unlinked") await dependency.link(link);
        if (dependency.status === "linked") await dependency.evaluate();
        return dependency;
      },
    });
    modules.set(file, module);
    return module;
  }
  const link = (name, ref) => load(name, ref.identifier);
  async function entry(file) {
    const module = await load(`@/${file}`);
    await module.link(link);
    await module.evaluate();
    return module.namespace;
  }
  const state = await entry("app/api/state/route.ts");
  const personal = await entry("app/api/my-vote/route.ts");
  const vote = await entry("app/api/vote/route.ts");
  const admin = await entry("app/api/admin/route.ts");
  const history = await entry("app/api/results/route.ts");
  const historyRequest = (id) => new Request(`http://test/api/results?gameId=${id}`);
  const request = (body, headers = {}) => new Request("http://test/api", {
    method: "POST", headers: { "content-type": "application/json", "x-real-ip": "192.0.2.1", ...headers }, body: JSON.stringify({ turnstileToken: "test-token", ...body }),
  });
  function privateResponse(response) {
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("cdn-cache-control"), "no-store");
    assert.equal(response.headers.get("vercel-cdn-cache-control"), "no-store");
  }
  try {
    await t.test("admin authentication and validation remain private", async () => {
      const unauthorized = await admin.POST(request({ action: "start" }));
      assert.equal(unauthorized.status, 401);
      privateResponse(unauthorized);
      const invalid = await admin.POST(request({ action: "start", hours: -1 }, { "x-admin-key": "test-admin" }));
      assert.equal(invalid.status, 400);
      privateResponse(invalid);
      const started = await admin.POST(request({ action: "start", hours: 12 }, { "x-admin-key": "test-admin" }));
      assert.equal(started.status, 200);
      privateResponse(started);
    });
    await t.test("public state has only shared fields, shared cache headers, and no cookie/vote lookup", async () => {
      forbidCookies = true;
      queries.length = 0;
      const response = await state.GET();
      forbidCookies = false;
      assert.equal(response.status, 200);
      assert.equal(response.headers.has("set-cookie"), false);
      assert.equal(response.headers.get("vercel-cdn-cache-control"), "public, s-maxage=5, stale-while-revalidate=5");
      assert.deepEqual(Object.keys(await response.json()).sort(), ["phase", "gameId", "now", "endsAt", "tallies", "totalVotes", "finalists", "winner"].sort());
      assert.equal(queries.some((sql) => /from votes\b/.test(sql)), false);
    });
    await t.test("personal state establishes and reuses the existing signed cookie without leaderboard queries", async () => {
      queries.length = 0;
      const response = await personal.GET();
      privateResponse(response);
      const data = await response.json();
      assert.equal(data.myVote, null);
      assert.deepEqual(Object.keys(data).sort(), ["gameId", "myVote", "phase"]);
      assert.equal(writes.length, 1);
      assert.equal(writes[0].httpOnly, true);
      assert.equal(writes[0].secure, true);
      assert.equal(writes[0].sameSite, "lax");
      assert.equal(queries.some((sql) => /from tallies\b/.test(sql)), false);
      writes = [];
      await personal.GET();
      assert.equal(writes.length, 0);
    });
    await t.test("missing verification is rejected before any database query", async () => {
      queries.length = 0;
      const response = await vote.POST(request({ country: "in", turnstileToken: "" }));
      assert.equal(response.status, 403);
      privateResponse(response);
      assert.equal(queries.length, 0);
    });
    await t.test("validation, one vote per browser, and IP limits remain enforced", async () => {
      const malformed = await vote.POST(request({}));
      assert.equal(malformed.status, 400);
      privateResponse(malformed);
      const invalid = await vote.POST(request({ country: "not-a-country" }));
      assert.equal(invalid.status, 400);
      privateResponse(invalid);
      const accepted = await vote.POST(request({ country: "in" }));
      assert.equal(accepted.status, 200);
      privateResponse(accepted);
      assert.equal((await accepted.json()).myVote, "in");
      const duplicate = await vote.POST(request({ country: "us" }));
      assert.equal(duplicate.status, 409);
      privateResponse(duplicate);
      const firstBrowser = jar;
      jar = new Map();
      const missing = await vote.POST(request({ country: "us" }));
      assert.equal(missing.status, 401);
      privateResponse(missing);
      await personal.GET();
      assert.equal((await vote.POST(request({ country: "us" }))).status, 200);
      jar = new Map();
      await personal.GET();
      const limited = await vote.POST(request({ country: "us" }));
      assert.equal(limited.status, 429);
      privateResponse(limited);
      jar = firstBrowser;
    });
    await t.test("historical results reject invalid and unfinished games privately", async () => {
      for (const id of ["bad", "0", "-1"]) {
        const response = await history.GET(historyRequest(id));
        assert.equal(response.status, 400);
        privateResponse(response);
      }
      const active = await (await state.GET()).json();
      const response = await history.GET(historyRequest(active.gameId));
      assert.equal(response.status, 409);
      privateResponse(response);
    });
    await t.test("round transitions settle finalists/winner and allow a fresh vote in the final", async () => {
      await database.query("update games set starts_at = now() - interval '13 hours'");
      const final = await (await state.GET()).json();
      assert.equal(final.phase, "final");
      assert.equal(final.finalists.length, 10);
      assert.equal(final.finalists[0], "in");
      assert.equal(final.totalVotes, 0);
      assert.equal(final.tallies.length, 10);
      assert.equal(final.endsAt - final.now > 10 * 3600000, true);
      assert.equal(final.endsAt - final.now <= 11 * 3600000, true);
      const before = await database.query("select * from votes order by game_id, round, voter");
      const beforeTallies = await database.query("select * from tallies order by game_id, round, country");
      const beforeGame = await database.query("select * from games order by id");
      queries.length = 0;
      forbidCookies = true;
      const response = await history.GET(historyRequest(final.gameId));
      forbidCookies = false;
      assert.equal(response.status, 200);
      assert.equal(response.headers.has("set-cookie"), false);
      assert.match(response.headers.get("vercel-cdn-cache-control"), /s-maxage=3600/);
      assert.equal(queries.every(sql => /^select /i.test(sql)), true);
      const historical = await response.json();
      assert.equal(historical.tallies.length, 195);
      assert.equal(new Set(historical.tallies.map(t => t.code)).size, 195);
      assert.equal(historical.totalVotes, 2);
      assert.deepEqual(historical.finalists, final.finalists);
      assert.deepEqual(historical.tallies.slice(0, 2), [{ code: "in", votes: 1 }, { code: "us", votes: 1 }]);
      assert.equal(historical.tallies.slice(2).every(t => t.votes === 0), true);
      assert.deepEqual((await database.query("select * from votes order by game_id, round, voter")).rows, before.rows);
      assert.deepEqual((await database.query("select * from tallies order by game_id, round, country")).rows, beforeTallies.rows);
      assert.deepEqual((await database.query("select * from games order by id")).rows, beforeGame.rows);
      assert.equal((await (await personal.GET()).json()).myVote, null);
      const rejected = await vote.POST(request({ country: "zw" }));
      assert.equal(rejected.status, 409);
      const accepted = await vote.POST(request({ country: "in" }));
      assert.equal(accepted.status, 200);
      await database.query("update games set starts_at = now() - interval '25 hours'");
      const done = await (await state.GET()).json();
      assert.equal(done.phase, "done");
      assert.equal(done.winner, "in");
      assert.equal(done.tallies.length, 10);
      assert.equal(done.totalVotes, 1);
      assert.deepEqual(await (await history.GET(historyRequest(final.gameId))).json(), historical);
      assert.equal((await vote.POST(request({ country: "in" }))).status, 409);
    });
    await t.test("database failures return generic, non-cacheable errors", async () => {
      database.query = async () => { throw new Error("test database failure"); };
      for (const response of [await state.GET(), await personal.GET(), await history.GET(historyRequest(1)), await vote.POST(request({ country: "in" }))]) {
        assert.equal(response.status, 503);
        privateResponse(response);
        assert.equal((await response.text()).includes("test database failure"), false);
      }
    });
  } finally {
    await database?.close();
  }
});
