const PREFIX = "split-money:identity:";

export type EntryMode = "quick" | "form";

type IdentityRecord = {
  member: string | null;
  entryMode: EntryMode;
};

// Older versions stored the bare member name. A name like "2" or "true" is valid JSON,
// so only treat the value as a record when it parses to an object with a member field.
function readRecord(groupCode: string): IdentityRecord {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(PREFIX + groupCode);
  } catch {
    return { member: null, entryMode: "quick" };
  }
  if (!raw) return { member: null, entryMode: "quick" };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && "member" in parsed) {
      const rec = parsed as { member: unknown; entryMode?: unknown };
      if (typeof rec.member === "string" || rec.member === null) {
        return { member: rec.member, entryMode: rec.entryMode === "form" ? "form" : "quick" };
      }
    }
  } catch {
    // legacy plain string
  }
  return { member: raw, entryMode: "quick" };
}

function writeRecord(groupCode: string, rec: IdentityRecord): void {
  try {
    localStorage.setItem(PREFIX + groupCode, JSON.stringify(rec));
  } catch {
    // ignore quota / private mode errors
  }
}

export function getIdentity(groupCode: string): string | null {
  return readRecord(groupCode).member;
}

export function setIdentity(groupCode: string, member: string): void {
  writeRecord(groupCode, { ...readRecord(groupCode), member });
}

export function getEntryMode(groupCode: string): EntryMode {
  return readRecord(groupCode).entryMode;
}

export function setEntryMode(groupCode: string, entryMode: EntryMode): void {
  writeRecord(groupCode, { ...readRecord(groupCode), entryMode });
}

export function clearIdentity(groupCode: string): void {
  try {
    localStorage.removeItem(PREFIX + groupCode);
  } catch {
    // ignore
  }
}
