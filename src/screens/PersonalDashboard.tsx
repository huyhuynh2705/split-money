import { useCallback, useMemo, useRef, useState } from "react";
import Icon from "../components/Icon";
import Menu, { type MenuItem } from "../components/Menu";
import { formatVND } from "../features/balances/settlement";
import MonthCalendar from "../features/calendar/MonthCalendar";
import { formatDateISO, formatDayTitle, parseDate } from "../features/expenses/week";
import AccountsSheet from "../features/personal/AccountsSheet";
import { checkpointPos, checkpointResults, endOfDayPos, expectedAt } from "../features/personal/balances";
import CheckpointSheet, { diffLabel } from "../features/personal/CheckpointSheet";
import Onboarding from "../features/personal/Onboarding";
import PersonalDaySheet from "../features/personal/PersonalDaySheet";
import ConflictSheet from "../features/sync/ConflictSheet";
import { syncStatusText, TONE_DOT, type SyncInfo } from "../features/sync/status";
import { downloadAppData } from "../lib/storage";
import type { Checkpoint, Entry, PersonalData } from "../types";

type Props = {
  data: PersonalData;
  setData: (d: PersonalData) => void;
  onLogout: () => void;
  sync: SyncInfo;
  onSyncNow: () => Promise<void> | void;
  onPushNow: () => Promise<void> | void;
  hasConflict: boolean;
  onResolveConflictPull: () => Promise<void> | void;
  onResolveConflictOverwrite: () => Promise<void> | void;
};

const NO_WEEKS = new Set<string>();

export default function PersonalDashboard({
  data,
  setData,
  onLogout,
  sync,
  onSyncNow,
  onPushNow,
  hasConflict,
  onResolveConflictPull,
  onResolveConflictOverwrite,
}: Props) {
  const today = formatDateISO(new Date());
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [showAccounts, setShowAccounts] = useState(false);
  // undefined = closed, null = new checkpoint.
  const [checkpointSheet, setCheckpointSheet] = useState<Checkpoint | null | undefined>(undefined);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }, []);

  const spending = useMemo(() => data.entries.filter((e) => e.kind === "chi"), [data.entries]);
  const income = useMemo(() => data.entries.filter((e) => e.kind === "thu"), [data.entries]);
  const monthPrefix = `${month.y}-${String(month.m + 1).padStart(2, "0")}`;
  const sumMonth = (list: Entry[]) => list.filter((e) => e.date.startsWith(monthPrefix)).reduce((s, e) => s + e.amount, 0);
  const monthChi = sumMonth(spending);
  const monthThu = sumMonth(income);
  const remaining = monthThu - monthChi;
  const markedDays = useMemo(() => new Set(data.checkpoints.map((c) => c.date)), [data.checkpoints]);
  const results = useMemo(() => checkpointResults(data), [data]);
  const balances = useMemo(
    () =>
      data.accounts
        .map((a) => ({ account: a, expected: expectedAt(data, a.id, endOfDayPos(today)) }))
        .filter((r) => !r.account.hidden || (r.expected ?? 0) !== 0),
    [data, today],
  );
  const totalExpected = balances.reduce((s, r) => s + (r.expected ?? 0), 0);

  const addEntries = (list: Entry[]) => setData({ ...data, entries: [...data.entries, ...list] });

  const updateEntry = (e: Entry) => setData({ ...data, entries: data.entries.map((x) => (x.id === e.id ? e : x)) });

  // A checkpoint at the same date + time of day as another is merged into it.
  const saveCheckpoint = (cp: Checkpoint) => {
    const pos = checkpointPos(cp);
    const same = data.checkpoints.find((c) => c.id !== cp.id && checkpointPos(c) === pos);
    const merged = same ? { ...cp, id: same.id, balances: { ...same.balances, ...cp.balances } } : cp;
    const rest = data.checkpoints.filter((c) => c.id !== cp.id && c !== same);
    setData({ ...data, checkpoints: [...rest, merged] });
    setCheckpointSheet(undefined);
    notify("Đã lưu mốc số dư");
  };

  const deleteCheckpoint = (id: string) => {
    setData({ ...data, checkpoints: data.checkpoints.filter((c) => c.id !== id) });
    setCheckpointSheet(undefined);
  };

  const deleteEntry = (id: string) => {
    setData({ ...data, entries: data.entries.filter((x) => x.id !== id) });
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

  const status = syncStatusText(sync);

  if (data.accounts.length === 0) {
    return (
      <Onboarding
        today={today}
        onDone={(accounts, checkpoint) => setData({ ...data, accounts, checkpoints: [...data.checkpoints, checkpoint] })}
        onLogout={onLogout}
      />
    );
  }

  const menuItems: MenuItem[] = [
    { icon: "refresh", label: "Đồng bộ ngay", onClick: () => void onSyncNow() },
    { icon: "upload", label: "Đẩy thay đổi", onClick: () => void onPushNow(), hidden: !sync.pendingDirty },
    { icon: "download", label: "Tải dữ liệu về máy", onClick: () => downloadAppData(data, "so-ca-nhan.json") },
    {
      icon: "logout",
      label: "Đăng xuất",
      danger: true,
      onClick: () => {
        if (confirm("Đăng xuất? Dữ liệu vẫn còn trên server, đăng nhập lại bằng mật khẩu.")) onLogout();
      },
    },
  ];

  return (
    <div className="min-h-full bg-paper text-ink">
      <div className="mx-auto min-h-full max-w-[480px] pb-12">
        <header className="flex items-start justify-between gap-3 px-[18px] pt-4">
          <div className="min-w-0">
            <div className="truncate text-[13px] text-mut">
              <b className="font-medium text-ink">Sổ cá nhân</b>
            </div>
            <div role="status" aria-live="polite" className="mt-1 flex items-center gap-1.5 text-xs text-mut">
              <span className={`size-1.5 rounded-full ${TONE_DOT[status.tone]}`} />
              {status.text}
            </div>
          </div>
          <Menu items={menuItems} />
        </header>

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
        <div className="flex flex-wrap gap-x-3 px-[18px] pt-1 text-[13px] text-mut">
          <span>
            Thu <b className="num font-semibold text-pos">{formatVND(monthThu)}</b>
          </span>
          <span>
            Chi <b className="num font-semibold text-acc">{formatVND(monthChi)}</b>
          </span>
          <span>
            Chênh lệch{" "}
            <b className={`num font-semibold ${remaining < 0 ? "text-acc" : "text-ink"}`}>{formatVND(remaining)}</b>
          </span>
        </div>

        <div className="mt-2.5">
          <MonthCalendar
            year={month.y}
            month={month.m}
            today={today}
            selectedDate={selectedDay}
            expenses={spending}
            incomes={income}
            markedDays={markedDays}
            doneWeeks={NO_WEEKS}
            onPickDay={setSelectedDay}
          />
        </div>
        <p className="mx-3 mt-2 text-xs text-mut">Chạm ngày để ghi thu chi · đỏ là chi, xanh là thu · chấm vàng là mốc số dư</p>

        <section className="px-[18px] pt-[26px]">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-[21px] font-semibold">Tiền đang có</h2>
            <button
              type="button"
              onClick={() => setShowAccounts(true)}
              className="h-10 rounded-full border border-line px-3.5 text-sm font-medium"
            >
              Khoản tiền
            </button>
          </div>
          <p className="mt-0.5 text-[13px] text-mut">Dự kiến đến hết hôm nay: mốc gần nhất cộng các khoản đã ghi.</p>
          <div className="num mt-2 font-serif text-[34px] font-semibold leading-none">{formatVND(totalExpected)}</div>
          <ul className="mt-3 border-t border-line">
            {balances.map(({ account, expected }) => (
              <li key={account.id} className="flex items-center justify-between border-b border-line py-2.5 text-[15px]">
                <span className={account.hidden ? "text-mut" : ""}>
                  {account.name}
                  {account.hidden && <span className="text-[12.5px]"> · đã ẩn</span>}
                </span>
                <span className={`num font-medium ${expected !== null && expected < 0 ? "text-acc" : ""}`}>
                  {expected === null ? "—" : formatVND(expected)}
                </span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setCheckpointSheet(null)}
            className="mt-3 h-[50px] w-full rounded-xl bg-ink font-semibold text-paper"
          >
            Nhập số dư thực tế
          </button>
        </section>

        <section className="px-[18px] pt-[26px]">
          <h2 className="font-serif text-[21px] font-semibold">Các mốc</h2>
          <p className="mb-1 mt-0.5 text-[13px] text-mut">
            So với mốc trước: thiếu là đã tiêu mà chưa ghi, dư là có thu chưa ghi.
          </p>
          <ul>
            {results.map(({ checkpoint, total, missing }) => {
              const label = missing === null ? null : diffLabel(missing);
              return (
                <li key={checkpoint.id}>
                  <button
                    type="button"
                    onClick={() => setCheckpointSheet(checkpoint)}
                    className="flex w-full items-center gap-3 border-b border-line py-3 text-left"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[15px] font-medium">{formatDayTitle(checkpoint.date)}</div>
                      <div className="mt-0.5 text-[12.5px] text-mut">
                        {checkpoint.at === "start" ? "Đầu ngày" : "Cuối ngày"} ·{" "}
                        <span className="num">{formatVND(total)}</span>
                      </div>
                    </div>
                    <span className={`num text-sm font-semibold ${label ? label.tone : "text-mut"}`}>
                      {label ? label.text : "Mốc đầu"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {selectedDay && (
        <PersonalDaySheet
          date={selectedDay}
          entries={data.entries}
          accounts={data.accounts}
          onAdd={addEntries}
          onUpdate={updateEntry}
          onDelete={deleteEntry}
          onShiftDay={shiftDay}
          onClose={() => setSelectedDay(null)}
          notify={notify}
        />
      )}

      {showAccounts && (
        <AccountsSheet data={data} today={today} onUpdate={setData} onClose={() => setShowAccounts(false)} />
      )}

      {checkpointSheet !== undefined && (
        <CheckpointSheet
          data={data}
          editing={checkpointSheet}
          today={today}
          onSave={saveCheckpoint}
          onDelete={deleteCheckpoint}
          onClose={() => setCheckpointSheet(undefined)}
        />
      )}

      {hasConflict && (
        <ConflictSheet
          who="Thiết bị khác"
          onPull={onResolveConflictPull}
          onOverwrite={onResolveConflictOverwrite}
        />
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
