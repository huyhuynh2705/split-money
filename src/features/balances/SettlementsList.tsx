import Icon from "../../components/Icon";
import type { Settlement } from "../../types";
import { formatVND } from "./settlement";

type Props = {
  settlements: Settlement[];
  currentUser?: string | null;
  emptyMessage?: string;
};

export default function SettlementsList({
  settlements,
  currentUser,
  emptyMessage = "Không ai nợ ai.",
}: Props) {
  if (settlements.length === 0) {
    return <p className="py-2 text-sm text-mut">{emptyMessage}</p>;
  }

  return (
    <ul>
      {settlements.map((s, i) => {
        const mine = s.from === currentUser || s.to === currentUser;
        return (
          <li key={i} className="flex items-baseline gap-1.5 border-b border-line py-[11px] text-[15px]">
            <span className={mine && s.from === currentUser ? "font-semibold" : ""}>{s.from}</span>
            <Icon name="arrow-right" size={14} className="translate-y-0.5 text-mut" />
            <span className={mine && s.to === currentUser ? "font-semibold" : ""}>{s.to}</span>
            <span aria-hidden className="flex-1 -translate-y-1 border-b-[1.5px] border-dotted border-faint" />
            <b className="num font-semibold">{formatVND(s.amount)}</b>
          </li>
        );
      })}
    </ul>
  );
}
