import { useState } from "react";
import Sheet, { SheetHeader } from "../../components/Sheet";
import { newId } from "../../lib/storage";
import type { Checkpoint, PersonalData } from "../../types";
import { formatVND } from "../balances/settlement";
import { checkpointPos, expectedAt } from "./balances";
import { balanceDigits } from "./ledger";

type Props = {
  data: PersonalData;
  editing: Checkpoint | null;
  today: string;
  onSave: (cp: Checkpoint) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
};

const AT_OPTIONS: [Checkpoint["at"], string][] = [
  ["start", "Đầu ngày"],
  ["end", "Cuối ngày"],
];

export function diffLabel(missing: number): { text: string; tone: string } {
  if (Math.abs(missing) < 0.005) return { text: "Khớp", tone: "text-mut" };
  return missing > 0
    ? { text: `Thiếu ${formatVND(missing)}`, tone: "text-acc" }
    : { text: `Dư ${formatVND(-missing)}`, tone: "text-pos" };
}

export default function CheckpointSheet({ data, editing, today, onSave, onDelete, onClose }: Props) {
  const [date, setDate] = useState(editing?.date ?? today);
  const [at, setAt] = useState<Checkpoint["at"]>(editing?.at ?? "end");
  const pos = checkpointPos({ date, at });

  const accounts = data.accounts.filter((a) => !a.hidden || (editing && a.id in editing.balances));
  // Only fields the user typed in (or the edited checkpoint's values) live here; the rest show the
  // expected balance at the chosen date + time of day, so changing the date re-prefills them.
  const [typed, setTyped] = useState<Record<string, string>>(() =>
    editing ? Object.fromEntries(Object.entries(editing.balances).map(([id, v]) => [id, String(v)])) : {},
  );
  const [error, setError] = useState("");

  const rows = accounts.map((a) => {
    const expected = expectedAt(data, a.id, pos, editing?.id);
    const prefill = !editing && expected !== null && expected >= 0 ? String(Math.round(expected)) : "";
    const raw = a.id in typed ? typed[a.id] : prefill;
    const missing = raw !== "" && expected !== null ? expected - Number(raw) : null;
    return { account: a, raw, expected, missing };
  });
  const compared = rows.filter((r) => r.missing !== null);
  const totalMissing = compared.length ? compared.reduce((s, r) => s + (r.missing ?? 0), 0) : null;
  const total = rows.reduce((s, r) => s + Number(r.raw || 0), 0);

  const save = () => {
    const balances = Object.fromEntries(rows.filter((r) => r.raw !== "").map((r) => [r.account.id, Number(r.raw)]));
    if (Object.keys(balances).length === 0) {
      setError("Nhập số tiền cho ít nhất 1 khoản.");
      return;
    }
    onSave({ id: editing?.id ?? newId(), date, at, balances });
  };

  const summary = totalMissing === null ? null : diffLabel(totalMissing);

  return (
    <Sheet label="Số dư thực tế" onClose={onClose}>
      <SheetHeader
        eyebrow={editing ? "Sửa mốc" : "Mốc mới"}
        title="Số dư thực tế"
        onClose={onClose}
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-[18px] pb-3">
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            aria-label="Ngày"
            className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-transparent px-2 text-base"
          />
          <div className="flex rounded-full bg-chip p-[3px]" role="radiogroup" aria-label="Thời điểm trong ngày">
            {AT_OPTIONS.map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={at === v}
                onClick={() => setAt(v)}
                className={`h-8 whitespace-nowrap rounded-full px-3 text-sm ${
                  at === v ? "bg-sheet font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.1)]" : "text-mut"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-1.5 text-xs text-mut">
          {at === "start" ? "Trước mọi khoản thu chi của ngày này." : "Sau mọi khoản thu chi của ngày này."}
        </p>

        <ul className="mt-3 border-t border-line">
          {rows.map(({ account, raw, expected, missing }) => {
            const label = missing === null ? null : diffLabel(missing);
            return (
              <li key={account.id} className="border-b border-line py-2.5">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-[15px]">{account.name}</span>
                  <input
                    value={raw}
                    onChange={(e) => setTyped((prev) => ({ ...prev, [account.id]: balanceDigits(e.target.value) }))}
                    inputMode="numeric"
                    placeholder="—"
                    aria-label={`Số tiền ${account.name}`}
                    className="num h-10 w-32 border-b-[1.5px] border-ink bg-transparent text-right text-base outline-none placeholder:text-faint"
                  />
                  <span className="text-sm text-mut">k</span>
                </div>
                <div className="mt-0.5 text-[12.5px] text-mut">
                  {expected === null ? (
                    "Chưa có mốc trước để đối chiếu"
                  ) : (
                    <>
                      Dự kiến <span className="num">{formatVND(expected)}</span>
                      {label && <span className={label.tone}> · {label.text}</span>}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        <div className="mt-3 flex items-baseline justify-between">
          <span className="text-sm text-mut">
            Tổng{summary && <span className={summary.tone}> · {summary.text}</span>}
          </span>
          <span className="num font-serif text-xl font-semibold">{formatVND(total)}</span>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-sm text-acc">
            {error}
          </p>
        )}
      </div>
      <div className="flex shrink-0 gap-2 border-t border-line px-[18px] pb-[18px] pt-3">
        {editing && (
          <button
            type="button"
            onClick={() => {
              if (confirm("Xoá mốc này? Các giai đoạn quanh mốc sẽ được tính lại.")) onDelete(editing.id);
            }}
            className="h-[52px] rounded-xl border border-line px-4 font-semibold text-acc"
          >
            Xoá
          </button>
        )}
        <button type="button" onClick={save} className="h-[52px] flex-1 rounded-xl bg-ink font-semibold text-paper">
          Lưu mốc
        </button>
      </div>
    </Sheet>
  );
}
