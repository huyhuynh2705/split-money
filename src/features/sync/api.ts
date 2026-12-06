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

// Which blob namespace a sync session talks to: shared groups or personal ledgers.
export type BlobStore<T> = {
  param: "group" | "personal";
  normalise: (raw: string) => string | null;
  parse: (raw: unknown) => T;
};

export const GROUP_STORE: BlobStore<AppData> = {
  param: "group",
  normalise: normaliseGroupCode,
  parse: (raw) => parseAppData(JSON.stringify(raw)),
};

export type FetchOkData<T> = {
  ok: true;
  notModified?: false;
  data: T | null;
  etag: string | null;
};
export type FetchNotModified = { ok: true; notModified: true; etag: string };
export type FetchErr = {
  ok: false;
  reason: "network" | "invalid" | "server";
  message?: string;
};
export type FetchResult<T> = FetchOkData<T> | FetchNotModified | FetchErr;

export async function fetchGroup<T>(store: BlobStore<T>, code: string): Promise<FetchOkData<T> | FetchErr>;
export async function fetchGroup<T>(
  store: BlobStore<T>,
  code: string,
  opts: { ifNoneMatch?: string | null },
): Promise<FetchResult<T>>;
export async function fetchGroup<T>(
  store: BlobStore<T>,
  code: string,
  opts: { ifNoneMatch?: string | null } = {},
): Promise<FetchResult<T>> {
  const safe = store.normalise(code);
  if (!safe) return { ok: false, reason: "invalid" };
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.ifNoneMatch) headers["If-None-Match"] = opts.ifNoneMatch;
  let res: Response;
  try {
    res = await fetch(`${ENDPOINT}?${store.param}=${encodeURIComponent(safe)}`, {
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
    const data = store.parse(body.data);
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
      reason: "network" | "invalid" | "server" | "exists";
      message?: string;
    };

export async function pushGroup<T>(
  store: BlobStore<T>,
  code: string,
  data: T,
  etag: string | null,
  opts: { force?: boolean; create?: boolean } = {},
): Promise<PushResult> {
  const safe = store.normalise(code);
  if (!safe) return { ok: false, reason: "invalid" };
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (!opts.force && etag) headers["If-Match"] = etag;
  // Create-only: the server refuses (412) instead of overwriting an existing blob.
  if (opts.create) headers["If-None-Match"] = "*";
  let res: Response;
  try {
    res = await fetch(`${ENDPOINT}?${store.param}=${encodeURIComponent(safe)}`, {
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
  if (res.status === 412) {
    return { ok: false, reason: "exists" };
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

export async function pushWithRetry<T>(
  store: BlobStore<T>,
  code: string,
  data: T,
  etag: string | null,
  opts: { force?: boolean; attempts?: number; create?: boolean } = {},
): Promise<PushResult> {
  const attempts = opts.attempts ?? 3;
  let lastErr: PushResult = { ok: false, reason: "network" };
  for (let i = 0; i < attempts; i++) {
    const r = await pushGroup(store, code, data, etag, {
      force: opts.force,
      create: opts.create,
    });
    if (r.ok) return r;
    if (
      r.reason === "conflict" ||
      r.reason === "invalid" ||
      r.reason === "exists"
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
