import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  clearPersonalKey,
  getSavedPersonalKey,
  PERSONAL_STORE,
  savePersonalKey,
} from "./features/personal/ledger";
import { GROUP_STORE, normaliseGroupCode } from "./features/sync/api";
import { getIdentity, setIdentity as saveIdentity } from "./features/sync/identity";
import IdentityModal from "./features/sync/IdentityModal";
import { useGroupSync, type JoinResult } from "./features/sync/useGroupSync";
import Dashboard from "./screens/Dashboard";
import PersonalDashboard from "./screens/PersonalDashboard";
import WelcomeScreen, { type WelcomeTab } from "./screens/WelcomeScreen";
import type { AppData, PersonalData } from "./types";

function readGroupFromURL(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("group");
    if (!raw) return null;
    return normaliseGroupCode(raw);
  } catch {
    return null;
  }
}

function writeGroupToURL(code: string | null) {
  try {
    const url = new URL(window.location.href);
    if (code) {
      if (url.searchParams.get("group") === code) return;
      url.searchParams.set("group", code);
    } else {
      if (!url.searchParams.has("group")) return;
      url.searchParams.delete("group");
    }
    window.history.replaceState({}, "", url.toString());
  } catch {
    // ignore
  }
}

function joinErrorText(result: Exclude<JoinResult<unknown>, { ok: true }>, notFound: string): string {
  if (result.reason === "not_found") return notFound;
  if (result.reason === "network") return "Không kết nối được server. Kiểm tra mạng và thử lại.";
  if (result.reason === "invalid") return "Mã trên URL không hợp lệ.";
  return result.message ? `Lỗi server: ${result.message}` : "Server lỗi, thử lại sau.";
}

export default function App() {
  const [data, setData] = useState<AppData | null>(null);
  const [personalData, setPersonalData] = useState<PersonalData | null>(null);
  const initialInviteRef = useRef<string | null>(readGroupFromURL());
  // An invite link wins over a remembered personal login.
  const initialPersonalRef = useRef<string | null>(initialInviteRef.current ? null : getSavedPersonalKey());

  const [bootstrapping, setBootstrapping] = useState<boolean>(
    Boolean(initialInviteRef.current || initialPersonalRef.current),
  );
  const [welcomeError, setWelcomeError] = useState<{ tab: WelcomeTab; message: string } | null>(null);
  const [identity, setIdentity] = useState<string | null>(null);

  const applyRemoteData = useCallback((d: AppData) => {
    setData(d);
  }, []);
  const applyRemotePersonal = useCallback((d: PersonalData) => {
    setPersonalData(d);
  }, []);

  const sync = useGroupSync({ store: GROUP_STORE, data, applyRemoteData });
  const personal = useGroupSync({ store: PERSONAL_STORE, data: personalData, applyRemoteData: applyRemotePersonal });

  // Load saved identity whenever the active group changes; revalidate against members.
  useEffect(() => {
    if (!sync.groupCode || !data) {
      setIdentity(null);
      return;
    }
    const saved = getIdentity(sync.groupCode);
    if (saved && data.members.includes(saved)) {
      setIdentity(saved);
    } else {
      setIdentity(null);
    }
  }, [sync.groupCode, data]);

  const pickIdentity = useCallback(
    (member: string) => {
      if (!sync.groupCode) return;
      saveIdentity(sync.groupCode, member);
      setIdentity(member);
    },
    [sync.groupCode],
  );

  // Bootstrap from URL group code, else from the remembered personal ledger.
  useEffect(() => {
    const invite = initialInviteRef.current;
    const savedKey = initialPersonalRef.current;
    if (!invite && !savedKey) {
      setBootstrapping(false);
      return;
    }

    let cancelled = false;
    (async () => {
      if (invite) {
        const result = await sync.joinGroup(invite);
        if (cancelled) return;
        if (!result.ok) {
          // Failed: strip URL, show notice on Welcome.
          writeGroupToURL(null);
          setWelcomeError({ tab: "group", message: joinErrorText(result, `Nhóm "${invite}" không tồn tại.`) });
        }
      } else if (savedKey) {
        const result = await personal.joinGroup(savedKey);
        if (cancelled) return;
        if (!result.ok) {
          // Keep the saved login on network/server errors so a reload can retry.
          if (result.reason === "not_found" || result.reason === "invalid") clearPersonalKey();
          setWelcomeError({
            tab: "personal",
            message: joinErrorText(result, "Sổ cá nhân đã lưu không còn trên server. Đăng nhập lại."),
          });
        }
      }
      setBootstrapping(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mirror group code to URL whenever it changes.
  useEffect(() => {
    writeGroupToURL(sync.groupCode ?? null);
  }, [sync.groupCode]);

  const reset = useCallback(() => {
    sync.leaveGroup();
    setData(null);
    setWelcomeError(null);
  }, [sync]);

  const loginPersonal = useCallback(
    async (key: string) => {
      const result = await personal.joinGroup(key);
      if (result.ok) savePersonalKey(key);
      return result;
    },
    [personal],
  );

  const createPersonal = useCallback(
    async (key: string) => {
      const result = await personal.createGroup(key, { entries: [], accounts: [], checkpoints: [] });
      if (result.ok) savePersonalKey(key);
      return result;
    },
    [personal],
  );

  const logoutPersonal = useCallback(() => {
    personal.leaveGroup();
    clearPersonalKey();
    setPersonalData(null);
    setWelcomeError(null);
  }, [personal]);

  const headerInfo = useMemo(
    () => ({
      groupCode: sync.groupCode,
      etag: sync.etag,
      lastSyncedAt: sync.lastSyncedAt,
      status: sync.status,
      online: sync.online,
      pendingDirty: sync.pendingDirty,
    }),
    [sync.groupCode, sync.etag, sync.lastSyncedAt, sync.status, sync.online, sync.pendingDirty],
  );

  if (bootstrapping) {
    return (
      <div className="flex min-h-full items-center justify-center bg-paper p-6 text-ink">
        <div className="flex flex-col items-center gap-4" role="status">
          <div className="size-8 animate-spin rounded-full border-[3px] border-line border-t-ink" />
          <div className="text-sm text-mut">Đang tải dữ liệu…</div>
        </div>
      </div>
    );
  }

  if (sync.groupCode && data) {
    const needsIdentity = !identity && data.members.length > 0;
    return (
      <>
        <Dashboard
          data={data}
          setData={setData}
          onReset={reset}
          sync={headerInfo}
          currentUser={identity}
          onSyncNow={sync.pullNow}
          onPushNow={sync.pushNow}
          conflict={sync.conflict}
          onResolveConflictPull={sync.resolveConflictPull}
          onResolveConflictOverwrite={sync.resolveConflictOverwrite}
        />
        {needsIdentity && (
          <IdentityModal members={data.members} groupCode={sync.groupCode} onPick={pickIdentity} />
        )}
      </>
    );
  }

  if (personal.groupCode && personalData) {
    return (
      <PersonalDashboard
        data={personalData}
        setData={setPersonalData}
        onLogout={logoutPersonal}
        sync={{
          groupCode: personal.groupCode,
          etag: personal.etag,
          lastSyncedAt: personal.lastSyncedAt,
          status: personal.status,
          online: personal.online,
          pendingDirty: personal.pendingDirty,
        }}
        onSyncNow={personal.pullNow}
        onPushNow={personal.pushNow}
        hasConflict={personal.conflict !== null}
        onResolveConflictPull={personal.resolveConflictPull}
        onResolveConflictOverwrite={personal.resolveConflictOverwrite}
      />
    );
  }

  return (
    <WelcomeScreen
      initialError={welcomeError}
      onCreateGroup={sync.createGroup}
      onJoinGroup={sync.joinGroup}
      onCreatePersonal={createPersonal}
      onLoginPersonal={loginPersonal}
    />
  );
}
