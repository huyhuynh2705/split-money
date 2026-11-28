import type { Expense } from "../../types";

export type Draft = {
  id: string | null;
  date: string;
  payer: string;
  amount: string; // digits only, unit "k"
  sharedWith: string[];
  note: string;
  line: string; // quick-entry text, e.g. "ăn trưa 180"
};

export function newDraft(date: string, members: string[], currentUser: string | null): Draft {
  return {
    id: null,
    date,
    payer: currentUser && members.includes(currentUser) ? currentUser : (members[0] ?? ""),
    amount: "",
    sharedWith: [...members],
    note: "",
    line: "",
  };
}

export function draftFromExpense(e: Expense): Draft {
  return {
    id: e.id,
    date: e.date,
    payer: e.payer,
    amount: String(e.amount),
    sharedWith: [...e.sharedWith],
    note: e.note,
    line: `${e.note} ${e.amount}`.trim(),
  };
}

export function isWholeGroup(sharedWith: string[], members: string[]): boolean {
  return members.length > 0 && members.every((m) => sharedWith.includes(m));
}

// When everyone is selected, tapping a name means "only this person" — faster than unticking the rest.
export function toggleShare(sharedWith: string[], members: string[], member: string): string[] {
  const next = isWholeGroup(sharedWith, members)
    ? [member]
    : sharedWith.includes(member)
      ? sharedWith.filter((m) => m !== member)
      : [...sharedWith, member];
  return members.filter((m) => next.includes(m));
}

export function splitLabel(sharedWith: string[], members: string[]): string {
  return isWholeGroup(sharedWith, members) ? "cả nhóm" : sharedWith.join(", ");
}

export function digitsOnly(raw: string): string {
  return raw.replace(/\D/g, "").replace(/^0+/, "").slice(0, 7);
}
