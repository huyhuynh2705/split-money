import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Icon from "../components/Icon";
import { personalKey } from "../features/personal/ledger";
import { normaliseGroupCode } from "../features/sync/api";
import type { CreateResult, JoinResult } from "../features/sync/useGroupSync";
import { dropInvalidExpenses, parseAppData } from "../lib/storage";
import type { AppData, PersonalData } from "../types";

export type WelcomeTab = "personal" | "group";

type Props = {
  initialError?: { tab: WelcomeTab; message: string } | null;
  onCreateGroup: (code: string, seed: AppData) => Promise<CreateResult>;
  onJoinGroup: (code: string) => Promise<JoinResult>;
  onCreatePersonal: (key: string) => Promise<CreateResult<PersonalData>>;
  onLoginPersonal: (key: string) => Promise<JoinResult<PersonalData>>;
};

const DEFAULT_MEMBERS = ["Huy", "Khoa", "Trường"];
const TAB_KEY = "split-money:welcome-tab";

const FEATURES = [
  "Chạm một ngày trên lịch để ghi khoản thu chi, gợi ý từ những lần trước.",
  "Sổ cá nhân: chỉ cần một mật khẩu, không cần tài khoản.",
  "Sổ nhóm: tự tính ai trả ai, cả nhóm cùng xem và sửa qua một link.",
];

const TABS: [WelcomeTab, string][] = [
  ["personal", "Cá nhân"],
  ["group", "Nhóm"],
];

function readTab(): WelcomeTab {
  try {
    return localStorage.getItem(TAB_KEY) === "group" ? "group" : "personal";
  } catch {
    return "personal";
  }
}

function saveTab(tab: WelcomeTab) {
  try {
    localStorage.setItem(TAB_KEY, tab);
  } catch {
    // ignore
  }
}

// crypto.subtle only exists on https / localhost.
async function hashOrError(password: string): Promise<string | null> {
  try {
    return await personalKey(password);
  } catch {
    return null;
  }
}

function todayCompact(): string {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
}

function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function randomSuffix(): string {
  return Math.random()
    .toString(36)
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 4)
    .padEnd(4, "x");
}

function buildGroupCode(members: string[], suffix: string): string {
  const today = todayCompact();
  const memberPart = members.map(slugify).filter(Boolean).join("-");
  let base = memberPart ? `${memberPart}-${today}-${suffix}` : `group-${today}-${suffix}`;
  if (base.length > 64) {
    const reserved = `-${today}-${suffix}`.length;
    const memberMax = Math.max(3, 64 - reserved);
    base = `${memberPart.slice(0, memberMax).replace(/-+$/, "")}-${today}-${suffix}`;
  }
  base = base.replace(/-+/g, "-").replace(/^-+|-+$/g, "");
  return normaliseGroupCode(base) ?? `group-${today}-${suffix}`;
}

// Accept either a bare code or a pasted invite link (…?group=<code>).
function extractGroupCode(raw: string): string | null {
  const text = raw.trim();
  try {
    const fromUrl = new URL(text).searchParams.get("group");
    if (fromUrl) return normaliseGroupCode(fromUrl);
  } catch {
    // not a URL
  }
  return normaliseGroupCode(text);
}

export default function WelcomeScreen({
  initialError,
  onCreateGroup,
  onJoinGroup,
  onCreatePersonal,
  onLoginPersonal,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<WelcomeTab>(() => initialError?.tab ?? readTab());
  const [members, setMembers] = useState<string[]>(DEFAULT_MEMBERS);
  const [memberDraft, setMemberDraft] = useState("");
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [seedFromFile, setSeedFromFile] = useState<AppData | null>(null);
  const [createError, setCreateError] = useState("");

  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState(initialError?.tab === "group" ? initialError.message : "");

  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState(initialError?.tab === "personal" ? initialError.message : "");
  const [newPassword, setNewPassword] = useState("");
  const [newPassword2, setNewPassword2] = useState("");
  const [personalError, setPersonalError] = useState("");

  const [busy, setBusy] = useState<"create" | "join" | "login" | "create-personal" | null>(null);

  useEffect(() => {
    if (!initialError) return;
    setTab(initialError.tab);
    if (initialError.tab === "group") setJoinError(initialError.message);
    else setLoginError(initialError.message);
  }, [initialError]);

  const switchTab = (t: WelcomeTab) => {
    setTab(t);
    saveTab(t);
  };

  const handleFile = async (file: File) => {
    setCreateError("");
    try {
      const { data, dropped } = dropInvalidExpenses(parseAppData(await file.text()));
      setSeedFromFile(data);
      if (data.members.length > 0) setMembers(data.members);
      if (dropped > 0) setCreateError(`Đã bỏ qua ${dropped} khoản chi lỗi (thiếu ngày hoặc số tiền) trong file.`);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Không đọc được file.");
    }
  };

  const addMember = () => {
    const name = memberDraft.trim();
    if (!name) return;
    if (members.includes(name)) {
      setCreateError(`"${name}" đã có trong danh sách.`);
      return;
    }
    setMembers((prev) => [...prev, name]);
    setMemberDraft("");
    setCreateError("");
  };

  const tryCreate = async () => {
    if (members.length < 2) {
      setCreateError("Cần ít nhất 2 thành viên.");
      return;
    }
    setCreateError("");
    setBusy("create");
    try {
      const seed: AppData = seedFromFile ? { ...seedFromFile, members } : { members, expenses: [], doneWeeks: [] };
      for (let attempt = 0; attempt < 5; attempt++) {
        const result = await onCreateGroup(buildGroupCode(members, randomSuffix()), seed);
        if (result.ok) return;
        if (result.reason === "exists") continue;
        if (result.reason === "network") setCreateError("Không kết nối được. Kiểm tra mạng và thử lại.");
        else if (result.reason === "invalid") setCreateError("Mã nhóm tự sinh không hợp lệ, thử lại.");
        else setCreateError(result.message ? `Lỗi server: ${result.message}` : "Server lỗi, thử lại sau.");
        return;
      }
      setCreateError("Không tìm được mã nhóm khả dụng, thử lại.");
    } finally {
      setBusy(null);
    }
  };

  const tryLogin = async () => {
    if (!loginPassword.trim()) return;
    setLoginError("");
    setPersonalError("");
    setBusy("login");
    try {
      const key = await hashOrError(loginPassword);
      if (!key) {
        setLoginError("Trình duyệt không mã hoá được mật khẩu. Cần mở trang qua https.");
        return;
      }
      const result = await onLoginPersonal(key);
      if (result.ok) return;
      if (result.reason === "not_found") setLoginError("Sai mật khẩu, hoặc chưa có sổ nào với mật khẩu này.");
      else if (result.reason === "network") setLoginError("Không kết nối được. Kiểm tra mạng và thử lại.");
      else setLoginError(result.message ? `Lỗi server: ${result.message}` : "Server lỗi, thử lại sau.");
    } finally {
      setBusy(null);
    }
  };

  const tryCreatePersonal = async () => {
    if (!newPassword.trim()) {
      setPersonalError("Nhập mật khẩu.");
      return;
    }
    if (newPassword !== newPassword2) {
      setPersonalError("Hai mật khẩu không khớp.");
      return;
    }
    setPersonalError("");
    setLoginError("");
    setBusy("create-personal");
    try {
      const key = await hashOrError(newPassword);
      if (!key) {
        setPersonalError("Trình duyệt không mã hoá được mật khẩu. Cần mở trang qua https.");
        return;
      }
      const result = await onCreatePersonal(key);
      if (result.ok) return;
      if (result.reason === "exists") setPersonalError("Mật khẩu này đã được dùng. Chọn mật khẩu khác.");
      else if (result.reason === "network") setPersonalError("Không kết nối được. Kiểm tra mạng và thử lại.");
      else setPersonalError(result.message ? `Lỗi server: ${result.message}` : "Server lỗi, thử lại sau.");
    } finally {
      setBusy(null);
    }
  };

  const tryJoin = async () => {
    const code = extractGroupCode(joinCode);
    if (!code) {
      setJoinError("Mã nhóm gồm 3–64 ký tự: chữ thường, số, dấu - hoặc _.");
      return;
    }
    setJoinError("");
    setBusy("join");
    try {
      const result = await onJoinGroup(code);
      if (result.ok) return;
      if (result.reason === "not_found") setJoinError(`Không tìm thấy nhóm "${code}".`);
      else if (result.reason === "network") setJoinError("Không kết nối được. Kiểm tra mạng và thử lại.");
      else if (result.reason === "invalid") setJoinError("Mã nhóm không hợp lệ.");
      else setJoinError(result.message ? `Lỗi server: ${result.message}` : "Server lỗi, thử lại sau.");
    } finally {
      setBusy(null);
    }
  };

  const enter = (fn: () => void) => (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      fn();
    }
  };

  const lineInput =
    "h-11 w-full border-b-[1.5px] border-ink bg-transparent text-base outline-none placeholder:text-faint disabled:opacity-50";

  const pill = "h-11 shrink-0 rounded-full bg-ink px-5 text-sm font-semibold text-paper disabled:opacity-40";

  if (!creatingGroup) {
    return (
      <div className="min-h-full bg-paper text-ink">
        <div className="mx-auto max-w-[480px] px-[18px] pb-12 pt-14">
          <h1 className="font-serif text-[44px] font-semibold leading-none tracking-tight">Chia Tiền Đi</h1>
          <p className="mt-3 text-base text-mut">Sổ chi tiêu cho bạn và nhóm bạn.</p>

          <ol className="mt-8 border-t-[1.5px] border-ink">
            {FEATURES.map((f, i) => (
              <li key={f} className="flex gap-4 border-b border-line py-3.5 text-[15px] leading-snug">
                <span className="num w-5 shrink-0 font-serif text-lg font-semibold text-acc">{i + 1}</span>
                <span>{f}</span>
              </li>
            ))}
          </ol>

          <div className="mt-9 flex rounded-xl bg-chip p-[3px]" role="radiogroup" aria-label="Loại sổ">
            {TABS.map(([t, label]) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={tab === t}
                onClick={() => switchTab(t)}
                disabled={busy !== null}
                className={`h-[38px] flex-1 rounded-[9px] text-sm ${
                  tab === t ? "bg-sheet font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.1)]" : "text-mut"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "personal" ? (
            <>
              <section className="mt-7">
                <h2 className="font-serif text-[21px] font-semibold">Đăng nhập</h2>
                <label htmlFor="login-password" className="mb-1.5 mt-0.5 block text-[13px] text-mut">
                  Nhập mật khẩu sổ của bạn.
                </label>
                <div className="flex gap-2">
                  <input
                    id="login-password"
                    type="password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    onKeyDown={enter(() => void tryLogin())}
                    autoComplete="current-password"
                    spellCheck={false}
                    disabled={busy !== null}
                    className={lineInput}
                  />
                  <button
                    type="button"
                    onClick={() => void tryLogin()}
                    disabled={busy !== null || !loginPassword.trim()}
                    className={pill}
                  >
                    {busy === "login" ? "Đang vào…" : "Vào"}
                  </button>
                </div>
                {loginError && (
                  <p role="alert" className="mt-3 text-sm text-acc">
                    {loginError}
                  </p>
                )}
              </section>

              <section className="mt-9 border-t border-line pt-4">
                <h2 className="font-serif text-[21px] font-semibold">Chưa có sổ?</h2>
                <p className="mt-0.5 text-[13px] text-mut">
                  Mật khẩu là chìa khoá duy nhất của sổ. Quên mật khẩu là mất dữ liệu.
                </p>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mật khẩu"
                  aria-label="Mật khẩu mới"
                  autoComplete="new-password"
                  spellCheck={false}
                  disabled={busy !== null}
                  className={`mt-3 ${lineInput}`}
                />
                <input
                  type="password"
                  value={newPassword2}
                  onChange={(e) => setNewPassword2(e.target.value)}
                  onKeyDown={enter(() => void tryCreatePersonal())}
                  placeholder="Nhập lại mật khẩu"
                  aria-label="Nhập lại mật khẩu"
                  autoComplete="new-password"
                  spellCheck={false}
                  disabled={busy !== null}
                  className={`mt-2 ${lineInput}`}
                />
                {personalError && (
                  <p role="alert" className="mt-3 text-sm text-acc">
                    {personalError}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => void tryCreatePersonal()}
                  disabled={busy !== null || !newPassword.trim() || !newPassword2}
                  className="mt-5 h-[54px] w-full rounded-[14px] bg-ink text-base font-semibold text-paper disabled:opacity-50"
                >
                  {busy === "create-personal" ? "Đang tạo…" : "Tạo sổ cá nhân"}
                </button>
              </section>
            </>
          ) : (
            <>
              <section className="mt-7">
                <h2 className="font-serif text-[21px] font-semibold">Tạo nhóm mới</h2>
                <p className="mt-0.5 text-[13px] text-mut">Thêm thành viên rồi bắt đầu ghi.</p>
                <button
                  type="button"
                  onClick={() => setCreatingGroup(true)}
                  disabled={busy !== null}
                  className="mt-3 h-[54px] w-full rounded-[14px] bg-ink text-base font-semibold text-paper disabled:opacity-50"
                >
                  Tạo nhóm
                </button>
              </section>
              <section className="mt-9 border-t border-line pt-4">
                <h2 className="font-serif text-[21px] font-semibold">Đã có nhóm?</h2>
                <p className="mt-0.5 text-[13px] text-mut">Dán mã nhóm hoặc link mời.</p>
                <div className="mt-3 flex gap-2">
                  <input
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value)}
                    onKeyDown={enter(() => void tryJoin())}
                    placeholder="vd: huy-khoa-20261128-ab12"
                    aria-label="Mã nhóm"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    disabled={busy !== null}
                    className={lineInput}
                  />
                  <button
                    type="button"
                    onClick={() => void tryJoin()}
                    disabled={busy !== null || !joinCode.trim()}
                    className={pill}
                  >
                    {busy === "join" ? "Đang vào…" : "Vào"}
                  </button>
                </div>
                {joinError && (
                  <p role="alert" className="mt-3 text-sm text-acc">
                    {joinError}
                  </p>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-paper text-ink">
      <div className="mx-auto max-w-[480px] px-[18px] pb-12 pt-4">
        <button
          type="button"
          onClick={() => setCreatingGroup(false)}
          disabled={busy !== null}
          className="-ml-2 flex h-10 items-center gap-1 px-2 text-sm text-mut"
        >
          <Icon name="chevron-left" size={18} /> Quay lại
        </button>
        <h1 className="mt-4 font-serif text-[40px] font-semibold leading-none tracking-tight">Chia Tiền Đi</h1>

        <section className="mt-9 border-t-[1.5px] border-ink pt-4">
          <h2 className="font-serif text-[21px] font-semibold">Tạo nhóm mới</h2>

          <span className="mb-1.5 mt-4 block text-[12.5px] text-mut">Thành viên</span>
          <ul className="flex flex-wrap gap-1.5">
            {members.map((m) => (
              <li key={m} className="flex h-9 items-center gap-1 rounded-full bg-chip pl-3 pr-1 text-sm">
                {m}
                <button
                  type="button"
                  onClick={() => setMembers((prev) => prev.filter((x) => x !== m))}
                  aria-label={`Bỏ ${m}`}
                  disabled={busy !== null}
                  className="grid size-7 place-items-center rounded-full text-mut"
                >
                  <Icon name="x" size={14} />
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex gap-2">
            <input
              value={memberDraft}
              onChange={(e) => setMemberDraft(e.target.value)}
              onKeyDown={enter(addMember)}
              placeholder="Thêm thành viên"
              aria-label="Thêm thành viên"
              disabled={busy !== null}
              className={lineInput}
            />
            <button
              type="button"
              onClick={addMember}
              disabled={busy !== null}
              className="h-11 shrink-0 rounded-full border border-line px-4 text-sm font-semibold"
            >
              Thêm
            </button>
          </div>

          {createError && (
            <p role="alert" className="mt-3 text-sm text-acc">
              {createError}
            </p>
          )}

          <button
            type="button"
            onClick={() => void tryCreate()}
            disabled={busy !== null}
            className="mt-5 h-[54px] w-full rounded-[14px] bg-ink text-base font-semibold text-paper disabled:opacity-50"
          >
            {busy === "create" ? "Đang tạo…" : "Tạo nhóm"}
          </button>

          <div className="mt-3 flex min-h-10 items-center gap-2 text-sm text-mut">
            {seedFromFile ? (
              <>
                <Icon name="file" size={16} />
                <span className="flex-1">Dùng dữ liệu từ file · {seedFromFile.expenses.length} khoản chi</span>
                <button type="button" onClick={() => setSeedFromFile(null)} className="h-10 px-2 font-medium text-ink">
                  Bỏ
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={busy !== null}
                className="flex h-10 items-center gap-2"
              >
                <Icon name="file" size={16} />
                Nhập dữ liệu từ file JSON
              </button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
              e.target.value = "";
            }}
          />
        </section>
      </div>
    </div>
  );
}
