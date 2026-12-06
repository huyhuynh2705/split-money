import { useState } from "react";
import Icon from "../../components/Icon";
import Sheet, { SheetHeader } from "../../components/Sheet";
import { newId } from "../../lib/storage";
import type { PersonalData } from "../../types";
import { checkpointPos } from "./balances";
import { balanceDigits } from "./ledger";

type Props = {
  data: PersonalData;
  today: string;
  onUpdate: (next: PersonalData) => void;
  onClose: () => void;
};

export default function AccountsSheet({ data, today, onUpdate, onClose }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [newName, setNewName] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [error, setError] = useState("");

  const isUsed = (id: string) =>
    data.entries.some((e) => e.accountId === id || e.toAccountId === id) ||
    data.checkpoints.some((c) => id in c.balances);

  const nameTaken = (name: string, exceptId?: string) =>
    data.accounts.some((a) => a.id !== exceptId && a.name.trim().toLowerCase() === name.toLowerCase());

  const rename = (id: string) => {
    const name = editName.trim();
    if (!name) return setError("Tên không được trống.");
    if (nameTaken(name, id)) return setError(`Đã có khoản "${name}".`);
    setError("");
    onUpdate({ ...data, accounts: data.accounts.map((a) => (a.id === id ? { ...a, name } : a)) });
    setEditingId(null);
  };

  const setHidden = (id: string, hidden: boolean) =>
    onUpdate({
      ...data,
      accounts: data.accounts.map((a) => (a.id === id ? (hidden ? { ...a, hidden: true } : { id: a.id, name: a.name }) : a)),
    });

  const remove = (id: string, name: string) => {
    if (!confirm(`Xoá khoản "${name}"?`)) return;
    onUpdate({ ...data, accounts: data.accounts.filter((a) => a.id !== id) });
  };

  const add = () => {
    const name = newName.trim();
    if (!name) return setError("Nhập tên khoản.");
    if (nameTaken(name)) return setError(`Đã có khoản "${name}".`);
    setError("");
    const id = newId();
    // A given balance becomes this account's first checkpoint (start of today, merged if one exists).
    // Left empty, no checkpoint is made, so an account added by mistake can still be deleted.
    let checkpoints = data.checkpoints;
    if (newAmount !== "") {
      const amount = Number(newAmount);
      const pos = checkpointPos({ date: today, at: "start" });
      const existing = data.checkpoints.find((c) => checkpointPos(c) === pos);
      checkpoints = existing
        ? data.checkpoints.map((c) => (c === existing ? { ...c, balances: { ...c.balances, [id]: amount } } : c))
        : [...data.checkpoints, { id: newId(), date: today, at: "start" as const, balances: { [id]: amount } }];
    }
    onUpdate({ ...data, accounts: [...data.accounts, { id, name }], checkpoints });
    setNewName("");
    setNewAmount("");
  };

  const lineInput =
    "h-10 border-b-[1.5px] border-ink bg-transparent text-base outline-none placeholder:text-faint";

  return (
    <Sheet label="Khoản tiền" onClose={onClose}>
      <SheetHeader title="Khoản tiền" onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto px-[18px] pb-4">
        <ul className="border-t border-line">
          {data.accounts.map((a) => (
            <li key={a.id} className="flex items-center gap-1 border-b border-line py-1.5">
              {editingId === a.id ? (
                <>
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && rename(a.id)}
                    aria-label="Tên mới"
                    autoFocus
                    className={`${lineInput} min-w-0 flex-1`}
                  />
                  <button type="button" onClick={() => rename(a.id)} className="h-10 px-3 text-sm font-semibold">
                    Lưu
                  </button>
                  <button type="button" onClick={() => setEditingId(null)} className="h-10 px-2 text-sm text-mut">
                    Huỷ
                  </button>
                </>
              ) : (
                <>
                  <span className={`min-w-0 flex-1 truncate text-[15px] ${a.hidden ? "text-mut" : ""}`}>
                    {a.name}
                    {a.hidden && <span className="text-[12.5px]"> · đã ẩn</span>}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(a.id);
                      setEditName(a.name);
                    }}
                    aria-label={`Đổi tên ${a.name}`}
                    className="grid size-10 place-items-center rounded-full text-mut"
                  >
                    <Icon name="pencil" size={18} />
                  </button>
                  {isUsed(a.id) ? (
                    <button
                      type="button"
                      onClick={() => setHidden(a.id, !a.hidden)}
                      className="h-10 w-14 rounded-full text-sm text-mut"
                    >
                      {a.hidden ? "Hiện" : "Ẩn"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => remove(a.id, a.name)}
                      aria-label={`Xoá ${a.name}`}
                      className="grid size-10 place-items-center rounded-full text-mut"
                    >
                      <Icon name="trash" size={18} />
                    </button>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-mut">Khoản đã có thu chi hoặc mốc thì chỉ ẩn được, lịch sử vẫn giữ.</p>

        <h3 className="mt-5 font-serif text-lg font-semibold">Thêm khoản</h3>
        <div className="mt-1 flex items-end gap-2">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="vd: Ví B"
            aria-label="Tên khoản mới"
            className={`${lineInput} min-w-0 flex-[3]`}
          />
          <div className="flex min-w-0 flex-[2] items-end">
            <input
              value={newAmount}
              onChange={(e) => setNewAmount(balanceDigits(e.target.value))}
              inputMode="numeric"
              placeholder="Đang có (tuỳ chọn)"
              aria-label="Số tiền đang có"
              className={`${lineInput} num w-full text-right`}
            />
            <span className="pb-2 pl-1 text-sm text-mut">k</span>
          </div>
          <button
            type="button"
            onClick={add}
            className="h-10 shrink-0 rounded-full bg-ink px-4 text-sm font-semibold text-paper"
          >
            Thêm
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm text-acc">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}
