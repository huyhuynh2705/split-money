import { useMemo } from "react";
import Icon from "../../components/Icon";
import type { Expense } from "../../types";
import { formatShort, formatVND } from "../balances/settlement";
import { formatDayTitle, getISOWeek, getMonthGrid, getWeekKey, parseDate } from "../expenses/week";

type Props = {
  year: number;
  month: number;
  today: string;
  selectedDate: string | null;
  expenses: Expense[];
  doneWeeks: Set<string>;
  onPickDay: (iso: string) => void;
  onPickWeek: (weekStart: string) => void;
};

const DOW = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const GRID = "grid grid-cols-[repeat(7,minmax(0,1fr))_42px]";

export default function MonthCalendar({
  year,
  month,
  today,
  selectedDate,
  expenses,
  doneWeeks,
  onPickDay,
  onPickWeek,
}: Props) {
  const rows = useMemo(() => getMonthGrid(year, month), [year, month]);

  const { dayTotals, weekTotals } = useMemo(() => {
    const dayTotals = new Map<string, number>();
    const weekTotals = new Map<string, number>();
    for (const e of expenses) {
      dayTotals.set(e.date, (dayTotals.get(e.date) ?? 0) + e.amount);
      const wk = getWeekKey(e.date);
      weekTotals.set(wk, (weekTotals.get(wk) ?? 0) + e.amount);
    }
    return { dayTotals, weekTotals };
  }, [expenses]);

  const currentWeekKey = getWeekKey(today);

  return (
    <div className="mx-3 border-t-[1.5px] border-ink">
      <div className={`${GRID} py-2 text-center text-[11.5px] text-mut`}>
        {DOW.map((d) => (
          <span key={d}>{d}</span>
        ))}
        <span>tuần</span>
      </div>
      {rows.map((row) => {
        const weekKey = getWeekKey(row[0]);
        const done = doneWeeks.has(weekKey);
        const isCurrent = weekKey === currentWeekKey;
        const weekTotal = weekTotals.get(weekKey) ?? 0;
        const weekNo = getISOWeek(parseDate(row[0])).week;
        return (
          <div
            key={row[0]}
            className={`${GRID} relative border-b border-line ${isCurrent ? "bg-chip" : ""} ${done ? "bg-hatch" : ""}`}
          >
            {isCurrent && <span aria-hidden className="absolute -left-[9px] bottom-2 top-2 w-[3px] rounded-sm bg-acc" />}
            {row.map((iso) => {
              const d = parseDate(iso);
              const total = dayTotals.get(iso) ?? 0;
              const outside = d.getMonth() !== month;
              const selected = iso === selectedDate;
              const isToday = iso === today;
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => onPickDay(iso)}
                  aria-label={`${formatDayTitle(iso)}${total ? `, ${formatVND(total)}` : ""}`}
                  aria-pressed={selected}
                  className="flex h-[60px] min-w-0 flex-col items-center justify-between pb-[7px] pt-1.5"
                >
                  <span
                    className={`grid size-[30px] place-items-center rounded-full font-serif text-base ${
                      selected ? "bg-ink text-paper" : outside ? "text-faint" : ""
                    } ${isToday && !selected ? "shadow-[inset_0_0_0_1.5px_var(--color-ink)]" : ""}`}
                  >
                    {d.getDate()}
                  </span>
                  <span
                    className={`num min-h-[13px] whitespace-nowrap text-[10.5px] font-semibold tracking-tight ${
                      done ? "text-mut" : "text-acc"
                    }`}
                  >
                    {total ? formatShort(total) : ""}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => onPickWeek(row[0])}
              aria-label={`Tuần ${weekNo}${done ? ", đã chốt" : `, ${formatVND(weekTotal)}`}`}
              className={`grid place-items-center border-l border-line text-[10.5px] font-semibold tracking-tight ${
                done ? "text-pos" : ""
              }`}
            >
              {done ? (
                <Icon name="check" size={16} strokeWidth={2.4} />
              ) : (
                <span className="num whitespace-nowrap">{weekTotal ? formatShort(weekTotal) : "–"}</span>
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
}
