import { parseAppData } from "../../lib/storage";
import type { AppData } from "../../types";

export const GROUP_CODE_RE = /^[a-z0-9_-]{3,64}$/;
const ENDPOINT = "/.netlify/functions/data";

export type SyncStatus =
  | "idle"
  | "loading"
  | "saving"
  | "synced"
  | "offline"
  | "error"
  | "conflict";

export type SyncSession = {
  groupCode: string;
  etag: string | null;
  lastSyncedAt: number | null;
};

export function normaliseGroupCode(raw: string): string | null {
  const code = raw.trim().toLowerCase();
  if (!GROUP_CODE_RE.test(code)) return null;
  return code;
}

export type FetchOkData = {
  ok: true;
  notModified?: false;
  data: AppData | null;
  etag: string | null;
};
export type FetchNotModified = { ok: true; notModified: true; etag: string };
export type FetchErr = {
  ok: false;
  reason: "network" | "invalid" | "server";
  message?: string;
};
export type FetchResult = FetchOkData | FetchNotModified | FetchErr;

export async function fetchGroup(code: string): Promise<FetchOkData | FetchErr>;
export async function fetchGroup(
  code: string,
  opts: { ifNoneMatch?: string | null },
): Promise<FetchResult>;
export async function fetchGroup(
  code: string,
  opts: { ifNoneMatch?: string | null } = {},
): Promise<FetchResult> {
  const safe = normaliseGroupCode(code);
  if (!safe) return { ok: false, reason: "invalid" };
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.ifNoneMatch) headers["If-None-Match"] = opts.ifNoneMatch;
  let res: Response;
  try {
    res = await fetch(`${ENDPOINT}?group=${encodeURIComponent(safe)}`, {
      method: "GET",
      headers,
    });
  } catch {
    return { ok: false, reason: "network" };
  }
  if (res.status === 304 && opts.ifNoneMatch) {
    return { ok: true, notModified: true, etag: opts.ifNoneMatch };
  }
  if (!res.ok) {
    return {
      ok: false,
      reason: "server",
      message: `HTTP ${res.status}`,
    };
  }
  try {
    const body = (await res.json()) as { data: unknown; etag: string | null };
    if (body.data == null) {
      return { ok: true, data: null, etag: null };
    }
    const data = parseAppData(JSON.stringify(body.data));
    const etag = res.headers.get("ETag") ?? body.etag ?? null;
    return { ok: true, data, etag };
  } catch (err) {
    return {
      ok: false,
      reason: "server",
      message: err instanceof Error ? err.message : "parse_error",
    };
  }
}

export type PushResult =
  | { ok: true; etag: string }
  | { ok: false; reason: "conflict"; serverEtag: string | null }
  | {
      ok: false;
      reason: "network" | "invalid" | "server" | "unauthorized";
      message?: string;
    };

export async function pushGroup(
  code: string,
  data: AppData,
  etag: string | null,
  opts: { force?: boolean; createToken?: string } = {},
): Promise<PushResult> {
  const safe = normaliseGroupCode(code);
  if (!safe) return { ok: false, reason: "invalid" };
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (!opts.force && etag) headers["If-Match"] = etag;
  // Encoded so a passphrase with non-Latin-1 characters cannot make fetch() throw.
  if (opts.createToken) headers["X-Create-Token"] = encodeURIComponent(opts.createToken);
  let res: Response;
  try {
    res = await fetch(`${ENDPOINT}?group=${encodeURIComponent(safe)}`, {
      method: "PUT",
      headers,
      body: JSON.stringify(data),
    });
  } catch {
    return { ok: false, reason: "network" };
  }
  if (res.status === 409) {
    let serverEtag: string | null = res.headers.get("ETag");
    try {
      const body = (await res.json()) as { etag?: string | null };
      if (!serverEtag && body && typeof body.etag === "string") {
        serverEtag = body.etag;
      }
    } catch {
      // ignore body parse failures
    }
    return { ok: false, reason: "conflict", serverEtag };
  }
  if (res.status === 403) {
    return { ok: false, reason: "unauthorized", message: `HTTP 403` };
  }
  if (!res.ok) {
    return { ok: false, reason: "server", message: `HTTP ${res.status}` };
  }
  try {
    const body = (await res.json()) as { etag?: string };
    const newEtag = res.headers.get("ETag") ?? body.etag ?? "";
    if (!newEtag) {
      return { ok: false, reason: "server", message: "missing_etag" };
    }
    return { ok: true, etag: newEtag };
  } catch (err) {
    return {
      ok: false,
      reason: "server",
      message: err instanceof Error ? err.message : "parse_error",
    };
  }
}

export async function deleteGroup(code: string): Promise<boolean> {
  const safe = normaliseGroupCode(code);
  if (!safe) return false;
  try {
    const res = await fetch(`${ENDPOINT}?group=${encodeURIComponent(safe)}`, {
      method: "DELETE",
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function pushWithRetry(
  code: string,
  data: AppData,
  etag: string | null,
  opts: { force?: boolean; attempts?: number; createToken?: string } = {},
): Promise<PushResult> {
  const attempts = opts.attempts ?? 3;
  let lastErr: PushResult = { ok: false, reason: "network" };
  for (let i = 0; i < attempts; i++) {
    const r = await pushGroup(code, data, etag, {
      force: opts.force,
      createToken: opts.createToken,
    });
    if (r.ok) return r;
    if (
      r.reason === "conflict" ||
      r.reason === "invalid" ||
      r.reason === "unauthorized"
    ) {
      return r;
    }
    lastErr = r;
    // Only retry network errors with backoff
    if (r.reason !== "network" && r.reason !== "server") break;
    if (i < attempts - 1) {
      const delay = 400 * Math.pow(2, i);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return lastErr;
}
