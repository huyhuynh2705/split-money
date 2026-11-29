import { useMemo, useState } from "react";
import ChoiceChip from "../../components/ChoiceChip";
import Icon from "../../components/Icon";
import type { Expense } from "../../types";
import { formatVND } from "../balances/settlement";
import { isWholeGroup, splitLabel, toggleShare, type Draft } from "./draft";
import { parseQuickLine, suggestTemplates } from "./suggestions";

type Props = {
  draft: Draft;
  onChange: (d: Draft) => void;
  members: string[];
  currentUser: string | null;
  expenses: Expense[];
  onSave: () => void;
  onCancelEdit: () => void;
};

type Picker = "payer" | "split" | null;

export default function QuickEntry({ draft, onChange, members, currentUser, expenses, onSave, onCancelEdit }: Props) {
  const [picker, setPicker] = useState<Picker>(null);

  const amount = Number(draft.amount);
  // Matches show only while typing, and at most 2, so the input stays above the keyboard.
  const templates = useMemo(
    () =>
      picker || !draft.note.trim()
        ? []
        : suggestTemplates(
            expenses,
            members,
            draft.note,
            amount ? { note: draft.note, amount, sharedWith: draft.sharedWith } : null,
            2,
          ),
    [picker, expenses, members, draft.note, amount, draft.sharedWith],
  );

  const whole = isWholeGroup(draft.sharedWith, members);
  const submit = () => {
    setPicker(null);
    onSave();
  };
  const chip = "flex h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm";

  return (
    <div className="flex min-h-0 flex-col border-t border-line bg-sheet px-3.5 pb-4 pt-2.5">
      {/* Optional rows scroll on their own when space is tight, keeping chips + input visible. */}
      <div className="min-h-0 overflow-y-auto">
        {draft.id && (
          <div className="mb-2 flex items-center justify-between text-[13px] text-acc">
            <span>Đang sửa khoản chi</span>
            <button type="button" onClick={onCancelEdit} className="h-8 px-1 text-mut">
              Huỷ sửa
            </button>
          </div>
        )}

        {draft.id && (
          <div className="mb-2 flex items-center gap-2">
            <label htmlFor="quick-date" className="text-[12.5px] text-mut">
              Ngày
            </label>
            <input
              id="quick-date"
              type="date"
              value={draft.date}
              onChange={(e) => e.target.value && onChange({ ...draft, date: e.target.value })}
              className="h-9 flex-1 rounded-lg border border-line bg-transparent px-2 text-base"
            />
          </div>
        )}

        {templates.length > 0 && (
          <div>
            <div className="mx-0.5 mb-1.5 text-xs text-mut">Khớp với khoản cũ</div>
            {templates.map((t) => (
              <button
                key={`${t.note}|${t.amount}|${t.sharedWith.join()}`}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() =>
                  onChange({
                    ...draft,
                    note: t.note,
                    amount: String(t.amount),
                    sharedWith: t.sharedWith,
                    line: `${t.note} ${t.amount}`,
                  })
                }
                className="mb-[5px] flex h-[46px] w-full items-center justify-between gap-2 rounded-xl bg-chip px-3.5 text-left text-[15px]"
              >
                <span className="truncate">{t.note}</span>
                <span className="num whitespace-nowrap text-[13px] text-mut">
                  {formatVND(t.amount)} · {splitLabel(t.sharedWith, members)}
                </span>
              </button>
            ))}
          </div>
        )}

        {picker && (
          <div>
            <div className="mx-0.5 mb-1.5 text-xs text-mut">{picker === "payer" ? "Ai chi?" : "Chia cho ai?"}</div>
            <div className="flex flex-wrap gap-1.5 pb-2.5">
              {picker === "payer" ? (
                members.map((m) => (
                  <ChoiceChip
                    key={m}
                    selected={draft.payer === m}
                    onClick={() => {
                      onChange({ ...draft, payer: m });
                      setPicker(null);
                    }}
                  >
                    {m}
                    {m === currentUser ? " (bạn)" : ""}
                  </ChoiceChip>
                ))
              ) : (
                <>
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
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="no-scrollbar my-1 mb-2 flex shrink-0 gap-1.5 overflow-x-auto">
        <button
          type="button"
          onClick={() => setPicker(picker === "payer" ? null : "payer")}
          aria-expanded={picker === "payer"}
          className={`${chip} bg-chip ${picker === "payer" ? "border-ink" : "border-transparent"}`}
        >
          <span className="text-[12.5px] text-mut">Người chi</span>
          {draft.payer}
        </button>
        <button
          type="button"
          onClick={() => setPicker(picker === "split" ? null : "split")}
          aria-expanded={picker === "split"}
          className={`${chip} bg-chip ${picker === "split" ? "border-ink" : "border-transparent"}`}
        >
          <span className="text-[12.5px] text-mut">Chia</span>
          {splitLabel(draft.sharedWith, members) || "—"}
        </button>
        <span className={`${chip} border-line`}>
          <span className="text-[12.5px] text-mut">Số tiền</span>
          <span className="num">{amount ? formatVND(amount) : "—"}</span>
          {amount > 0 && draft.sharedWith.length > 1 && (
            <span className="num text-[12.5px] text-mut">· {formatVND(amount / draft.sharedWith.length)}/người</span>
          )}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-2 rounded-2xl border border-line bg-paper py-[5px] pl-3.5 pr-[5px] focus-within:border-ink">
        <input
          aria-label="Ghi chú và số tiền"
          autoComplete="off"
          enterKeyHint="done"
          placeholder="Gõ: ăn trưa 180"
          value={draft.line}
          onChange={(e) => {
            setPicker(null);
            const parsed = parseQuickLine(e.target.value);
            onChange({
              ...draft,
              line: e.target.value,
              note: parsed.note,
              amount: parsed.amount ? String(parsed.amount) : "",
            });
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          className="h-[46px] min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-faint"
        />
        <button
          type="button"
          onClick={submit}
          aria-label={draft.id ? "Cập nhật" : "Lưu"}
          className="grid size-[46px] shrink-0 place-items-center rounded-xl bg-ink text-paper"
        >
          <Icon name="check" size={22} strokeWidth={2.4} />
        </button>
      </div>
      <p className="mx-0.5 mt-[7px] text-xs text-mut">Gõ ghi chú + số tiền. Gõ vài chữ để hiện khoản cũ khớp.</p>
    </div>
  );
}
