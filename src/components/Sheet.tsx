import { useEffect, useRef, useState, type ReactNode } from "react";
import Icon from "./Icon";

type Props = {
  label: string;
  onClose?: () => void;
  children: ReactNode;
};

type Viewport = { top: number; height: number; keyboard: boolean };

// iOS Safari keeps position:fixed pinned to the layout viewport, which slides under the
// on-screen keyboard. Pin the overlay to the visual viewport (the part actually visible)
// so the sheet always sits right above the keyboard.
function useVisualViewport(): Viewport | null {
  const [vp, setVp] = useState<Viewport | null>(null);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      setVp({
        top: vv.offsetTop,
        height: vv.height,
        keyboard: document.documentElement.clientHeight - vv.height > 120,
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
  const vp = useVisualViewport();
  const dialogRef = useRef<HTMLDivElement>(null);

  // When the keyboard shrinks the sheet, keep the focused field visible inside its scroll area.
  useEffect(() => {
    const el = document.activeElement;
    if (el instanceof HTMLElement && dialogRef.current?.contains(el)) el.scrollIntoView({ block: "nearest" });
  }, [vp?.height]);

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
    <div
      className={`fixed inset-x-0 z-40 ${vp ? "" : "inset-y-0"}`}
      style={vp ? { top: vp.top, height: vp.height } : undefined}
    >
      <div className="absolute inset-0 bg-ink/40 animate-fade-in" onClick={onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="absolute inset-x-0 bottom-0 mx-auto flex max-h-[92%] w-full max-w-[480px] flex-col rounded-t-[20px] bg-sheet shadow-[0_-10px_30px_rgba(0,0,0,0.18)] animate-sheet-up"
        style={{
          paddingBottom: vp?.keyboard ? 0 : "env(safe-area-inset-bottom)",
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
  onPrev,
  onNext,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  onClose?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
}) {
  return (
    <div className="flex shrink-0 items-start justify-between gap-3 px-[18px] pb-2 pt-2.5">
      <div className="min-w-0 flex-1">
        {eyebrow && <div className="text-[12.5px] text-mut">{eyebrow}</div>}
        <h2 className="mt-0.5 font-serif text-[22px] font-semibold leading-tight">{title}</h2>
      </div>
      {onPrev && onNext && (
        <div className="-mr-2 flex shrink-0">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Ngày trước"
            className="grid size-10 place-items-center rounded-full"
          >
            <Icon name="chevron-left" size={20} />
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Ngày sau"
            className="grid size-10 place-items-center rounded-full"
          >
            <Icon name="chevron-right" size={20} />
          </button>
        </div>
      )}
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
