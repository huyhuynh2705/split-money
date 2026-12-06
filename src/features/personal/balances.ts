import type { Checkpoint, Entry, PersonalData } from "../../types";

// Order within one day: start-of-day checkpoint < that day's entries < end-of-day checkpoint.
export function checkpointPos(cp: Pick<Checkpoint, "date" | "at">): string {
  return `${cp.date}#${cp.at === "start" ? 0 : 2}`;
}

function entryPos(date: string): string {
  return `${date}#1`;
}

// Position just after every entry of `date`, for "expected balance today".
export function endOfDayPos(date: string): string {
  return `${date}#3`;
}

const round = (n: number) => Math.round(n * 100) / 100;

export function entryDelta(e: Entry, accountId: string): number {
  if (e.kind === "thu") return e.accountId === accountId ? e.amount : 0;
  if (e.kind === "chi") return e.accountId === accountId ? -e.amount : 0;
  return (e.toAccountId === accountId ? e.amount : 0) - (e.accountId === accountId ? e.amount : 0);
}

// Expected balance of one account at `pos`: its latest checkpoint before `pos` plus the entries in between.
// null when the account has no checkpoint before `pos`. `skipId` leaves out the checkpoint being edited.
export function expectedAt(data: PersonalData, accountId: string, pos: string, skipId?: string): number | null {
  let base: Checkpoint | null = null;
  for (const cp of data.checkpoints) {
    if (cp.id === skipId || !(accountId in cp.balances)) continue;
    const p = checkpointPos(cp);
    if (p < pos && (!base || p > checkpointPos(base))) base = cp;
  }
  if (!base) return null;
  const from = checkpointPos(base);
  let sum = base.balances[accountId];
  for (const e of data.entries) {
    const p = entryPos(e.date);
    if (p > from && p < pos) sum += entryDelta(e, accountId);
  }
  return round(sum);
}

export type CheckpointResult = {
  checkpoint: Checkpoint;
  total: number;
  // expected − actual summed over accounts that had an earlier checkpoint; > 0 means money went unrecorded.
  missing: number | null;
};

export function checkpointResults(data: PersonalData): CheckpointResult[] {
  return [...data.checkpoints]
    .sort((a, b) => checkpointPos(b).localeCompare(checkpointPos(a)))
    .map((cp) => {
      let missing: number | null = null;
      for (const [accountId, actual] of Object.entries(cp.balances)) {
        const expected = expectedAt(data, accountId, checkpointPos(cp), cp.id);
        if (expected !== null) missing = (missing ?? 0) + expected - actual;
      }
      const total = Object.values(cp.balances).reduce((s, v) => s + v, 0);
      return { checkpoint: cp, total: round(total), missing: missing === null ? null : round(missing) };
    });
}
