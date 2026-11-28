import type { ReactNode } from "react";

type Props = {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
};

export default function ChoiceChip({ selected, onClick, children }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`h-10 whitespace-nowrap rounded-full border px-3 text-sm transition-colors ${
        selected ? "border-ink bg-ink text-paper" : "border-line"
      }`}
    >
      {children}
    </button>
  );
}
