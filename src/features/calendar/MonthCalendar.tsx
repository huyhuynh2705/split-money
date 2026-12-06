import { useMemo } from "react";
import Icon from "../../components/Icon";
import { formatShort, formatVND } from "../balances/settlement";
import { formatDayTitle, getISOWeek, getMonthGrid, getWeekKey, parseDate } from "../expenses/week";

type Props = {
  year: number;
  month: number;
  today: string;
  selectedDate: string | null;
  expenses: Amount[];
  // Personal ledger: income shown as a second, green line under spending.
  incomes?: Amount[];
  // Days with a recorded actual balance (personal ledger).
  markedDays?: Set<string>;
  doneWeeks: Set<string>;
  onPickDay: (iso: string) => void;
  onPickWeek?: (weekStart: string) => void;
};

type Amount = { date: string; amount: number };

function sumBy(items: Amount[]): { dayTotals: Map<string, number>; weekTotals: Map<string, number> } {
  const dayTotals = new Map<string, number>();
  const weekTotals = new Map<string, number>();
  for (const e of items) {
    dayTotals.set(e.date, (dayTotals.get(e.date) ?? 0) + e.amount);
    const wk = getWeekKey(e.date);
    weekTotals.set(wk, (weekTotals.get(wk) ?? 0) + e.amount);
  }
  return { dayTotals, weekTotals };
}

const DOW = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const GRID = "grid grid-cols-[repeat(7,minmax(0,1fr))_42px]";

export default function MonthCalendar({
  year,
  month,
  today,
  selectedDate,
  expenses,
  incomes,
  markedDays,
  doneWeeks,
  onPickDay,
  onPickWeek,
}: Props) {
  const rows = useMemo(() => getMonthGrid(year, month), [year, month]);

  const { dayTotals, weekTotals } = useMemo(() => sumBy(expenses), [expenses]);
  const income = useMemo(() => (incomes ? sumBy(incomes) : null), [incomes]);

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
        const weekIncome = income?.weekTotals.get(weekKey) ?? 0;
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
              const dayIncome = income?.dayTotals.get(iso) ?? 0;
              const outside = d.getMonth() !== month;
              const selected = iso === selectedDate;
              const isToday = iso === today;
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => onPickDay(iso)}
                  aria-label={`${formatDayTitle(iso)}${markedDays?.has(iso) ? ", có mốc số dư" : ""}${total ? `, ${income ? "chi " : ""}${formatVND(total)}` : ""}${
                    dayIncome ? `, thu ${formatVND(dayIncome)}` : ""
                  }`}
                  aria-pressed={selected}
                  className={`flex min-w-0 flex-col items-center justify-between pb-[7px] pt-1.5 ${
                    income ? "h-[72px]" : "h-[60px]"
                  }`}
                >
                  <span
                    className={`relative grid size-[30px] place-items-center rounded-full font-serif text-base ${
                      selected ? "bg-ink text-paper" : outside ? "text-faint" : ""
                    } ${isToday && !selected ? "shadow-[inset_0_0_0_1.5px_var(--color-ink)]" : ""}`}
                  >
                    {d.getDate()}
                    {markedDays?.has(iso) && (
                      <span aria-hidden className="absolute -right-0.5 -top-0.5 size-[7px] rounded-full bg-warn ring-2 ring-paper" />
                    )}
                  </span>
                  <span
                    className={`num min-h-[13px] whitespace-nowrap text-[10.5px] font-semibold tracking-tight ${
                      done ? "text-mut" : "text-acc"
                    }`}
                  >
                    {total ? formatShort(total) : ""}
                  </span>
                  {income && (
                    <span className="num -mt-0.5 min-h-[13px] whitespace-nowrap text-[10.5px] font-semibold tracking-tight text-pos">
                      {dayIncome ? formatShort(dayIncome) : ""}
                    </span>
                  )}
                </button>
              );
            })}
            {onPickWeek ? (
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
            ) : (
              <div
                aria-label={`Tuần ${weekNo}, chi ${formatVND(weekTotal)}, thu ${formatVND(weekIncome)}`}
                className="flex flex-col items-center justify-center gap-0.5 border-l border-line text-[10.5px] font-semibold tracking-tight"
              >
                <span className={`num whitespace-nowrap ${weekTotal ? "text-acc" : ""}`}>
                  {weekTotal ? formatShort(weekTotal) : "–"}
                </span>
                {weekIncome > 0 && <span className="num whitespace-nowrap text-pos">{formatShort(weekIncome)}</span>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
