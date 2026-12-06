import { useState } from "react";
import Icon from "../../components/Icon";
import { newId } from "../../lib/storage";
import type { Account, Checkpoint } from "../../types";
import { formatVND } from "../balances/settlement";
import { balanceDigits } from "./ledger";

type Props = {
  today: string;
  onDone: (accounts: Account[], checkpoint: Checkpoint) => void;
  onLogout: () => void;
};

type Row = { key: string; name: string; amount: string };

export default function Onboarding({ today, onDone, onLogout }: Props) {
  const [rows, setRows] = useState<Row[]>([{ key: newId(), name: "Tiền mặt", amount: "" }]);
  const [error, setError] = useState("");

  const update = (key: string, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const total = rows.reduce((s, r) => s + Number(r.amount || 0), 0);

  const start = () => {
    const names = rows.map((r) => r.name.trim());
    if (names.some((n) => !n)) {
      setError("Đặt tên cho từng khoản.");
      return;
    }
    if (new Set(names).size !== names.length) {
      setError("Tên các khoản không được trùng nhau.");
      return;
    }
    const accounts = rows.map((r, i) => ({ id: r.key, name: names[i] }));
    // Start of today, so entries logged later today still count against this first checkpoint.
    onDone(accounts, {
      id: newId(),
      date: today,
      at: "start",
      balances: Object.fromEntries(rows.map((r) => [r.key, Number(r.amount || 0)])),
    });
  };

  const lineInput =
    "h-11 w-full border-b-[1.5px] border-ink bg-transparent text-base outline-none placeholder:text-faint";

  return (
    <div className="min-h-full bg-paper text-ink">
      <div className="mx-auto max-w-[480px] px-[18px] pb-12 pt-14">
        <h1 className="font-serif text-[34px] font-semibold leading-tight tracking-tight">Bạn đang có bao nhiêu tiền?</h1>
        <p className="mt-3 text-[15px] text-mut">
          Nhập số tiền thực tế ở từng nơi lúc này. Đây là mốc đầu tiên để đối chiếu với các khoản thu chi bạn ghi
          sau đó.
        </p>

        <ul className="mt-7 border-t-[1.5px] border-ink">
          {rows.map((r) => (
            <li key={r.key} className="flex items-end gap-2 border-b border-line py-2.5">
              <input
                value={r.name}
                onChange={(e) => update(r.key, { name: e.target.value })}
                placeholder="vd: Ngân hàng A"
                aria-label="Tên khoản"
                className={`${lineInput} min-w-0 flex-[3]`}
              />
              <div className="flex min-w-0 flex-[2] items-end">
                <input
                  value={r.amount}
                  onChange={(e) => update(r.key, { amount: balanceDigits(e.target.value) })}
                  inputMode="numeric"
                  placeholder="0"
                  aria-label={`Số tiền ${r.name}`}
                  className={`${lineInput} num text-right`}
                />
                <span className="pb-2.5 pl-1 text-sm text-mut">k</span>
              </div>
              {rows.length > 1 && (
                <button
                  type="button"
                  onClick={() => setRows((prev) => prev.filter((x) => x.key !== r.key))}
                  aria-label={`Bỏ ${r.name || "khoản"}`}
                  className="grid size-10 shrink-0 place-items-center rounded-full text-mut"
                >
                  <Icon name="x" size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => setRows((prev) => [...prev, { key: newId(), name: "", amount: "" }])}
          className="mt-3 flex h-10 items-center gap-2 text-sm font-medium"
        >
          <Icon name="plus" size={16} /> Thêm khoản (ngân hàng, ví…)
        </button>

        <div className="mt-6 flex items-baseline justify-between text-[15px]">
          <span className="text-mut">Tổng</span>
          <span className="num font-serif text-[22px] font-semibold">{formatVND(total)}</span>
        </div>

        {error && (
          <p role="alert" className="mt-3 text-sm text-acc">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={start}
          className="mt-5 h-[54px] w-full rounded-[14px] bg-ink text-base font-semibold text-paper"
        >
          Bắt đầu
        </button>
        <button type="button" onClick={onLogout} className="mt-3 h-10 w-full text-sm text-mut">
          Đăng xuất
        </button>
      </div>
    </div>
  );
}
