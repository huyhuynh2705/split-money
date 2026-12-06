import { useState } from "react";
import Sheet, { SheetHeader } from "../../components/Sheet";

type Props = {
  who: string;
  onPull?: () => Promise<void> | void;
  onOverwrite?: () => Promise<void> | void;
};

export default function ConflictSheet({ who, onPull, onOverwrite }: Props) {
  const [busy, setBusy] = useState(false);

  const resolve = async (fn?: () => Promise<void> | void) => {
    setBusy(true);
    try {
      await fn?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet label="Xung đột đồng bộ">
      <SheetHeader title="Xung đột đồng bộ" />
      <div className="min-h-0 flex-1 overflow-y-auto px-[18px] pb-3 text-sm leading-relaxed">
        <p className="text-mut">{who} vừa cập nhật dữ liệu trước bạn. Bạn muốn:</p>
        <p className="mt-3">
          <b className="font-semibold">Tải bản mới</b> — dùng dữ liệu trên server, các thay đổi chưa đẩy của bạn sẽ
          mất.
        </p>
        <p className="mt-2">
          <b className="font-semibold">Ghi đè</b> — đẩy dữ liệu của bạn lên, đè bản vừa được lưu.
        </p>
      </div>
      <div className="flex shrink-0 gap-2 border-t border-line px-[18px] pb-[18px] pt-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => void resolve(onPull)}
          className="h-[52px] flex-1 rounded-xl border border-line font-semibold disabled:opacity-40"
        >
          Tải bản mới
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void resolve(onOverwrite)}
          className="h-[52px] flex-1 rounded-xl bg-acc font-semibold text-paper disabled:opacity-40"
        >
          Ghi đè
        </button>
      </div>
    </Sheet>
  );
}
