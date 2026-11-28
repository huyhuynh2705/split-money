import { useMemo } from "react";
import Sheet, { SheetHeader } from "../../components/Sheet";
import type { Expense } from "../../types";
import { formatWeekRange, getISOWeek, parseDate } from "../expenses/week";
import BalancesSummary from "./BalancesSummary";
import SettlementsList from "./SettlementsList";
import { computeBalances, computeSettlements, formatVND } from "./settlement";

type Props = {
  weekStart: string;
  expenses: Expense[];
  members: string[];
  currentUser: string | null;
  done: boolean;
  onToggleDone: () => void;
  onClose: () => void;
};

export default function WeekSheet({ weekStart, expenses, members, currentUser, done, onToggleDone, onClose }: Props) {
  const total = useMemo(() => expenses.reduce((s, e) => s + e.amount, 0), [expenses]);
  const balances = useMemo(() => computeBalances(expenses, members), [expenses, members]);
  const settlements = useMemo(() => computeSettlements(balances), [balances]);
  const weekNo = getISOWeek(parseDate(weekStart)).week;

  return (
    <Sheet label={`Tuần ${weekNo}`} onClose={onClose}>
      <SheetHeader
        eyebrow={`Tuần ${weekNo}${done ? " · đã chốt" : ""}`}
        title={formatWeekRange(weekStart)}
        onClose={onClose}
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-[18px] pb-3">
        <div className="flex items-baseline justify-between pt-1">
          <span>Tổng tuần</span>
          <b className="num font-serif text-[30px] font-semibold">{formatVND(total)}</b>
        </div>
        <div className="border-b border-line pb-2.5 text-[13px] text-mut">{expenses.length} khoản chi</div>
        <h3 className="mb-1 mt-4 text-[13px] font-medium text-mut">Ai trả ai trong tuần</h3>
        <SettlementsList settlements={settlements} currentUser={currentUser} />
        <h3 className="mb-1 mt-4 text-[13px] font-medium text-mut">Số dư</h3>
        <BalancesSummary balances={balances} currentUser={currentUser} />
      </div>
      <div className="shrink-0 border-t border-line px-[18px] pb-[18px] pt-3">
        <button
          type="button"
          onClick={onToggleDone}
          className={`h-[52px] w-full rounded-xl text-base font-semibold ${
            done ? "border border-line text-ink" : "bg-ink text-paper"
          }`}
        >
          {done ? "Mở lại tuần" : "Đã chuyển xong · chốt tuần"}
        </button>
      </div>
    </Sheet>
  );
}
