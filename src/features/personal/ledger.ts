import { newId } from "../../lib/storage";
import type { PersonalData } from "../../types";
import type { BlobStore } from "../sync/api";

const KEY_RE = /^[a-f0-9]{64}$/;
const SAVED_KEY = "split-money:personal";

export function parsePersonalData(raw: unknown): PersonalData {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as PersonalData).entries)) {
    throw new Error("Dữ liệu sổ cá nhân không hợp lệ.");
  }
  return {
    entries: (raw as PersonalData).entries.map((e) => ({
      id: e.id || newId(),
      date: String(e.date),
      kind: e.kind === "thu" ? "thu" : "chi",
      amount: Number(e.amount),
      note: String(e.note ?? ""),
    })),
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
