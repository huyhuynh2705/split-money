import type { Balance } from "../../types";
import { formatVND } from "./settlement";

type Props = {
  balances: Balance[];
  currentUser?: string | null;
};

export default function BalancesSummary({ balances, currentUser }: Props) {
  return (
    <ul>
      {balances.map((b) => {
        const positive = b.amount > 0.01;
        const negative = b.amount < -0.01;
        return (
          <li
            key={b.person}
            className="grid grid-cols-[1fr_auto_auto] items-baseline gap-3 border-b border-line py-2.5 text-[15px]"
          >
            <span className="truncate">
              {b.person}
              {b.person === currentUser && <span className="text-[13px] text-mut"> (bạn)</span>}
            </span>
            <span className="text-[12.5px] text-mut">{positive ? "được nhận" : negative ? "phải trả" : "hoà"}</span>
            <b
              className={`num min-w-[76px] text-right font-semibold ${positive ? "text-pos" : negative ? "text-acc" : ""}`}
            >
              {positive ? "+" : ""}
              {formatVND(b.amount)}
            </b>
          </li>
        );
      })}
    </ul>
  );
}
