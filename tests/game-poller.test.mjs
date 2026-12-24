import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { GamePoller, POLL_INTERVAL } from "../src/lib/game-poller.ts";

const originalFetch = globalThis.fetch;
const originalNow = Date.now;
afterEach(() => { globalThis.fetch = originalFetch; Date.now = originalNow; });

const initial = {
  gameId: 1, phase: "world", now: 1000, endsAt: 100_000,
  tallies: [], totalVotes: 0, finalists: null, winner: null,
};
const mine = (state, myVote = null) => ({ gameId: state.gameId, phase: state.phase, myVote });
const json = (value, headers) => Response.json(value, { headers });
const flush = () => new Promise((resolve) => setImmediate(resolve));

test("regular polls are public-only; visibility and round changes refresh personal state", async () => {
  assert.equal(POLL_INTERVAL, 30_000);
  const requests = [];
  const updates = [];
  let publicState = initial;
  globalThis.fetch = async (url, options) => {
    requests.push(url);
    if (url === "/api/state") {
      assert.equal(options.credentials, "omit");
      assert.equal(options.cache, undefined);
      return json(publicState);
    }
    assert.equal(options.cache, "no-store");
    return json(mine(publicState, publicState.phase === "world" ? "in" : null));
  };
  const poller = new GamePoller(initial, (s) => updates.push(s), () => {});
  await poller.refresh();
  await poller.refresh();
  assert.deepEqual(requests, ["/api/state", "/api/my-vote", "/api/state"]);
  assert.equal(updates.at(-1).myVote, "in");
  await poller.refresh(true);
  assert.equal(requests.filter((url) => url === "/api/my-vote").length, 2);
  publicState = { ...initial, phase: "final", now: 2000, finalists: ["in"] };
  await poller.refresh();
  assert.equal(updates.at(-1).myVote, null);
  assert.equal(requests.filter((url) => url === "/api/my-vote").length, 3);
  poller.stop();
});

test("a personal response for a newer game/phase is never attached to an older public snapshot", async () => {
  let result;
  globalThis.fetch = async (url) => json(url === "/api/state" ? initial : { gameId: 2, phase: "final", myVote: "in" });
  const poller = new GamePoller(initial, (s) => { result = s; }, () => {});
  await poller.refresh();
  assert.equal(result.gameId, 1);
  assert.equal(result.myVote, null);
  poller.stop();
});

test("outages back off for 30 then 60 seconds, including event-triggered retries", async () => {
  let now = 1000;
  Date.now = () => now;
  let calls = 0;
  let failing = true;
  const offline = [];
  globalThis.fetch = async (url) => {
    calls++;
    if (failing) throw new Error("offline");
    return json(url === "/api/state" ? initial : mine(initial));
  };
  const poller = new GamePoller(initial, () => {}, (value) => offline.push(value));
  await poller.refresh();
  now += 15_000;
  await poller.refresh(true);
  assert.equal(calls, 1);
  now += 15_000;
  await poller.refresh();
  assert.equal(calls, 2);
  now += 59_999;
  await poller.refresh();
  assert.equal(calls, 2);
  now++;
  failing = false;
  await poller.refresh();
  assert.equal(calls, 4);
  assert.equal(offline.at(-1), false);
  await poller.refresh();
  assert.equal(calls, 5);
  poller.stop();
});

test("vote results survive an older in-flight GET and cached post-vote refresh", async () => {
  const updates = [];
  let release;
  let requests = 0;
  globalThis.fetch = async (url) => {
    requests++;
    if (requests === 1) return new Promise((resolve) => { release = resolve; });
    return json(url === "/api/state" ? initial : mine(initial, "in"));
  };
  const poller = new GamePoller(initial, (s) => updates.push(s), () => {});
  const oldRequest = poller.refresh();
  await poller.refresh();
  assert.equal(requests, 1); // overlapping requests are coalesced
  poller.acceptVote({ ...initial, now: 2000, totalVotes: 1, tallies: [{ code: "in", votes: 1 }], myVote: "in" });
  release(json(initial));
  await oldRequest;
  await flush();
  assert.equal(updates.at(-1).myVote, "in");
  assert.equal(updates.at(-1).totalVotes, 1);
  assert.equal(requests, 2); // personal state comes from the vote response
  poller.stop();
});

test("CDN Age advances the countdown clock and stopping aborts pending work", async () => {
  Date.now = () => 10_000;
  let offset;
  globalThis.fetch = async (url) => json(url === "/api/state" ? initial : mine(initial), { age: "5" });
  const poller = new GamePoller(initial, (_, value) => { if (value !== undefined) offset = value; }, () => {});
  await poller.refresh();
  assert.equal(offset, -4000);
  let signal;
  let release;
  globalThis.fetch = async (_, options) => {
    signal = options.signal;
    return new Promise((resolve) => { release = resolve; });
  };
  const pending = poller.refresh();
  poller.stop();
  assert.equal(signal.aborted, true);
  release(json({ ...initial, now: 9000 }));
  await pending;
  assert.equal(offset, -4000);
});

test("finished games stop periodic requests but allow explicit refresh", async () => {
  let calls = 0;
  const done = { ...initial, phase: "done" };
  globalThis.fetch = async (url) => { calls++; return json(url === "/api/state" ? done : mine(done)); };
  const poller = new GamePoller(done, () => {}, () => {});
  await poller.poll();
  assert.equal(calls, 0);
  await poller.refresh();
  assert.equal(calls, 2);
  await poller.poll();
  assert.equal(calls, 2);
  poller.stop();
});
