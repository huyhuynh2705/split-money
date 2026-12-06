import { useEffect, useRef, useState } from "react";
import Icon, { type IconName } from "./Icon";

export type MenuItem = { icon: IconName; label: string; onClick: () => void; danger?: boolean; hidden?: boolean };

export default function Menu({ items }: { items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Mở menu"
        aria-expanded={open}
        className="grid size-10 place-items-center rounded-full"
      >
        <Icon name="menu" />
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-30 w-60 overflow-hidden rounded-xl border border-line bg-sheet py-1 shadow-[0_12px_32px_rgba(29,27,23,0.16)]">
          {items
            .filter((it) => !it.hidden)
            .map((it) => (
              <button
                key={it.label}
                type="button"
                onClick={() => {
                  setOpen(false);
                  it.onClick();
                }}
                className={`flex h-11 w-full items-center gap-3 px-4 text-left text-[15px] hover:bg-chip ${
                  it.danger ? "mt-1 border-t border-line text-acc" : ""
                }`}
              >
                <Icon name={it.icon} size={18} className={it.danger ? "" : "text-mut"} />
                {it.label}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
