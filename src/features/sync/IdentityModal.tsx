import { useState } from "react";
import ChoiceChip from "../../components/ChoiceChip";
import Sheet, { SheetHeader } from "../../components/Sheet";

type Props = {
  members: string[];
  groupCode: string;
  onPick: (member: string) => void;
};

export default function IdentityModal({ members, groupCode, onPick }: Props) {
  const [selected, setSelected] = useState<string>("");

  return (
    <Sheet label="Bạn là ai?">
      <SheetHeader eyebrow={`nhóm ${groupCode}`} title="Bạn là ai?" />
      <div className="min-h-0 flex-1 overflow-y-auto px-[18px] pb-3">
        <p className="text-sm text-mut">Chọn tên của bạn. Lựa chọn được lưu trên máy này để lần sau không phải hỏi lại.</p>
        {members.length === 0 ? (
          <p className="mt-4 text-sm text-mut">Nhóm chưa có thành viên nào.</p>
        ) : (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {members.map((m) => (
              <ChoiceChip key={m} selected={selected === m} onClick={() => setSelected(m)}>
                {m}
              </ChoiceChip>
            ))}
          </div>
        )}
      </div>
      <div className="shrink-0 border-t border-line px-[18px] pb-[18px] pt-3">
        <button
          type="button"
          onClick={() => selected && onPick(selected)}
          disabled={!selected}
          className="h-[52px] w-full rounded-xl bg-ink font-semibold text-paper disabled:opacity-40"
        >
          Xác nhận
        </button>
      </div>
    </Sheet>
  );
}
