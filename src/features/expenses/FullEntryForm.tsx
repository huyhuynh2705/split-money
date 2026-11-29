import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import ChoiceChip from "../../components/ChoiceChip";
import type { Expense } from "../../types";
import { formatVND } from "../balances/settlement";
import { digitsOnly, isWholeGroup, toggleShare, type Draft } from "./draft";
import { suggestAmounts, suggestNotes } from "./suggestions";

type Props = {
  draft: Draft;
  onChange: (d: Draft) => void;
  members: string[];
  currentUser: string | null;
  expenses: Expense[];
  onSave: () => void;
  onCancel?: () => void;
};

type Field = "amount" | "note" | null;

export default function FullEntryForm({ draft, onChange, members, currentUser, expenses, onSave, onCancel }: Props) {
  const [active, setActive] = useState<Field>(null);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const amountRows = useMemo(
    () => (active === "amount" ? suggestAmounts(expenses, draft.amount) : []),
    [active, expenses, draft.amount],
  );
  const noteRows = useMemo(
    () => (active === "note" ? suggestNotes(expenses, draft.note) : []),
    [active, expenses, draft.note],
  );

  // Suggestion rows render above the focused field and push it down; keep the field on screen.
  useEffect(() => {
    if (active && document.activeElement instanceof HTMLElement)
      document.activeElement.scrollIntoView({ block: "nearest" });
  }, [active, amountRows.length, noteRows.length]);

  const focusField = (f: Field) => {
    if (blurTimer.current) clearTimeout(blurTimer.current);
    setActive(f);
  };
  // Delay so a tap on a suggestion row still lands before the list disappears.
  const blurField = () => {
    blurTimer.current = setTimeout(() => setActive(null), 200);
  };

  const whole = isWholeGroup(draft.sharedWith, members);
  const amount = Number(draft.amount);
  const perPerson = amount && draft.sharedWith.length ? amount / draft.sharedWith.length : 0;

  const rowClass = "flex h-[42px] w-full items-center justify-between px-3 text-left text-[15px]";
  const keepFocus = (e: MouseEvent) => e.preventDefault();

  return (
    <div className="pt-1.5">
      <h3 className="mb-0.5 mt-2.5 font-serif text-[17px] font-semibold">
        {draft.id ? "Sửa khoản chi" : "Khoản chi mới"}
      </h3>

      {draft.id && (
        <>
          <label htmlFor="entry-date" className="mb-1.5 mt-3.5 block text-[12.5px] text-mut">
            Ngày
          </label>
          <input
            id="entry-date"
            type="date"
            value={draft.date}
            onChange={(e) => e.target.value && onChange({ ...draft, date: e.target.value })}
            className="h-11 w-full rounded-lg border border-line bg-transparent px-3 text-base"
          />
        </>
      )}

      <span className="mb-1.5 mt-3.5 block text-[12.5px] text-mut">Ai chi</span>
      <div className="flex flex-wrap gap-[5px]">
        {members.map((m) => (
          <ChoiceChip key={m} selected={draft.payer === m} onClick={() => onChange({ ...draft, payer: m })}>
            {m}
            {m === currentUser ? " (bạn)" : ""}
          </ChoiceChip>
        ))}
      </div>

      <label htmlFor="entry-amount" className="mb-1.5 mt-3.5 block text-[12.5px] text-mut">
        Số tiền
      </label>
      {amountRows.length > 0 && (
        <div className="mb-1.5 overflow-hidden rounded-[10px] bg-chip" role="listbox" aria-label="Gợi ý số tiền">
          {amountRows.map((r, i) => (
            <button
              key={r.amount}
              type="button"
              role="option"
              aria-selected={false}
              onMouseDown={keepFocus}
              onClick={() => {
                onChange({ ...draft, amount: String(r.amount), note: draft.note || r.note });
                setActive(null);
              }}
              className={`${rowClass} ${i > 0 ? "border-t border-line" : ""}`}
            >
              <span className="num">{formatVND(r.amount)}</span>
              <small className="text-[12.5px] text-mut">{r.note}</small>
            </button>
          ))}
        </div>
      )}
      <div className="flex items-baseline border-b-[1.5px] border-ink">
        <input
          id="entry-amount"
          inputMode="numeric"
          autoComplete="off"
          placeholder="0"
          value={draft.amount ? Number(draft.amount).toLocaleString("vi-VN") : ""}
          onChange={(e) => onChange({ ...draft, amount: digitsOnly(e.target.value) })}
          onFocus={() => focusField("amount")}
          onBlur={blurField}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
          }}
          className="num min-w-0 flex-1 bg-transparent py-0.5 font-serif text-[40px] font-semibold outline-none placeholder:text-faint"
        />
        <span className="font-serif text-[22px] text-mut">k</span>
      </div>

      <span className="mb-1.5 mt-3.5 block text-[12.5px] text-mut">
        Chia cho
        {perPerson > 0 && <span className="num text-ink"> · mỗi người {formatVND(perPerson)}</span>}
      </span>
      <div className="flex flex-wrap gap-[5px]">
        <ChoiceChip selected={whole} onClick={() => onChange({ ...draft, sharedWith: [...members] })}>
          Cả nhóm
        </ChoiceChip>
        {members.map((m) => (
          <ChoiceChip
            key={m}
            selected={!whole && draft.sharedWith.includes(m)}
            onClick={() => onChange({ ...draft, sharedWith: toggleShare(draft.sharedWith, members, m) })}
          >
            {m}
          </ChoiceChip>
        ))}
      </div>

      <label htmlFor="entry-note" className="mb-1.5 mt-3.5 block text-[12.5px] text-mut">
        Ghi chú
      </label>
      {noteRows.length > 0 && (
        <div className="mb-1.5 overflow-hidden rounded-[10px] bg-chip" role="listbox" aria-label="Gợi ý ghi chú">
          {noteRows.map((r, i) => (
            <button
              key={r.note}
              type="button"
              role="option"
              aria-selected={false}
              onMouseDown={keepFocus}
              onClick={() => {
                onChange({ ...draft, note: r.note, amount: draft.amount || String(r.amount) });
                setActive(null);
              }}
              className={`${rowClass} ${i > 0 ? "border-t border-line" : ""}`}
            >
              <span>{r.note}</span>
              <small className="num text-[12.5px] text-mut">thường {formatVND(r.amount)}</small>
            </button>
          ))}
        </div>
      )}
      <input
        id="entry-note"
        autoComplete="off"
        enterKeyHint="done"
        placeholder="vd: ăn trưa, đổ xăng…"
        value={draft.note}
        onChange={(e) => onChange({ ...draft, note: e.target.value })}
        onFocus={() => focusField("note")}
        onBlur={blurField}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onSave();
          }
        }}
        className="h-[46px] w-full border-b-[1.5px] border-ink bg-transparent text-[17px] outline-none placeholder:text-faint"
      />

      <button
        type="button"
        onClick={onSave}
        className="mt-5 h-[54px] w-full rounded-[14px] bg-ink text-base font-semibold text-paper"
      >
        {draft.id ? "Cập nhật" : "Ghi vào sổ"}
      </button>
      {onCancel && (
        <button type="button" onClick={onCancel} className="h-11 w-full text-sm text-mut">
          Huỷ
        </button>
      )}
    </div>
  );
}
