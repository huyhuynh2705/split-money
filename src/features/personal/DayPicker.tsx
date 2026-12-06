import { useState } from "react";
import Icon from "../../components/Icon";
import { getMonthGrid, parseDate } from "../expenses/week";

type Props = {
  anchor: string;
  selected: string[];
  onChange: (days: string[]) => void;
};

const DOW = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

export default function DayPicker({ anchor, selected, onChange }: Props) {
  const [month, setMonth] = useState(() => {
    const d = parseDate(anchor);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const rows = getMonthGrid(month.y, month.m);

  const shift = (delta: number) =>
    setMonth(({ y, m }) => {
      const d = new Date(y, m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });

  const toggle = (iso: string) =>
    onChange(selected.includes(iso) ? selected.filter((d) => d !== iso) : [...selected, iso].sort());

  return (
    <div className="pb-2">
      <div className="flex items-center justify-between">
        <span className="mx-0.5 text-xs text-mut">
          Chọn các ngày áp dụng · đã chọn <b className="num text-ink">{selected.length}</b>
        </span>
        <div className="flex">
          <button type="button" onClick={() => shift(-1)} aria-label="Tháng trước" className="grid size-9 place-items-center">
            <Icon name="chevron-left" size={18} />
          </button>
          <span className="grid place-items-center px-1 text-sm font-medium">
            Th{month.m + 1}/{month.y}
          </span>
          <button type="button" onClick={() => shift(1)} aria-label="Tháng sau" className="grid size-9 place-items-center">
            <Icon name="chevron-right" size={18} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] text-mut">
        {DOW.map((d) => (
          <span key={d} className="py-1">
            {d}
          </span>
        ))}
      </div>
      {rows.map((row) => (
        <div key={row[0]} className="grid grid-cols-7">
          {row.map((iso) => {
            const d = parseDate(iso);
            const on = selected.includes(iso);
            return (
              <button
                key={iso}
                type="button"
                onClick={() => toggle(iso)}
                aria-pressed={on}
                aria-label={iso}
                className="grid h-9 place-items-center"
              >
                <span
                  className={`grid size-8 place-items-center rounded-full font-serif text-[15px] ${
                    on ? "bg-ink text-paper" : d.getMonth() !== month.m ? "text-faint" : ""
                  }`}
                >
                  {d.getDate()}
                </span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
