import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";

async function validator(env = {}, fetcher) {
  let calls = 0;
  const context = vm.createContext({ Date, URL, AbortSignal, process: { env: {
    NODE_ENV: "production", TURNSTILE_SECRET_KEY: "isolated-test-secret", NEXT_PUBLIC_SITE_URL: "https://vote.test", ...env,
  } }, fetch: async (url, options) => {
    calls++;
    assert.equal(url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
    assert.equal(options.cache, "no-store");
    return fetcher ? fetcher(url, options) : Response.json(valid());
  } });
  const module = new vm.SourceTextModule(stripTypeScriptTypes(await readFile("src/lib/turnstile.ts", "utf8")), { context });
  await module.link(() => new vm.SyntheticModule([], () => {}, { context }));
  await module.evaluate();
  return { verify: module.namespace.verifyTurnstile, calls: () => calls };
}
const valid = () => ({ success: true, hostname: "vote.test", action: "vote", challenge_ts: new Date().toISOString() });

test("valid token passes; missing and malformed tokens fail without outbound calls", async () => {
  const v = await validator();
  for (const token of [undefined, null, {}, "", " ", "a".repeat(2049)]) assert.equal((await v.verify(token)).status, 403);
  assert.equal(v.calls(), 0);
  assert.equal((await v.verify("token")).ok, true);
});
test("reject invalid, expired, reused, wrong-host and wrong-action responses", async () => {
  for (const response of [
    { success: false, "error-codes": ["invalid-input-response"] },
    { success: false, "error-codes": ["timeout-or-duplicate"] },
    { ...valid(), hostname: "evil.test" }, { ...valid(), action: "login" },
    { ...valid(), action: undefined }, { ...valid(), challenge_ts: new Date(Date.now() - 301000).toISOString() },
    { ...valid(), challenge_ts: "bad" },
  ]) {
    const v = await validator({}, async () => Response.json(response));
    assert.equal((await v.verify("token")).status, 403);
  }
  const seen = new Set();
  const v = await validator({}, async (_, options) => {
    const token = JSON.parse(options.body).response;
    const duplicate = seen.has(token); seen.add(token);
    return Response.json(duplicate ? { success: false, "error-codes": ["timeout-or-duplicate"] } : valid());
  });
  const attempts = await Promise.all([v.verify("same"), v.verify("same")]);
  assert.equal(attempts.filter(r => r.ok).length, 1);
});
test("fail closed on provider failures and production misconfiguration", async () => {
  for (const fetcher of [async () => { throw new Error("timeout"); }, async () => new Response("bad json"), async () => new Response("", { status: 503 })]) {
    assert.equal((await (await validator({}, fetcher)).verify("token")).status, 503);
  }
  for (const env of [{ TURNSTILE_SECRET_KEY: "" }, { NEXT_PUBLIC_SITE_URL: "" }, { NEXT_PUBLIC_SITE_URL: "http://localhost:3000" },
    { TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA" }, { NEXT_PUBLIC_TURNSTILE_SITE_KEY: "1x00000000000000000000AA" }]) {
    const v = await validator(env);
    assert.equal((await v.verify("token")).status, 503);
    assert.equal(v.calls(), 0);
  }
});
test("official dummy responses work only in local development and still require Siteverify success", async () => {
  const env = { NODE_ENV: "development", TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA" };
  const v = await validator(env, async () => Response.json({ success: true, hostname: "example.com" }));
  assert.equal((await v.verify("XXXX.DUMMY.TOKEN.XXXX")).ok, true);
  assert.equal(v.calls(), 1);
  const failed = await validator(env, async () => Response.json({ success: false }));
  assert.equal((await failed.verify("dummy")).status, 403);
  const deployed = await validator({ ...env, VERCEL: "1" });
  assert.equal((await deployed.verify("dummy")).status, 503);
});
