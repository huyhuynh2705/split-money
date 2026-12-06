import { useMemo, useRef, useState, type TouchEvent } from "react";
import Icon from "../../components/Icon";
import Sheet, { SheetHeader } from "../../components/Sheet";
import { newId } from "../../lib/storage";
import type { Entry, EntryKind } from "../../types";
import { formatVND } from "../balances/settlement";
import { normalize, parseQuickLine } from "../expenses/suggestions";
import { formatDayTitle, getISOWeek, parseDate } from "../expenses/week";

type Props = {
  date: string;
  entries: Entry[];
  onUpsert: (e: Entry) => void;
  onDelete: (id: string) => void;
  onShiftDay: (delta: number) => void;
  onClose: () => void;
  notify: (msg: string) => void;
};

type Draft = { id: string | null; date: string; kind: EntryKind; line: string };

const KINDS: [EntryKind, string][] = [
  ["chi", "Chi"],
  ["thu", "Thu"],
];

// Most frequent earlier entries of the same kind whose note contains what is typed.
function suggest(entries: Entry[], kind: EntryKind, query: string, limit: number): { note: string; amount: number }[] {
  const q = normalize(query);
  if (!q) return [];
  const rows = new Map<string, { note: string; amount: number; count: number; last: string }>();
  for (const e of entries) {
    const note = e.note.trim();
    if (e.kind !== kind || !note || !normalize(note).includes(q)) continue;
    const key = `${note}|${e.amount}`;
    const row = rows.get(key) ?? { note, amount: e.amount, count: 0, last: "" };
    row.count++;
    if (e.date > row.last) row.last = e.date;
    rows.set(key, row);
  }
  return Array.from(rows.values())
    .sort((a, b) => b.count - a.count || b.last.localeCompare(a.last))
    .slice(0, limit);
}

export default function PersonalDaySheet({ date, entries, onUpsert, onDelete, onShiftDay, onClose, notify }: Props) {
  // Newest-added first; entries are appended on add.
  const dayEntries = useMemo(() => entries.filter((e) => e.date === date).reverse(), [entries, date]);

  // Draft lives here, not in app data, so the 5s sync poll replacing `entries` never wipes typing.
  const [draft, setDraft] = useState<Draft>({ id: null, date, kind: "chi", line: "" });

  // Day changed via ‹ › or swipe: carry a half-typed new entry over; drop an in-progress edit.
  const [shownDate, setShownDate] = useState(date);
  if (shownDate !== date) {
    setShownDate(date);
    setDraft(draft.id ? { id: null, date, kind: "chi", line: "" } : { ...draft, date });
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
      suggest(entries, draft.kind, parsed.note, 2).filter(
        (m) => !(m.note === parsed.note && m.amount === parsed.amount),
      ),
    [entries, draft.kind, parsed.note, parsed.amount],
  );

  const dayChi = dayEntries.filter((e) => e.kind === "chi").reduce((s, e) => s + e.amount, 0);
  const dayThu = dayEntries.filter((e) => e.kind === "thu").reduce((s, e) => s + e.amount, 0);
  const weekNo = getISOWeek(parseDate(date)).week;
  const eyebrow = [`Tuần ${weekNo}`, dayChi ? `chi ${formatVND(dayChi)}` : "", dayThu ? `thu ${formatVND(dayThu)}` : ""]
    .filter(Boolean)
    .join(" · ");

  const resetDraft = () => setDraft({ id: null, date, kind: draft.kind, line: "" });

  const save = () => {
    if (!parsed.amount) {
      notify("Thêm số tiền ở cuối dòng, vd: ăn trưa 180");
      return;
    }
    if (draft.id && !entries.some((e) => e.id === draft.id)) {
      notify("Khoản này vừa bị xoá trên thiết bị khác.");
      resetDraft();
      return;
    }
    onUpsert({ id: draft.id ?? newId(), date: draft.date, kind: draft.kind, amount: parsed.amount, note: parsed.note });
    notify(
      !draft.id
        ? `Đã lưu ${draft.kind} ${formatVND(parsed.amount)}`
        : draft.date !== date
          ? `Đã chuyển sang ${formatDayTitle(draft.date)}`
          : "Đã cập nhật",
    );
    resetDraft();
  };

  const remove = (e: Entry) => {
    if (!confirm(`Xoá khoản "${e.note || formatVND(e.amount)}"?`)) return;
    onDelete(e.id);
    if (draft.id === e.id) resetDraft();
  };

  const chip = "flex h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm";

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
                className={`flex items-center gap-2 border-b border-line py-3 ${
                  editing ? "-mx-2.5 rounded-[10px] border-transparent bg-chip px-2.5" : ""
                }`}
              >
                <div className="min-w-0 flex-1 truncate text-[15px] font-medium">{e.note || "Không ghi chú"}</div>
                <span className={`num font-serif text-base font-semibold ${e.kind === "thu" ? "text-pos" : ""}`}>
                  {e.kind === "thu" ? "+" : ""}
                  {formatVND(e.amount)}
                </span>
                <button
                  type="button"
                  onClick={() => setDraft({ id: e.id, date: e.date, kind: e.kind, line: `${e.note} ${e.amount}`.trim() })}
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
              {matches.map((m) => (
                <button
                  key={`${m.note}|${m.amount}`}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setDraft({ ...draft, line: `${m.note} ${m.amount}` })}
                  className="mb-[5px] flex h-[46px] w-full items-center justify-between gap-2 rounded-xl bg-chip px-3.5 text-left text-[15px]"
                >
                  <span className="truncate">{m.note}</span>
                  <span className="num whitespace-nowrap text-[13px] text-mut">{formatVND(m.amount)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="my-1 mb-2 flex shrink-0 items-center gap-1.5">
          <div className="flex rounded-full bg-chip p-[3px]" role="radiogroup" aria-label="Loại khoản">
            {KINDS.map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={draft.kind === k}
                onClick={() => setDraft({ ...draft, kind: k })}
                className={`h-8 rounded-full px-4 text-sm ${
                  draft.kind === k
                    ? `bg-sheet font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.1)] ${k === "thu" ? "text-pos" : ""}`
                    : "text-mut"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className={`${chip} border-line`}>
            <span className="text-[12.5px] text-mut">Số tiền</span>
            <span className="num">{parsed.amount ? formatVND(parsed.amount) : "—"}</span>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2 rounded-2xl border border-line bg-paper py-[5px] pl-3.5 pr-[5px] focus-within:border-ink">
          <input
            aria-label="Ghi chú và số tiền"
            autoComplete="off"
            enterKeyHint="done"
            placeholder={draft.kind === "thu" ? "Gõ: lương 15000" : "Gõ: ăn trưa 50"}
            value={draft.line}
            onChange={(e) => setDraft({ ...draft, line: e.target.value })}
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
