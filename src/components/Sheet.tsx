import { useEffect, useState, type ReactNode } from "react";
import Icon from "./Icon";

type Props = {
  label: string;
  onClose?: () => void;
  children: ReactNode;
};

// iOS Safari does not lift position:fixed content above the on-screen keyboard,
// so the sheet follows the visual viewport instead of the layout viewport.
function useVisualViewport() {
  const [vp, setVp] = useState(() => ({
    keyboardInset: 0,
    height: typeof window === "undefined" ? 800 : window.innerHeight,
  }));

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      setVp({
        keyboardInset: Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)),
        height: vv.height,
      });
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);

  return vp;
}

export default function Sheet({ label, onClose, children }: Props) {
  const { keyboardInset, height } = useVisualViewport();

  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-40">
      <div className="absolute inset-0 bg-ink/40 animate-fade-in" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="absolute inset-x-0 mx-auto flex w-full max-w-[480px] flex-col rounded-t-[20px] bg-sheet shadow-[0_-10px_30px_rgba(0,0,0,0.18)] animate-sheet-up"
        style={{
          bottom: keyboardInset,
          maxHeight: Math.round(height * 0.92),
          paddingBottom: keyboardInset > 0 ? 0 : "env(safe-area-inset-bottom)",
        }}
      >
        <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-line" />
        {children}
      </div>
    </div>
  );
}

export function SheetHeader({
  eyebrow,
  title,
  onClose,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  onClose?: () => void;
}) {
  return (
    <div className="flex shrink-0 items-start justify-between gap-3 px-[18px] pb-2 pt-2.5">
      <div className="min-w-0">
        {eyebrow && <div className="text-[12.5px] text-mut">{eyebrow}</div>}
        <h2 className="mt-0.5 font-serif text-[22px] font-semibold leading-tight">{title}</h2>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-chip"
        >
          <Icon name="x" size={18} />
        </button>
      )}
    </div>
  );
}
