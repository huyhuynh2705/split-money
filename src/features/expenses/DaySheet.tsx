import { useMemo, useRef, useState, type TouchEvent } from "react";
import Icon from "../../components/Icon";
import Sheet, { SheetHeader } from "../../components/Sheet";
import { newId } from "../../lib/storage";
import type { Expense } from "../../types";
import { formatVND } from "../balances/settlement";
import type { EntryMode } from "../sync/identity";
import { draftFromExpense, newDraft, splitLabel, type Draft } from "./draft";
import FullEntryForm from "./FullEntryForm";
import QuickEntry from "./QuickEntry";
import { formatDayTitle, getISOWeek, getWeekKey, parseDate } from "./week";

type Props = {
  date: string;
  expenses: Expense[];
  members: string[];
  currentUser: string | null;
  doneWeeks: Set<string>;
  entryMode: EntryMode;
  onEntryModeChange: (m: EntryMode) => void;
  onUpsert: (e: Expense) => void;
  onDelete: (id: string) => void;
  onReopenWeek: (weekKey: string) => void;
  onShiftDay: (delta: number) => void;
  onClose: () => void;
  notify: (msg: string) => void;
};

export default function DaySheet({
  date,
  expenses,
  members,
  currentUser,
  doneWeeks,
  entryMode,
  onEntryModeChange,
  onUpsert,
  onDelete,
  onReopenWeek,
  onShiftDay,
  onClose,
  notify,
}: Props) {
  // Newest-added first; expenses are appended on add.
  const dayExpenses = useMemo(() => expenses.filter((e) => e.date === date).reverse(), [expenses, date]);
  const weekKey = getWeekKey(date);
  const locked = doneWeeks.has(weekKey);
  const quick = entryMode === "quick";

  // Draft lives here, not in app data, so the 5s sync poll replacing `expenses` never wipes typing.
  const [draft, setDraft] = useState<Draft | null>(() =>
    quick || dayExpenses.length === 0 ? newDraft(date, members, currentUser) : null,
  );
  const quickDraft = draft ?? newDraft(date, members, currentUser);

  // Day changed via ‹ › or swipe: carry a half-typed new entry over to the new day.
  // An in-progress edit belongs to an expense on the old day, so it is dropped.
  const [shownDate, setShownDate] = useState(date);
  if (shownDate !== date) {
    setShownDate(date);
    setDraft(
      draft && !draft.id
        ? { ...draft, date }
        : quick || dayExpenses.length === 0
          ? newDraft(date, members, currentUser)
          : null,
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

  const dayTotal = dayExpenses.reduce((s, e) => s + e.amount, 0);
  const weekNo = getISOWeek(parseDate(date)).week;

  const switchMode = (m: EntryMode) => {
    if (m === entryMode) return;
    onEntryModeChange(m);
    if (m === "quick") {
      if (draft) setDraft({ ...draft, line: `${draft.note} ${draft.amount}`.trim() });
      return;
    }
    const untouched = !draft || (!draft.id && !draft.amount && !draft.note.trim());
    if (untouched) setDraft(dayExpenses.length ? null : newDraft(date, members, currentUser));
  };

  const save = () => {
    const d = quick ? quickDraft : draft;
    if (!d) return;
    const amount = Number(d.amount);
    if (!amount || amount <= 0) {
      notify(quick ? "Thêm số tiền ở cuối dòng, vd: ăn trưa 180" : "Nhập số tiền");
      return;
    }
    if (!members.includes(d.payer)) {
      notify("Chọn người chi");
      return;
    }
    if (d.sharedWith.length === 0) {
      notify("Chọn ít nhất 1 người để chia");
      return;
    }
    // Re-check at save time: someone else may have settled the week while this sheet was open.
    if (doneWeeks.has(weekKey) || doneWeeks.has(getWeekKey(d.date))) {
      notify("Tuần này đã chốt. Mở lại tuần để thêm hoặc sửa.");
      return;
    }
    if (d.id && !expenses.some((e) => e.id === d.id)) {
      notify("Khoản chi này vừa bị người khác xoá.");
      setDraft(null);
      return;
    }
    onUpsert({
      id: d.id ?? newId(),
      date: d.date,
      payer: d.payer,
      amount,
      sharedWith: members.filter((m) => d.sharedWith.includes(m)),
      note: d.note.trim(),
    });
    notify(
      !d.id ? `Đã lưu ${formatVND(amount)}` : d.date !== date ? `Đã chuyển sang ${formatDayTitle(d.date)}` : "Đã cập nhật",
    );
    setDraft(null);
  };

  const remove = (e: Expense) => {
    if (!confirm(`Xoá khoản "${e.note || formatVND(e.amount)}"?`)) return;
    onDelete(e.id);
    if (draft?.id === e.id) setDraft(null);
  };

  const cancelEdit = () => setDraft(null);

  return (
    <Sheet label={formatDayTitle(date)} onClose={onClose}>
      {/* One scroll area for header + list: when the keyboard leaves little room, this part gives way
          first (huge shrink factor, since flex shrinks proportionally) so the entry row stays visible.
          The header is sticky so it stays pinned otherwise. */}
      <div className="min-h-0 grow shrink-[1000] overflow-y-auto" {...swipe}>
        <div className="sticky top-0 z-10 bg-sheet">
          <SheetHeader
            eyebrow={`Tuần ${weekNo}${locked ? " · đã chốt" : ""}${dayTotal ? ` · ${formatVND(dayTotal)}` : ""}`}
            title={formatDayTitle(date)}
            onClose={onClose}
            onPrev={() => onShiftDay(-1)}
            onNext={() => onShiftDay(1)}
          />
        </div>

        {!locked && (
          <div
            className="mx-[18px] mb-2.5 flex shrink-0 rounded-xl bg-chip p-[3px]"
            role="radiogroup"
            aria-label="Cách nhập"
          >
            {(
              [
                ["quick", "Nhập nhanh"],
                ["form", "Đủ trường"],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={entryMode === m}
                onClick={() => switchMode(m)}
                className={`h-[38px] flex-1 rounded-[9px] text-sm ${
                  entryMode === m ? "bg-sheet font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.1)]" : "text-mut"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <div className="px-[18px] pb-3">
          {dayExpenses.map((e) => {
            const editing = draft?.id === e.id;
            return (
              <div
                key={e.id}
                className={`flex items-center gap-2 border-b border-line py-3 ${
                  editing ? "-mx-2.5 rounded-[10px] border-transparent bg-chip px-2.5" : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-medium">{e.note || "Không ghi chú"}</div>
                  <div className="mt-0.5 truncate text-[12.5px] text-mut">
                    {e.payer} chi · chia {splitLabel(e.sharedWith, members)}
                  </div>
                </div>
                <span className="num font-serif text-base font-semibold">{formatVND(e.amount)}</span>
                {!locked && (
                  <>
                    <button
                      type="button"
                      onClick={() => setDraft(draftFromExpense(e))}
                      aria-label={`Sửa ${e.note || "khoản chi"}`}
                      className="grid size-10 place-items-center rounded-full text-mut"
                    >
                      <Icon name="pencil" size={18} />
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(e)}
                      aria-label={`Xoá ${e.note || "khoản chi"}`}
                      className="grid size-10 place-items-center rounded-full text-mut"
                    >
                      <Icon name="trash" size={18} />
                    </button>
                  </>
                )}
              </div>
            );
          })}

          {locked ? (
            <div className="mt-3 flex items-center gap-3 rounded-xl border border-line p-3.5">
              <Icon name="lock" size={20} className="shrink-0 text-mut" />
              <p className="flex-1 text-sm text-mut">
                {dayExpenses.length === 0 ? "Chưa có khoản nào. " : ""}Tuần đã chốt, mở lại tuần để thêm hoặc sửa.
              </p>
              <button
                type="button"
                onClick={() => onReopenWeek(weekKey)}
                className="h-10 shrink-0 rounded-full border border-line px-3.5 text-sm font-semibold"
              >
                Mở lại tuần
              </button>
            </div>
          ) : (
            !quick &&
            (draft ? (
              <FullEntryForm
                draft={draft}
                onChange={setDraft}
                members={members}
                currentUser={currentUser}
                expenses={expenses}
                onSave={save}
                onCancel={dayExpenses.length > 0 || draft.id ? cancelEdit : undefined}
              />
            ) : (
              <button
                type="button"
                onClick={() => setDraft(newDraft(date, members, currentUser))}
                className="mt-3 flex h-[50px] w-full items-center justify-center gap-2 rounded-xl border-[1.5px] border-dashed border-line font-medium"
              >
                <Icon name="plus" size={18} /> Thêm khoản chi
              </button>
            ))
          )}
        </div>
      </div>

      {!locked && quick && (
        <QuickEntry
          draft={quickDraft}
          onChange={setDraft}
          members={members}
          currentUser={currentUser}
          expenses={expenses}
          onSave={save}
          onCancelEdit={cancelEdit}
        />
      )}
    </Sheet>
  );
}
