import { useMemo, useRef, useState, type TouchEvent } from "react";
import ChoiceChip from "../../components/ChoiceChip";
import Icon from "../../components/Icon";
import Sheet, { SheetHeader } from "../../components/Sheet";
import { newId } from "../../lib/storage";
import type { Account, Entry, EntryKind } from "../../types";
import { formatVND } from "../balances/settlement";
import { normalize, parseQuickLine } from "../expenses/suggestions";
import { formatDayTitle, getISOWeek, parseDate } from "../expenses/week";
import DayPicker from "./DayPicker";
import { getLastAccount, saveLastAccount } from "./ledger";

type Props = {
  date: string;
  entries: Entry[];
  accounts: Account[];
  onAdd: (entries: Entry[]) => void;
  onUpdate: (e: Entry) => void;
  onDelete: (id: string) => void;
  onShiftDay: (delta: number) => void;
  onClose: () => void;
  notify: (msg: string) => void;
};

type Draft = {
  id: string | null;
  date: string;
  kind: EntryKind;
  line: string;
  accountId: string;
  toAccountId: string;
  days: string[]; // new entries only: every day the entry is added to
};

type Picker = "from" | "to" | "days" | null;

const KINDS: [EntryKind, string][] = [
  ["chi", "Chi"],
  ["thu", "Thu"],
  ["chuyen", "Chuyển"],
];

type Match = { note: string; amount: number; accountId: string; toAccountId?: string };

// Most frequent earlier entries of the same kind whose note contains what is typed.
function suggest(entries: Entry[], kind: EntryKind, query: string, limit: number): Match[] {
  const q = normalize(query);
  if (!q) return [];
  const rows = new Map<string, Match & { count: number; last: string }>();
  for (const e of entries) {
    const note = e.note.trim();
    if (e.kind !== kind || !note || !normalize(note).includes(q)) continue;
    const key = `${note}|${e.amount}|${e.accountId}|${e.toAccountId ?? ""}`;
    const row = rows.get(key) ?? {
      note,
      amount: e.amount,
      accountId: e.accountId,
      toAccountId: e.toAccountId,
      count: 0,
      last: "",
    };
    row.count++;
    if (e.date > row.last) row.last = e.date;
    rows.set(key, row);
  }
  return Array.from(rows.values())
    .sort((a, b) => b.count - a.count || b.last.localeCompare(a.last))
    .slice(0, limit);
}

export default function PersonalDaySheet({
  date,
  entries,
  accounts,
  onAdd,
  onUpdate,
  onDelete,
  onShiftDay,
  onClose,
  notify,
}: Props) {
  // Newest-added first; entries are appended on add.
  const dayEntries = useMemo(() => entries.filter((e) => e.date === date).reverse(), [entries, date]);
  const visible = useMemo(() => accounts.filter((a) => !a.hidden), [accounts]);
  const nameOf = (id: string | undefined) => accounts.find((a) => a.id === id)?.name ?? "Chưa gắn khoản";

  const freshDraft = (d: string, kind: EntryKind = "chi"): Draft => {
    const last = getLastAccount();
    const from = visible.find((a) => a.id === last)?.id ?? visible[0]?.id ?? "";
    const to = visible.find((a) => a.id !== from)?.id ?? "";
    return { id: null, date: d, kind, line: "", accountId: from, toAccountId: to, days: [d] };
  };

  // Draft lives here, not in app data, so the 5s sync poll replacing `entries` never wipes typing.
  const [draft, setDraft] = useState<Draft>(() => freshDraft(date));
  const [picker, setPicker] = useState<Picker>(null);

  // Day changed via ‹ › or swipe: carry a half-typed new entry over; drop an in-progress edit.
  // A hand-picked set of days stays as is; a single day follows the sheet.
  const [shownDate, setShownDate] = useState(date);
  if (shownDate !== date) {
    setShownDate(date);
    setDraft(
      draft.id ? freshDraft(date) : { ...draft, date, days: draft.days.length > 1 ? draft.days : [date] },
    );
  }

  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const swipe = {
    onTouchStart: (e: TouchEvent) => {
      const t = e.touches[0];
      // Leave text fields alone so selecting text or moving the caret never flips the day.
      touchStart.current = (e.target as HTMLElement).closest("input, textarea, select")
        ? null
        : { x: t.clientX, y: t.clientY };
    },
    onTouchEnd: (e: TouchEvent) => {
      const start = touchStart.current;
      touchStart.current = null;
      if (!start) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) onShiftDay(dx < 0 ? 1 : -1);
    },
  };

  const parsed = parseQuickLine(draft.line);
  // At most 2 matches, so the input stays above the keyboard.
  const matches = useMemo(
    () =>
      picker
        ? []
        : suggest(entries, draft.kind, parsed.note, 2).filter(
            (m) => !(m.note === parsed.note && m.amount === parsed.amount),
          ),
    [picker, entries, draft.kind, parsed.note, parsed.amount],
  );

  const dayChi = dayEntries.filter((e) => e.kind === "chi").reduce((s, e) => s + e.amount, 0);
  const dayThu = dayEntries.filter((e) => e.kind === "thu").reduce((s, e) => s + e.amount, 0);
  const weekNo = getISOWeek(parseDate(date)).week;
  const eyebrow = [`Tuần ${weekNo}`, dayChi ? `chi ${formatVND(dayChi)}` : "", dayThu ? `thu ${formatVND(dayThu)}` : ""]
    .filter(Boolean)
    .join(" · ");

  const resetDraft = () => {
    setPicker(null);
    setDraft(freshDraft(date, draft.kind));
  };

  const save = () => {
    if (!parsed.amount) {
      notify("Thêm số tiền ở cuối dòng, vd: ăn trưa 45");
      return;
    }
    const exists = (id: string) => accounts.some((a) => a.id === id);
    if (!exists(draft.accountId)) {
      notify("Chọn khoản tiền");
      return;
    }
    if (draft.kind === "chuyen" && (!exists(draft.toAccountId) || draft.toAccountId === draft.accountId)) {
      notify("Chọn khoản nhận khác khoản chuyển đi");
      return;
    }
    if (draft.id && !entries.some((e) => e.id === draft.id)) {
      notify("Khoản này vừa bị xoá trên thiết bị khác.");
      resetDraft();
      return;
    }
    if (!draft.id && draft.days.length === 0) {
      notify("Chọn ít nhất 1 ngày");
      return;
    }
    const base = {
      kind: draft.kind,
      amount: parsed.amount,
      note: parsed.note,
      accountId: draft.accountId,
      ...(draft.kind === "chuyen" ? { toAccountId: draft.toAccountId } : {}),
    };
    saveLastAccount(draft.accountId);
    if (draft.id) {
      onUpdate({ id: draft.id, date: draft.date, ...base });
      notify(draft.date !== date ? `Đã chuyển sang ${formatDayTitle(draft.date)}` : "Đã cập nhật");
    } else {
      onAdd(draft.days.map((d) => ({ id: newId(), date: d, ...base })));
      const label = draft.kind === "chuyen" ? "chuyển" : draft.kind;
      notify(
        draft.days.length > 1
          ? `Đã lưu ${label} ${formatVND(parsed.amount)} vào ${draft.days.length} ngày`
          : `Đã lưu ${label} ${formatVND(parsed.amount)}`,
      );
    }
    resetDraft();
  };

  const remove = (e: Entry) => {
    if (!confirm(`Xoá khoản "${e.note || formatVND(e.amount)}"?`)) return;
    onDelete(e.id);
    if (draft.id === e.id) resetDraft();
  };

  const accountLabel = (e: Entry) =>
    e.kind === "chuyen" ? `${nameOf(e.accountId)} → ${nameOf(e.toAccountId)}` : nameOf(e.accountId);

  const chip = "flex h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm";
  const togglePicker = (p: Picker) => setPicker(picker === p ? null : p);

  return (
    <Sheet label={formatDayTitle(date)} onClose={onClose}>
      {/* Header + list give way first when the keyboard leaves little room, keeping the entry row visible. */}
      <div className="min-h-0 grow shrink-[1000] overflow-y-auto" {...swipe}>
        <div className="sticky top-0 z-10 bg-sheet">
          <SheetHeader
            eyebrow={eyebrow}
            title={formatDayTitle(date)}
            onClose={onClose}
            onPrev={() => onShiftDay(-1)}
            onNext={() => onShiftDay(1)}
          />
        </div>

        <div className="px-[18px] pb-3">
          {dayEntries.length === 0 && <p className="py-3 text-sm text-mut">Chưa có khoản nào.</p>}
          {dayEntries.map((e) => {
            const editing = draft.id === e.id;
            return (
              <div
                key={e.id}
                className={`flex items-center gap-2 border-b border-line py-2.5 ${
                  editing ? "-mx-2.5 rounded-[10px] border-transparent bg-chip px-2.5" : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-medium">{e.note || "Không ghi chú"}</div>
                  <div className="mt-0.5 truncate text-[12.5px] text-mut">
                    {e.kind === "chuyen" ? "Chuyển · " : ""}
                    {accountLabel(e)}
                  </div>
                </div>
                <span
                  className={`num font-serif text-base font-semibold ${
                    e.kind === "thu" ? "text-pos" : e.kind === "chuyen" ? "text-mut" : ""
                  }`}
                >
                  {e.kind === "thu" ? "+" : ""}
                  {formatVND(e.amount)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPicker(null);
                    setDraft({
                      id: e.id,
                      date: e.date,
                      kind: e.kind,
                      line: `${e.note} ${e.amount}`.trim(),
                      accountId: e.accountId,
                      toAccountId: e.toAccountId ?? visible.find((a) => a.id !== e.accountId)?.id ?? "",
                      days: [e.date],
                    });
                  }}
                  aria-label={`Sửa ${e.note || "khoản"}`}
                  className="grid size-10 place-items-center rounded-full text-mut"
                >
                  <Icon name="pencil" size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => remove(e)}
                  aria-label={`Xoá ${e.note || "khoản"}`}
                  className="grid size-10 place-items-center rounded-full text-mut"
                >
                  <Icon name="trash" size={18} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex min-h-0 flex-col border-t border-line bg-sheet px-3.5 pb-4 pt-2.5">
        {/* Optional rows scroll on their own when space is tight, keeping chips + input visible. */}
        <div className="min-h-0 overflow-y-auto">
          {draft.id && (
            <>
              <div className="mb-2 flex items-center justify-between text-[13px] text-acc">
                <span>Đang sửa khoản</span>
                <button type="button" onClick={resetDraft} className="h-8 px-1 text-mut">
                  Huỷ sửa
                </button>
              </div>
              <div className="mb-2 flex items-center gap-2">
                <label htmlFor="personal-date" className="text-[12.5px] text-mut">
                  Ngày
                </label>
                <input
                  id="personal-date"
                  type="date"
                  value={draft.date}
                  onChange={(e) => e.target.value && setDraft({ ...draft, date: e.target.value })}
                  className="h-9 flex-1 rounded-lg border border-line bg-transparent px-2 text-base"
                />
              </div>
            </>
          )}

          {matches.length > 0 && (
            <div>
              <div className="mx-0.5 mb-1.5 text-xs text-mut">Khớp với khoản cũ</div>
              {matches.map((m) => {
                const usable = (id: string | undefined) => (visible.some((a) => a.id === id) ? id : undefined);
                return (
                  <button
                    key={`${m.note}|${m.amount}|${m.accountId}|${m.toAccountId ?? ""}`}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        line: `${m.note} ${m.amount}`,
                        accountId: usable(m.accountId) ?? draft.accountId,
                        toAccountId: usable(m.toAccountId) ?? draft.toAccountId,
                      })
                    }
                    className="mb-[5px] flex h-[46px] w-full items-center justify-between gap-2 rounded-xl bg-chip px-3.5 text-left text-[15px]"
                  >
                    <span className="truncate">{m.note}</span>
                    <span className="num whitespace-nowrap text-[13px] text-mut">
                      {formatVND(m.amount)} ·{" "}
                      {draft.kind === "chuyen"
                        ? `${nameOf(m.accountId)} → ${nameOf(m.toAccountId)}`
                        : nameOf(m.accountId)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {(picker === "from" || picker === "to") && (
            <div>
              <div className="mx-0.5 mb-1.5 text-xs text-mut">
                {picker === "to" ? "Chuyển vào khoản nào?" : draft.kind === "chuyen" ? "Chuyển từ khoản nào?" : "Khoản tiền"}
              </div>
              <div className="flex flex-wrap gap-1.5 pb-2.5">
                {visible.map((a) => (
                  <ChoiceChip
                    key={a.id}
                    selected={(picker === "to" ? draft.toAccountId : draft.accountId) === a.id}
                    onClick={() => {
                      // Picking the account already on the other side of a transfer swaps the two.
                      setDraft(
                        picker === "to"
                          ? { ...draft, toAccountId: a.id, accountId: a.id === draft.accountId ? draft.toAccountId : draft.accountId }
                          : { ...draft, accountId: a.id, toAccountId: a.id === draft.toAccountId ? draft.accountId : draft.toAccountId },
                      );
                      setPicker(null);
                    }}
                  >
                    {a.name}
                  </ChoiceChip>
                ))}
              </div>
            </div>
          )}

          {picker === "days" && (
            <DayPicker anchor={date} selected={draft.days} onChange={(days) => setDraft({ ...draft, days })} />
          )}
        </div>

        <div className="my-1 mb-2 flex shrink-0 items-center gap-1.5">
          <div className="flex shrink-0 rounded-full bg-chip p-[3px]" role="radiogroup" aria-label="Loại khoản">
            {KINDS.map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={draft.kind === k}
                onClick={() => setDraft({ ...draft, kind: k })}
                className={`h-8 rounded-full px-3 text-sm ${
                  draft.kind === k
                    ? `bg-sheet font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.1)] ${k === "thu" ? "text-pos" : ""}`
                    : "text-mut"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="num ml-auto whitespace-nowrap text-sm text-mut">
            {parsed.amount ? formatVND(parsed.amount) : ""}
          </span>
        </div>

        <div className="no-scrollbar mb-2 flex shrink-0 gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => togglePicker("from")}
            aria-expanded={picker === "from"}
            className={`${chip} bg-chip ${picker === "from" ? "border-ink" : "border-transparent"}`}
          >
            <span className="text-[12.5px] text-mut">{draft.kind === "chuyen" ? "Từ" : "Khoản"}</span>
            {nameOf(draft.accountId)}
          </button>
          {draft.kind === "chuyen" && (
            <button
              type="button"
              onClick={() => togglePicker("to")}
              aria-expanded={picker === "to"}
              className={`${chip} bg-chip ${picker === "to" ? "border-ink" : "border-transparent"}`}
            >
              <span className="text-[12.5px] text-mut">Đến</span>
              {nameOf(draft.toAccountId)}
            </button>
          )}
          {!draft.id && (
            <button
              type="button"
              onClick={() => togglePicker("days")}
              aria-expanded={picker === "days"}
              className={`${chip} bg-chip ${picker === "days" ? "border-ink" : "border-transparent"}`}
            >
              {draft.days.length > 1 || draft.days[0] !== date ? `${draft.days.length} ngày` : "Nhiều ngày"}
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2 rounded-2xl border border-line bg-paper py-[5px] pl-3.5 pr-[5px] focus-within:border-ink">
          <input
            aria-label="Ghi chú và số tiền"
            autoComplete="off"
            enterKeyHint="done"
            placeholder={
              draft.kind === "thu" ? "Gõ: lương 15000" : draft.kind === "chuyen" ? "Gõ: rút ATM 500" : "Gõ: ăn trưa 45"
            }
            value={draft.line}
            onChange={(e) => {
              setPicker(null);
              setDraft({ ...draft, line: e.target.value });
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                save();
              }
            }}
            className="h-[46px] min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-faint"
          />
          <button
            type="button"
            onClick={save}
            aria-label={draft.id ? "Cập nhật" : "Lưu"}
            className="grid size-[46px] shrink-0 place-items-center rounded-xl bg-ink text-paper"
          >
            <Icon name="check" size={22} strokeWidth={2.4} />
          </button>
        </div>
        <p className="mx-0.5 mt-[7px] text-xs text-mut">Gõ ghi chú + số tiền. Gõ vài chữ để hiện khoản cũ khớp.</p>
      </div>
    </Sheet>
  );
}
