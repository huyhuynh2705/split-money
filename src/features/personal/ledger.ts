import { newId } from "../../lib/storage";
import type { PersonalData } from "../../types";
import type { BlobStore } from "../sync/api";

const KEY_RE = /^[a-f0-9]{64}$/;
const SAVED_KEY = "split-money:personal";
const LAST_ACCOUNT_KEY = "split-money:personal-last-account";

// Like digitsOnly, but a lone "0" survives: an account can really hold nothing.
export function balanceDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  return (digits.replace(/^0+/, "") || "0").slice(0, 7);
}

export function parsePersonalData(raw: unknown): PersonalData {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as PersonalData).entries)) {
    throw new Error("Dữ liệu sổ cá nhân không hợp lệ.");
  }
  const r = raw as Partial<PersonalData>;
  return {
    entries: (r.entries ?? []).map((e) => ({
      id: e.id || newId(),
      date: String(e.date),
      kind: e.kind === "thu" || e.kind === "chuyen" ? e.kind : "chi",
      amount: Number(e.amount),
      note: String(e.note ?? ""),
      accountId: String(e.accountId ?? ""),
      ...(typeof e.toAccountId === "string" ? { toAccountId: e.toAccountId } : {}),
    })),
    accounts: Array.isArray(r.accounts)
      ? r.accounts.map((a) => ({ id: String(a.id), name: String(a.name), ...(a.hidden ? { hidden: true } : {}) }))
      : [],
    checkpoints: Array.isArray(r.checkpoints)
      ? r.checkpoints.map((c) => ({
          id: String(c.id),
          date: String(c.date),
          at: c.at === "start" ? "start" : "end",
          balances: Object.fromEntries(
            Object.entries(c.balances ?? {}).map(([k, v]) => [k, Number(v)]),
          ),
        }))
      : [],
  };
}

export const PERSONAL_STORE: BlobStore<PersonalData> = {
  param: "personal",
  normalise: (raw) => {
    const key = raw.trim().toLowerCase();
    return KEY_RE.test(key) ? key : null;
  },
  parse: parsePersonalData,
};

// The password itself never leaves the browser; only this hash is sent and stored.
// NFC so the same Vietnamese password typed on different keyboards hashes the same.
export async function personalKey(password: string): Promise<string> {
  const bytes = new TextEncoder().encode(`chia-tien-di:${password.normalize("NFC")}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function getLastAccount(): string | null {
  try {
    return localStorage.getItem(LAST_ACCOUNT_KEY);
  } catch {
    return null;
  }
}

export function saveLastAccount(id: string): void {
  try {
    localStorage.setItem(LAST_ACCOUNT_KEY, id);
  } catch {
    // ignore
  }
}

export function getSavedPersonalKey(): string | null {
  try {
    return localStorage.getItem(SAVED_KEY);
  } catch {
    return null;
  }
}

export function savePersonalKey(key: string): void {
  try {
    localStorage.setItem(SAVED_KEY, key);
  } catch {
    // ignore quota / private mode errors
  }
}

export function clearPersonalKey(): void {
  try {
    localStorage.removeItem(SAVED_KEY);
  } catch {
    // ignore
  }
}
