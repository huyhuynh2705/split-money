import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Icon, { type IconName } from "../components/Icon";
import Sheet, { SheetHeader } from "../components/Sheet";
import BalancesSummary from "../features/balances/BalancesSummary";
import HeroBalance from "../features/balances/HeroBalance";
import SettlementsList from "../features/balances/SettlementsList";
import WeekSheet from "../features/balances/WeekSheet";
import { computeBalances, computeSettlements, formatVND } from "../features/balances/settlement";
import MonthCalendar from "../features/calendar/MonthCalendar";
import DaySheet from "../features/expenses/DaySheet";
import { formatDateISO, getWeekKey, parseDate } from "../features/expenses/week";
import MembersModal from "../features/members/MembersModal";
import type { SyncStatus } from "../features/sync/api";
import { getEntryMode, setEntryMode, type EntryMode } from "../features/sync/identity";
import { downloadAppData } from "../lib/storage";
import type { AppData, Expense } from "../types";

type SyncInfo = {
  groupCode: string | null;
  etag: string | null;
  lastSyncedAt: number | null;
  status: SyncStatus;
  online: boolean;
  pendingDirty: boolean;
};

type ConflictInfo = {
  serverEtag: string | null;
  serverData: AppData | null;
} | null;

type Props = {
  data: AppData;
  setData: (d: AppData) => void;
  onReset: () => void;
  sync?: SyncInfo;
  currentUser?: string | null;
  onSyncNow?: () => Promise<void> | void;
  onPushNow?: () => Promise<void> | void;
  conflict?: ConflictInfo;
  onResolveConflictPull?: () => Promise<void> | void;
  onResolveConflictOverwrite?: () => Promise<void> | void;
};

type Tone = "good" | "warn" | "bad";

function formatTime(ts: number | null): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

function syncStatusText(sync: SyncInfo): { text: string; tone: Tone } {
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

const TONE_DOT: Record<Tone, string> = { good: "bg-pos", warn: "bg-warn", bad: "bg-acc" };

export default function Dashboard({
  data,
  setData,
  onReset,
  sync,
  currentUser = null,
  onSyncNow,
  onPushNow,
  conflict,
  onResolveConflictPull,
  onResolveConflictOverwrite,
}: Props) {
  const today = formatDateISO(new Date());
  const groupCode = sync?.groupCode ?? null;

  const [month, setMonth] = useState(() => {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedWeek, setSelectedWeek] = useState<string | null>(null);
  const [showMembers, setShowMembers] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [conflictBusy, setConflictBusy] = useState(false);
  const [entryMode, setEntryModeState] = useState<EntryMode>(() => (groupCode ? getEntryMode(groupCode) : "quick"));
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const doneSet = useMemo(() => new Set(data.doneWeeks), [data.doneWeeks]);
  const pendingExpenses = useMemo(
    () => data.expenses.filter((e) => !doneSet.has(getWeekKey(e.date))),
    [data.expenses, doneSet],
  );
  const balances = useMemo(() => computeBalances(pendingExpenses, data.members), [pendingExpenses, data.members]);
  const settlements = useMemo(() => computeSettlements(balances), [balances]);
  const pendingTotal = useMemo(() => pendingExpenses.reduce((s, e) => s + e.amount, 0), [pendingExpenses]);
  const monthPrefix = `${month.y}-${String(month.m + 1).padStart(2, "0")}`;
  const monthTotal = useMemo(
    () => data.expenses.filter((e) => e.date.startsWith(monthPrefix)).reduce((s, e) => s + e.amount, 0),
    [data.expenses, monthPrefix],
  );
  const selectedWeekExpenses = useMemo(() => {
    if (!selectedWeek) return [];
    const key = getWeekKey(selectedWeek);
    return data.expenses.filter((e) => getWeekKey(e.date) === key);
  }, [data.expenses, selectedWeek]);

  const setWeekDone = (weekKey: string, done: boolean) => {
    const next = done
      ? Array.from(new Set([...data.doneWeeks, weekKey]))
      : data.doneWeeks.filter((k) => k !== weekKey);
    setData({ ...data, doneWeeks: next });
  };

  const upsertExpense = (e: Expense) => {
    const exists = data.expenses.some((x) => x.id === e.id);
    const next = exists ? data.expenses.map((x) => (x.id === e.id ? e : x)) : [...data.expenses, e];
    setData({ ...data, expenses: next });
  };

  const deleteExpense = (id: string) => {
    setData({ ...data, expenses: data.expenses.filter((x) => x.id !== id) });
  };

  const updateMembers = (members: string[]) => {
    setData({ ...data, members });
    setShowMembers(false);
  };

  const changeEntryMode = (m: EntryMode) => {
    setEntryModeState(m);
    if (groupCode) setEntryMode(groupCode, m);
  };

  const shiftMonth = (delta: number) => {
    setMonth(({ y, m }) => {
      const d = new Date(y, m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  };

  // Day sheet ‹ › / swipe. The calendar behind follows so the selected cell stays visible.
  const shiftDay = (delta: number) => {
    if (!selectedDay) return;
    const d = parseDate(selectedDay);
    d.setDate(d.getDate() + delta);
    setSelectedDay(formatDateISO(d));
    setMonth({ y: d.getFullYear(), m: d.getMonth() });
  };

  const copyInviteLink = async () => {
    if (!groupCode) return;
    const url = new URL(window.location.href);
    url.searchParams.set("group", groupCode);
    const text = url.toString();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (!ok) throw new Error("copy failed");
      }
      notify("Đã sao chép link mời");
    } catch {
      notify("Không sao chép được. Link: " + text);
    }
  };

  const status = sync ? syncStatusText(sync) : null;

  const menuItems: { icon: IconName; label: string; onClick: () => void; danger?: boolean; hidden?: boolean }[] = [
    { icon: "users", label: `Thành viên (${data.members.length})`, onClick: () => setShowMembers(true) },
    { icon: "refresh", label: "Đồng bộ ngay", onClick: () => void onSyncNow?.(), hidden: !sync },
    { icon: "upload", label: "Đẩy thay đổi", onClick: () => void onPushNow?.(), hidden: !sync?.pendingDirty },
    { icon: "link", label: "Sao chép link mời", onClick: () => void copyInviteLink(), hidden: !sync },
    { icon: "download", label: "Tải dữ liệu về máy", onClick: () => downloadAppData(data) },
    {
      icon: "logout",
      label: "Rời nhóm",
      danger: true,
      onClick: () => {
        if (confirm("Rời nhóm? Dữ liệu trên server vẫn còn, bạn có thể vào lại bằng mã nhóm.")) onReset();
      },
    },
  ];

  const resolve = async (fn?: () => Promise<void> | void) => {
    setConflictBusy(true);
    try {
      await fn?.();
    } finally {
      setConflictBusy(false);
    }
  };

  return (
    <div className="min-h-full bg-paper text-ink">
      <div className="mx-auto min-h-full max-w-[480px] pb-12">
        <header className="flex items-start justify-between gap-3 px-[18px] pt-4">
          <div className="min-w-0">
            <div className="truncate text-[13px] text-mut">
              nhóm <b className="font-medium text-ink">{groupCode}</b>
              {currentUser && (
                <>
                  {" "}
                  · bạn là <b className="font-medium text-ink">{currentUser}</b>
                </>
              )}
            </div>
            {status && (
              <div role="status" aria-live="polite" className="mt-1 flex items-center gap-1.5 text-xs text-mut">
                <span className={`size-1.5 rounded-full ${TONE_DOT[status.tone]}`} />
                {status.text}
              </div>
            )}
          </div>
          <div className="flex shrink-0 gap-1">
            <button
              type="button"
              onClick={() => setShowMembers(true)}
              aria-label="Thành viên"
              className="grid size-10 place-items-center rounded-full"
            >
              <Icon name="users" />
            </button>
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="Mở menu"
                aria-expanded={menuOpen}
                className="grid size-10 place-items-center rounded-full"
              >
                <Icon name="menu" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 top-11 z-30 w-60 overflow-hidden rounded-xl border border-line bg-sheet py-1 shadow-[0_12px_32px_rgba(29,27,23,0.16)]">
                  {menuItems
                    .filter((it) => !it.hidden)
                    .map((it) => (
                      <button
                        key={it.label}
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          it.onClick();
                        }}
                        className={`flex h-11 w-full items-center gap-3 px-4 text-left text-[15px] hover:bg-chip ${
                          it.danger ? "mt-1 border-t border-line text-acc" : ""
                        }`}
                      >
                        <Icon name={it.icon} size={18} className={it.danger ? "" : "text-mut"} />
                        {it.label}
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>
        </header>

        <HeroBalance
          balances={balances}
          settlements={settlements}
          currentUser={currentUser}
          pendingTotal={pendingTotal}
        />

        <div className="flex items-center justify-between px-[18px] pt-[22px]">
          <h1 className="whitespace-nowrap font-serif text-[26px] font-semibold leading-none">
            Tháng {month.m + 1} <span className="text-[0.66em] font-normal text-mut">{month.y}</span>
          </h1>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Tháng trước"
              className="grid size-[42px] place-items-center rounded-full border border-line"
            >
              <Icon name="chevron-left" />
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Tháng sau"
              className="grid size-[42px] place-items-center rounded-full border border-line"
            >
              <Icon name="chevron-right" />
            </button>
          </div>
        </div>
        <div className="px-[18px] pt-1 text-[13px] text-mut">
          Đã chi trong tháng <b className="num font-semibold text-ink">{formatVND(monthTotal)}</b>
        </div>

        <div className="mt-2.5">
          <MonthCalendar
            year={month.y}
            month={month.m}
            today={today}
            selectedDate={selectedDay}
            expenses={data.expenses}
            doneWeeks={doneSet}
            onPickDay={setSelectedDay}
            onPickWeek={setSelectedWeek}
          />
        </div>
        <p className="mx-3 mt-2 text-xs text-mut">Chạm ngày để nhập · chạm cột tuần để chốt</p>

        <section className="px-[18px] pt-[26px]">
          <h2 className="font-serif text-[21px] font-semibold">Ai trả ai</h2>
          <p className="mb-1 mt-0.5 text-[13px] text-mut">Tính trên các tuần chưa chốt</p>
          <SettlementsList settlements={settlements} currentUser={currentUser} />
        </section>

        <section className="px-[18px] pt-[26px]">
          <h2 className="mb-1 font-serif text-[21px] font-semibold">Số dư</h2>
          <BalancesSummary balances={balances} currentUser={currentUser} />
        </section>
      </div>

      {selectedDay && (
        <DaySheet
          date={selectedDay}
          expenses={data.expenses}
          members={data.members}
          currentUser={currentUser}
          doneWeeks={doneSet}
          entryMode={entryMode}
          onEntryModeChange={changeEntryMode}
          onUpsert={upsertExpense}
          onDelete={deleteExpense}
          onReopenWeek={(k) => setWeekDone(k, false)}
          onShiftDay={shiftDay}
          onClose={() => setSelectedDay(null)}
          notify={notify}
        />
      )}

      {selectedWeek && (
        <WeekSheet
          weekStart={selectedWeek}
          expenses={selectedWeekExpenses}
          members={data.members}
          currentUser={currentUser}
          done={doneSet.has(getWeekKey(selectedWeek))}
          onToggleDone={() => {
            const key = getWeekKey(selectedWeek);
            const done = !doneSet.has(key);
            setWeekDone(key, done);
            setSelectedWeek(null);
            notify(done ? "Đã chốt tuần" : "Đã mở lại tuần");
          }}
          onClose={() => setSelectedWeek(null)}
        />
      )}

      {showMembers && (
        <MembersModal
          members={data.members}
          expenses={data.expenses}
          onSave={updateMembers}
          onClose={() => setShowMembers(false)}
        />
      )}

      {conflict && (
        <Sheet label="Xung đột đồng bộ">
          <SheetHeader title="Xung đột đồng bộ" />
          <div className="min-h-0 flex-1 overflow-y-auto px-[18px] pb-3 text-sm leading-relaxed">
            <p className="text-mut">Người khác trong nhóm vừa cập nhật dữ liệu trước bạn. Bạn muốn:</p>
            <p className="mt-3">
              <b className="font-semibold">Tải bản mới</b> — dùng dữ liệu trên server, các thay đổi chưa đẩy của bạn sẽ
              mất.
            </p>
            <p className="mt-2">
              <b className="font-semibold">Ghi đè</b> — đẩy dữ liệu của bạn lên, đè bản người khác vừa lưu.
            </p>
          </div>
          <div className="flex shrink-0 gap-2 border-t border-line px-[18px] pb-[18px] pt-3">
            <button
              type="button"
              disabled={conflictBusy}
              onClick={() => void resolve(onResolveConflictPull)}
              className="h-[52px] flex-1 rounded-xl border border-line font-semibold disabled:opacity-40"
            >
              Tải bản mới
            </button>
            <button
              type="button"
              disabled={conflictBusy}
              onClick={() => void resolve(onResolveConflictOverwrite)}
              className="h-[52px] flex-1 rounded-xl bg-acc font-semibold text-paper disabled:opacity-40"
            >
              Ghi đè
            </button>
          </div>
        </Sheet>
      )}

      {toast && (
        <div
          role="status"
          className="fixed left-1/2 top-[calc(env(safe-area-inset-top)+12px)] z-50 max-w-[90vw] -translate-x-1/2 animate-fade-in truncate rounded-full bg-ink px-4 py-2.5 text-sm text-paper shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
