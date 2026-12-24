import type { GameState, StateResponse, VoteState } from "./types";

export const POLL_INTERVAL = 30_000;

const sameRound = (a: Pick<GameState, "gameId" | "phase">, b: Pick<GameState, "gameId" | "phase">) =>
  a.gameId === b.gameId && a.phase === b.phase;

/** One request at a time; event refreshes share the outage backoff. */
export class GamePoller {
  private state: GameState;
  private personal: VoteState | null = null;
  private needsPersonal = true;
  private failures = 0;
  private retryAfter = 0;
  private generation = 0;
  private stopped = false;
  private pending: AbortController | null = null;

  constructor(
    initial: GameState,
    private update: (state: StateResponse, offset?: number, voteReady?: boolean) => void,
    private offline: (value: boolean) => void,
  ) {
    this.state = initial;
  }

  private publish(offset?: number) {
    this.update({
      ...this.state,
      myVote: this.personal && sameRound(this.personal, this.state) ? this.personal.myVote : null,
    }, offset, !!this.personal && sameRound(this.personal, this.state));
  }

  acceptVote(state: StateResponse) {
    // An older GET must not undo this authoritative, uncached POST response.
    this.generation++;
    this.pending?.abort();
    this.pending = null;
    this.state = state;
    this.personal = { gameId: state.gameId, phase: state.phase, myVote: state.myVote };
    this.failures = 0;
    this.retryAfter = 0;
    this.publish(state.now - Date.now());
    this.offline(false);
    this.needsPersonal = false;
    void this.refresh();
  }

  poll() {
    if (this.state.phase !== "done") return this.refresh();
  }

  stop() {
    this.stopped = true;
    this.generation++;
    this.pending?.abort();
  }

  async refresh(personal = false) {
    this.needsPersonal ||= personal;
    if (this.stopped || this.pending || Date.now() < this.retryAfter) return;
    const controller = new AbortController();
    this.pending = controller;
    const generation = this.generation;
    const current = () => !this.stopped && generation === this.generation;
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      // No cookies and no request no-cache directives: allow shared CDN hits.
      const res = await fetch("/api/state", { credentials: "omit", signal: controller.signal });
      if (!res.ok) throw new Error("State unavailable");
      const state: GameState = await res.json();
      if (!current()) return;
      if (state.now >= this.state.now) {
        this.state = state;
        // A CDN snapshot carries its original clock. Account for its cache age.
        const age = Math.max(0, Number(res.headers.get("age")) || 0) * 1000;
        const responseTime = Date.parse(res.headers.get("date") ?? "");
        const serverNow = Math.max(state.now, responseTime || state.now) + age;
        this.publish(serverNow - Date.now());
      }
      if (this.needsPersonal || !this.personal || !sameRound(this.personal, this.state)) {
        const mine = await fetch("/api/my-vote", {
          cache: "no-store", credentials: "same-origin", signal: controller.signal,
        });
        if (!mine.ok) throw new Error("Vote unavailable");
        const vote: VoteState = await mine.json();
        if (!current()) return;
        this.personal = vote;
        this.needsPersonal = false;
        this.publish();
      }
      this.failures = 0;
      this.retryAfter = 0;
      this.offline(false);
    } catch {
      if (current()) {
        this.failures++;
        this.retryAfter = Date.now() + Math.min(60_000, 15_000 * 2 ** Math.min(this.failures, 2));
        this.offline(true);
      }
    } finally {
      clearTimeout(timeout);
      if (current()) this.pending = null;
    }
  }
}
