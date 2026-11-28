import type { Expense } from "../../types";

// Diacritic-insensitive so "an trua" matches "ăn trưa".
export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

function topKey<K>(counts: Map<K, number>): K | undefined {
  let best: K | undefined;
  let bestCount = -1;
  for (const [k, c] of counts) {
    if (c > bestCount) {
      best = k;
      bestCount = c;
    }
  }
  return best;
}

export type AmountSuggestion = { amount: number; note: string };

export function suggestAmounts(expenses: Expense[], typedDigits: string, limit = 3): AmountSuggestion[] {
  const byAmount = new Map<number, { count: number; notes: Map<string, number> }>();
  for (const e of expenses) {
    const row = byAmount.get(e.amount) ?? { count: 0, notes: new Map() };
    row.count++;
    if (e.note) row.notes.set(e.note, (row.notes.get(e.note) ?? 0) + 1);
    byAmount.set(e.amount, row);
  }
  return Array.from(byAmount.entries())
    .filter(([amount]) => !typedDigits || (String(amount).startsWith(typedDigits) && String(amount) !== typedDigits))
    .sort((a, b) => b[1].count - a[1].count || a[0] - b[0])
    .slice(0, limit)
    .map(([amount, row]) => ({ amount, note: topKey(row.notes) ?? "" }));
}

export type NoteSuggestion = { note: string; amount: number };

export function suggestNotes(expenses: Expense[], query: string, limit = 3): NoteSuggestion[] {
  const byNote = new Map<string, { count: number; amounts: Map<number, number> }>();
  for (const e of expenses) {
    const note = e.note.trim();
    if (!note) continue;
    const row = byNote.get(note) ?? { count: 0, amounts: new Map() };
    row.count++;
    row.amounts.set(e.amount, (row.amounts.get(e.amount) ?? 0) + 1);
    byNote.set(note, row);
  }
  const q = normalize(query);
  return Array.from(byNote.entries())
    .filter(([note]) => !q || (normalize(note).includes(q) && normalize(note) !== q))
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, limit)
    .map(([note, row]) => ({ note, amount: topKey(row.amounts) ?? 0 }));
}

export type Template = { note: string; amount: number; sharedWith: string[] };

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

export function suggestTemplates(
  expenses: Expense[],
  members: string[],
  query: string,
  current: Template | null,
  limit = 4,
): Template[] {
  const rows = new Map<string, Template & { count: number; last: string }>();
  for (const e of expenses) {
    const note = e.note.trim();
    if (!note) continue;
    if (!e.sharedWith.every((m) => members.includes(m))) continue;
    const key = `${note}|${e.amount}|${[...e.sharedWith].sort().join(",")}`;
    const row = rows.get(key) ?? { note, amount: e.amount, sharedWith: e.sharedWith, count: 0, last: "" };
    row.count++;
    if (e.date > row.last) row.last = e.date;
    rows.set(key, row);
  }
  const q = normalize(query);
  return Array.from(rows.values())
    .filter((t) => !q || normalize(t.note).includes(q))
    .filter(
      (t) =>
        !current ||
        !(t.note === current.note && t.amount === current.amount && sameSet(t.sharedWith, current.sharedWith)),
    )
    .sort((a, b) => b.count - a.count || b.last.localeCompare(a.last))
    .slice(0, limit)
    .map(({ note, amount, sharedWith }) => ({ note, amount, sharedWith: members.filter((m) => sharedWith.includes(m)) }));
}

// "ăn trưa 180" -> { note: "ăn trưa", amount: 180 }. Thousand separators allowed: "1.250".
export function parseQuickLine(line: string): { note: string; amount: number | null } {
  const m = line.trim().match(/^(.*?)\s*(\d[\d.,]*)\s*k?$/i);
  if (m) {
    const amount = Number(m[2].replace(/[.,]/g, ""));
    if (amount > 0) return { note: m[1].trim(), amount };
  }
  return { note: line.trim(), amount: null };
}
