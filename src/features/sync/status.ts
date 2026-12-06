import type { SyncStatus } from "./api";

export type SyncInfo = {
  groupCode: string | null;
  etag: string | null;
  lastSyncedAt: number | null;
  status: SyncStatus;
  online: boolean;
  pendingDirty: boolean;
};

export type Tone = "good" | "warn" | "bad";

function formatTime(ts: number | null): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

export function syncStatusText(sync: SyncInfo): { text: string; tone: Tone } {
  if (!sync.online) return { text: "Mất mạng", tone: "bad" };
  switch (sync.status) {
    case "saving":
      return { text: "Đang lưu…", tone: "warn" };
    case "loading":
      return { text: "Đang tải…", tone: "warn" };
    case "conflict":
      return { text: "Xung đột dữ liệu", tone: "bad" };
    case "error":
      return { text: "Lỗi đồng bộ", tone: "bad" };
    case "offline":
      return { text: "Không kết nối được", tone: "bad" };
    case "synced":
      return { text: `Đã đồng bộ ${formatTime(sync.lastSyncedAt)}`, tone: "good" };
    case "idle":
    default:
      if (sync.pendingDirty) return { text: "Chưa đồng bộ", tone: "warn" };
      return { text: sync.lastSyncedAt ? `Đã đồng bộ ${formatTime(sync.lastSyncedAt)}` : "Sẵn sàng", tone: "good" };
  }
}

export const TONE_DOT: Record<Tone, string> = { good: "bg-pos", warn: "bg-warn", bad: "bg-acc" };
