export type Phase = "waiting" | "world" | "final" | "done";
export type Tally = { code: string; votes: number };
export type RoundOneResults = { gameId: number; tallies: Tally[]; totalVotes: number; finalists: string[] };
export type GameState = {
  phase: Phase;
  gameId: number | null;
  /** Server clock in ms, so every player sees the same countdown */
  now: number;
  /** When the current phase ends (or when the game starts, while waiting) */
  endsAt: number | null;
  /** Leaders with votes this round, best first */
  tallies: Tally[];
  totalVotes: number;
  finalists: string[] | null;
  winner: string | null;
};
export type VoteState = Pick<GameState, "gameId" | "phase"> & { myVote: string | null };
/** Combined client state and the uncached successful vote response. */
export type StateResponse = GameState & Pick<VoteState, "myVote">;
