import type { Balance, Settlement } from "../../types";
import { formatVND } from "./settlement";

type Props = {
  balances: Balance[];
  settlements: Settlement[];
  currentUser: string | null;
  pendingTotal: number;
};

export default function HeroBalance({ balances, settlements, currentUser, pendingTotal }: Props) {
  const mine = currentUser ? balances.find((b) => b.person === currentUser) : undefined;

  if (!mine) {
    return (
      <section className="px-[18px] pb-1 pt-4">
        <div className="text-[14.5px] text-mut">Tổng chi chưa chốt</div>
        <div className="num mt-1 font-serif text-[56px] font-semibold leading-none tracking-tight">
          {formatVND(pendingTotal)}
        </div>
      </section>
    );
  }

  const amount = mine.amount;
  const receiving = amount > 0.01;
  const paying = amount < -0.01;
  const related = settlements.filter((s) => s.from === currentUser || s.to === currentUser);

  return (
    <section className="px-[18px] pb-1 pt-4">
      <div className="text-[14.5px] text-mut">
        {receiving ? "Bạn đang được nhận" : paying ? "Bạn cần trả" : "Bạn đang hoà"}
      </div>
      <div
        className={`num mt-1 font-serif text-[56px] font-semibold leading-none tracking-tight ${
          receiving ? "text-pos" : paying ? "text-acc" : ""
        }`}
      >
        {formatVND(Math.abs(amount))}
      </div>
      <p className="mt-2 text-sm leading-relaxed text-mut">
        {related.length === 0
          ? "Không ai nợ bạn, bạn không nợ ai."
          : related.map((s, i) => (
              <span key={i}>
                {i > 0 && " · "}
                {s.to === currentUser ? (
                  <>
                    <b className="font-semibold text-ink">{s.from}</b> chuyển bạn {formatVND(s.amount)}
                  </>
                ) : (
                  <>
                    bạn chuyển <b className="font-semibold text-ink">{s.to}</b> {formatVND(s.amount)}
                  </>
                )}
              </span>
            ))}
      </p>
    </section>
  );
}
