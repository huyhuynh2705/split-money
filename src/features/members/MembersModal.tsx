import { useState } from "react";
import Icon from "../../components/Icon";
import Sheet, { SheetHeader } from "../../components/Sheet";
import type { Expense } from "../../types";

type Props = {
  members: string[];
  expenses: Expense[];
  onSave: (members: string[]) => void;
  onClose: () => void;
};

export default function MembersModal({ members, expenses, onSave, onClose }: Props) {
  const [list, setList] = useState<string[]>(members);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  const usedSet = new Set<string>();
  for (const e of expenses) {
    usedSet.add(e.payer);
    e.sharedWith.forEach((p) => usedSet.add(p));
  }

  const add = () => {
    const name = draft.trim();
    if (!name) return;
    if (list.includes(name)) {
      setError("Tên đã tồn tại.");
      return;
    }
    setList((prev) => [...prev, name]);
    setDraft("");
    setError("");
  };

  const remove = (m: string) => {
    if (usedSet.has(m)) {
      setError(`Không thể xoá "${m}" vì đã có chi tiêu liên quan. Hãy xoá các chi tiêu trước.`);
      return;
    }
    setList((prev) => prev.filter((x) => x !== m));
    setError("");
  };

  const submit = () => {
    if (list.length < 2) {
      setError("Cần ít nhất 2 thành viên.");
      return;
    }
    onSave(list);
  };

  return (
    <Sheet label="Thành viên" onClose={onClose}>
      <SheetHeader eyebrow={`${list.length} người`} title="Thành viên" onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto px-[18px] pb-3">
        <ul>
          {list.map((m) => {
            const used = usedSet.has(m);
            return (
              <li key={m} className="flex items-center gap-2 border-b border-line py-2">
                <span className="min-w-0 flex-1 truncate text-[15px]">{m}</span>
                {used && <span className="text-xs text-mut">đã có chi tiêu</span>}
                <button
                  type="button"
                  onClick={() => remove(m)}
                  disabled={used}
                  aria-label={`Xoá ${m}`}
                  className="grid size-10 place-items-center rounded-full text-mut disabled:opacity-30"
                >
                  <Icon name="trash" size={18} />
                </button>
              </li>
            );
          })}
        </ul>

        <div className="mt-3 flex gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) add();
            }}
            placeholder="Tên thành viên mới"
            aria-label="Tên thành viên mới"
            className="h-11 min-w-0 flex-1 border-b-[1.5px] border-ink bg-transparent text-base outline-none placeholder:text-faint"
          />
          <button type="button" onClick={add} className="h-11 rounded-full border border-line px-4 text-sm font-semibold">
            Thêm
          </button>
        </div>

        {error && <p className="mt-3 text-sm text-acc">{error}</p>}
      </div>
      <div className="shrink-0 border-t border-line px-[18px] pb-[18px] pt-3">
        <button type="button" onClick={submit} className="h-[52px] w-full rounded-xl bg-ink font-semibold text-paper">
          Lưu
        </button>
      </div>
    </Sheet>
  );
}
