# Project context — split-money

File này tự chứa đủ context để Claude tiếp tục làm việc khi mất lịch sử chat. Đọc xong là đủ background để sửa bug, thêm feature, refactor mà không cần hỏi lại.

---

## 1. Project là gì

App web **chia tiền theo nhóm** (Vietnamese-first UX). Người dùng nhập chi tiêu chung, app tính ai nợ ai bao nhiêu, gợi ý các giao dịch tối thiểu để tất toán. Nhiều người trong cùng nhóm cùng xem/sửa một bộ data qua **mã nhóm** (passphrase nhẹ, không có auth thật).

- **Repo**: `fe-split-money`, deploy trên Netlify (FE + Netlify Functions).
- **Lưu ý quan trọng**: app **không** persist data ở localStorage nữa — nguồn truth duy nhất là blob trên server, mã nhóm trên URL query là điểm vào để load lại.

## 2. Tech stack

- **Build**: Vite 5 + TypeScript 5 + React 18.
- **Style**: Tailwind v4 (`@tailwindcss/vite`).
- **Backend**: Netlify Functions (`@netlify/blobs`) — 1 function duy nhất `data.ts`.
- **Không có**: test framework, lint config riêng, state library (chỉ `useState`/`useEffect`/`useRef`).
- **Scripts**: `npm run dev` (vite), `npm run build` (`tsc -b && vite build`), `npm run preview`.
- **Node**: dùng package `@netlify/blobs` ^10, `@types/node` ^25.

## 3. Cấu trúc thư mục

```
src/
  main.tsx                          // React entry
  App.tsx                           // root: bootstrap từ URL ?group=, route Welcome ↔ Dashboard
  types.ts                          // AppData, Expense, Balance, Settlement
  index.css                         // tailwind import, @font-face (font tự host), design tokens @theme
  assets/fonts/                     // woff2 Fraunces + Be Vietnam Pro (latin + vietnamese) + license OFL
  components/
    Icon.tsx                        // bộ icon SVG stroke duy nhất của app
    Sheet.tsx                       // bottom sheet (scrim, Escape, bám visualViewport cho bàn phím iOS) + SheetHeader
    ChoiceChip.tsx                  // chip chọn (người chi, chia cho…)
  lib/
    storage.ts                      // parseAppData (validate + migrate legacy, lọc khoản hỏng), downloadAppData, newId
  features/
    calendar/
      MonthCalendar.tsx             // lịch tháng: row = tuần ISO, tổng nhỏ mỗi ngày, cột "tuần" bên phải
    expenses/
      DaySheet.tsx                  // sheet của 1 ngày: danh sách + công tắc cách nhập + chặn tuần đã chốt
      QuickEntry.tsx                // "Nhập nhanh": chọn khoản cũ hoặc gõ "ăn trưa 180"
      FullEntryForm.tsx             // "Đủ trường": Ai chi → Số tiền → Chia cho → Ghi chú (autocomplete)
      draft.ts                      // kiểu Draft + helper (toggleShare, splitLabel…)
      suggestions.ts                // gợi ý số tiền/ghi chú/mẫu khoản cũ, parseQuickLine, normalize bỏ dấu
      week.ts                       // getWeekKey, getISOWeek, getMonthGrid, formatWeekRange, formatDayTitle…
    balances/
      HeroBalance.tsx               // "Bạn đang được nhận / cần trả" đầu trang
      WeekSheet.tsx                 // sheet 1 tuần: tổng, ai trả ai, số dư, chốt / mở lại
      BalancesSummary.tsx
      SettlementsList.tsx
      settlement.ts                 // computeBalances, computeSettlements (greedy 2-pointer), formatVND, formatShort
    members/
      MembersModal.tsx              // sheet CRUD danh sách thành viên
    sync/
      api.ts                        // fetchGroup / pushGroup / pushWithRetry / GROUP_CODE_RE
      useGroupSync.ts               // hook quản lý toàn bộ vòng đời sync (state machine)
      identity.ts                   // get/set/clear identity per-group trong localStorage
      IdentityModal.tsx             // chọn "tôi là ai" trong nhóm
  screens/
    WelcomeScreen.tsx               // landing: tạo nhóm / tham gia nhóm
    Dashboard.tsx                   // màn hình chính sau khi vào nhóm
netlify/
  functions/
    data.ts                         // GET/PUT/DELETE blob theo mã nhóm
netlify.toml                        // build config
prompts/
  netlify-blobs-group-sync.md       // prompt gốc dùng để sinh ra phần sync
  project-context.md                // file này
```

## 4. Domain model (`src/types.ts`)

```ts
type Expense = {
  id: string;
  date: string;        // ISO YYYY-MM-DD
  payer: string;       // tên thành viên
  amount: number;      // VND, đơn vị "k" khi format (1 = 1.000đ thực tế? — thực ra app coi number là đơn vị tự do, format hiển thị thêm "k")
  sharedWith: string[];
  note: string;
};

type AppData = {
  members: string[];
  expenses: Expense[];
  doneWeeks: string[]; // các weekKey đã đánh dấu xong, không tính vào balance
};

type Balance = { person: string; amount: number }; // >0 nên nhận, <0 phải trả
type Settlement = { from: string; to: string; amount: number };
```

**Settlement algorithm**: greedy 2-pointer trên debtors (sort desc) ↔ creditors (sort desc), chuyển `min(d, c)` mỗi vòng. Đơn giản, không tối ưu min-transactions tuyệt đối nhưng đủ tốt.

**Week key format**: `"Tuần W (DD/MM/YYYY)"` với DD/MM/YYYY là thứ Hai của ISO week. Hàm `getWeekKey(iso)` ở `features/expenses/week.ts`.

## 5. Sync architecture (quan trọng nhất)

### Backend — `netlify/functions/data.ts`
Một function duy nhất, route theo method:

- `GET /.netlify/functions/data?group=<code>` — trả `{ data, etag } | { data: null, etag: null }`. Hỗ trợ `If-None-Match` → 304.
- `PUT /.netlify/functions/data?group=<code>` — body là `AppData` JSON.
  - Có `If-Match` → optimistic concurrency, mismatch → 409 kèm body `{ etag: currentEtag }`.
  - Không có `If-Match` + blob chưa tồn tại → cần header `X-Create-Token` = mật khẩu tạo nhóm (đã `encodeURIComponent`). Server decode, `trim().toLowerCase()` rồi so với `["expecto patronum", "expecto-patronum"]`. Đây là "soft auth" để chống tạo loạn nhóm rác. Nếu thiếu/sai → 403. Mock dev (`dev/mockNetlifyData.ts`) dùng cùng logic — sửa thì sửa cả hai.
  - Không có `If-Match` + blob đã tồn tại → ghi đè (force overwrite).
- `DELETE /.netlify/functions/data?group=<code>` — xoá blob.
- `OPTIONS` — CORS preflight.

**ETag**: FNV-1a hash của JSON text + length, format `"<hash>-<len>"`. Không cryptographic, chỉ dùng làm fingerprint cho optimistic concurrency.

**Group code regex**: `/^[a-z0-9_-]{3,64}$/` (lowercase, hyphen/underscore OK). Validate cả FE lẫn server.

**Store**: `getStore({ name: 'split-money-groups', consistency: 'strong' })`.

### Frontend — `features/sync/`

**`api.ts`**: pure functions wrap `fetch`.
- `fetchGroup(code, { ifNoneMatch? })` → `FetchOkData | FetchNotModified | FetchErr`. Reason: `network | invalid | server`.
- `pushGroup(code, data, etag, { force?, createToken? })` → `PushResult`. Reason: `conflict | network | invalid | server | unauthorized`.
- `pushWithRetry(...)` → exponential backoff (3 attempts, 400ms × 2^i), chỉ retry `network`/`server`, không retry `conflict`/`invalid`/`unauthorized`.
- `GROUP_CODE_RE` + `normaliseGroupCode(raw)` để chuẩn hoá.

**`useGroupSync.ts`**: hook trả về `GroupSync` object — single source of truth cho sync state.
- State: `{ groupCode, etag, lastSyncedAt, status, conflict, online, pendingDirty }`.
- `status: 'idle' | 'loading' | 'saving' | 'synced' | 'offline' | 'error' | 'conflict'`.
- Actions: `joinGroup(code)`, `createGroup(code, seed, createToken)`, `leaveGroup()`, `pushNow()`, `pullNow()`, `resolveConflictPull()`, `resolveConflictOverwrite()`.
- **Push**: debounce 800ms, single in-flight (chain promise), clear `dirty` chỉ khi snapshot không đổi sau push.
- **Pull**: polling 5s khi `session && document.visibilityState === 'visible'`. Cũng pull on `window.focus`. Nếu local đang dirty → KHÔNG overwrite (hold đến push xong).
- **Conflict**: PUT 409 → fetch server state → set `conflict: { serverEtag, serverData }`. UI hiện modal cho user chọn pull (mất diff local) hoặc overwrite (force PUT không If-Match).
- **Online tracking**: `online`/`offline` window events; flush pending push khi online lại.

**`identity.ts`**: per-group — key `split-money:identity:<groupCode>` ở localStorage, giá trị JSON `{ member, entryMode }` (`entryMode`: `"quick" | "form"`, cách nhập user chọn). Bản cũ lưu chuỗi tên trần → vẫn đọc được (chỉ coi là JSON khi parse ra object có `member`). Đây là thứ duy nhất còn lưu localStorage.

### Bootstrap flow (`App.tsx`)
1. Đọc `?group=<code>` từ URL khi mount. Nếu có → `sync.joinGroup(invite)` (bootstrapping spinner).
2. Sau bootstrap: nếu `sync.groupCode && data` → render `Dashboard`; ngược lại → `WelcomeScreen`.
3. Mirror `sync.groupCode` lên URL bằng `history.replaceState` (không push history).
4. `reset()` = `sync.leaveGroup()` + `setData(null)` + `setWelcomeError(null)` — dọn sạch state. Đây là hành vi "rời nhóm".

## 6. UI conventions

- **Ngôn ngữ**: tất cả copy là **tiếng Việt**. Không dịch sang English. **Không dùng emoji** làm icon — dùng `components/Icon.tsx` (thêm path vào đó nếu cần icon mới).
- **Style "sổ tay"**: nền giấy, 1 màu nhấn. Token trong `index.css` `@theme`: `paper` (nền), `sheet` (nền sheet), `chip`, `line` (đường kẻ), `faint`, `mut` (chữ phụ), `ink` (chữ chính / nút chính), `acc` (đỏ son: nhấn, phải trả, lỗi), `pos` (xanh: được nhận, đã chốt), `warn`. Không gradient, không glow, không backdrop-blur, không label uppercase tracking.
- **Font**: `font-serif` (Fraunces) cho tiêu đề và số tiền lớn; `font-sans` (Be Vietnam Pro) cho chữ. Số tiền dùng utility `num` (tabular-nums). Font tự host trong `src/assets/fonts`, không gọi Google Fonts.
- **Mobile first**: nội dung là 1 cột `max-w-[480px] mx-auto`; desktop chỉ căn giữa cột đó. Tap target ≥ 40px.
- **Overlay**: dùng `Sheet` (bottom sheet) cho mọi dialog — không làm modal giữa màn hình. Sheet không truyền `onClose` = không đóng được (identity, conflict).
- **Luồng nhập**: chạm ngày trên lịch → `DaySheet`. Hai cách nhập (nhớ theo identity record): Nhập nhanh (1 dòng "ghi chú số tiền"; khi đã gõ chữ hiện tối đa 2 khoản cũ khớp) và Đủ trường. Gợi ý là danh sách autocomplete đặt **phía trên** ô nhập (bàn phím không che), lọc không phân biệt dấu. Nút ‹ › hoặc vuốt ngang ở header/danh sách để chuyển ngày; khoản mới đang gõ dở được mang sang ngày mới, đang sửa khoản cũ thì bị huỷ.
- **Tuần đã chốt** (`doneWeeks`): chặn thêm/sửa/xoá trong tuần đó; DaySheet hiện nút "Mở lại tuần". Kiểm tra lại lúc lưu (người khác có thể vừa chốt).
- **Confirm destructive action**: dùng `confirm()` native; message tiếng Việt, nói rõ hệ quả. Thông báo ngắn dùng toast (`notify` trong Dashboard).
- **Format tiền**: `formatVND(n)` ở `settlement.ts` — `Intl.NumberFormat('vi-VN')` + `"k"`. Ô lịch dùng `formatShort` (1250 → "1,25tr").

## 7. Code style & conventions

- **Functional components**, hooks only. Không có class component.
- **State**: `useState` + `useRef` cục bộ. Không dùng Redux/Zustand/Jotai. Cross-component state đi qua props từ `App.tsx`.
- **Async logic**: tập trung trong `useGroupSync` qua `useCallback` + ref pattern (`dataRef`, `sessionRef`, `dirtyRef`) để tránh stale closure.
- **Error handling**: discriminated union (`{ ok: true, ... } | { ok: false, reason: '...' }`), không throw qua boundary network.
- **Imports**: relative paths (`../../types`), không alias.
- **No comments** trừ khi WHY không hiển nhiên. Code self-documenting qua tên.
- **TS**: strict, không `any`. Dùng `unknown` + narrow khi parse.
- **Validation đầu vào**: chỉ ở boundary (server function, parse JSON từ network/file). Trust internal calls.

## 8. Build, deploy, dev

- **Local dev FE**: `npm run dev` → http://localhost:5173. Function không chạy ở vite dev — cần `netlify dev` (chưa setup script). Hoặc test function bằng deploy preview.
- **Build**: `npm run build` chạy `tsc -b` (typecheck toàn project) + `vite build` → `dist/`.
- **Deploy**: Netlify auto từ git. `netlify.toml` đã set `publish = "dist"`, `functions = "netlify/functions"`, `node_bundler = "esbuild"`.
- **Preview**: `npm run preview` serve `dist/` ở 4173.
- **TS config**: project references — `tsconfig.json` → `tsconfig.app.json` (src) + `tsconfig.node.json` (vite config).

## 9. Gotchas / non-obvious behavior

- **Không có persistent localStorage cho `data`**: cũ có nhưng đã bỏ. Chỉ còn `split-money:identity:<code>` cho danh tính. Reload mất tab → load lại từ blob qua `?group=`.
- **Welcome có cổng mật khẩu**: trang `/` chỉ có thông tin app + ô mật khẩu (check ở client cho UX, cùng danh sách với server). Qua cổng mới thấy Tạo nhóm / Vào nhóm bằng mã (nhận mã hoặc link mời). Mật khẩu ở cổng được gửi làm `createToken`. Link mời `?group=` vào thẳng nhóm, không qua cổng.
- **Polling 5s** (`POLL_INTERVAL_MS` trong `useGroupSync.ts`) — không phải 15s như prompt gốc. Đã giảm xuống cho responsiveness.
- **Push debounce 800ms** — sửa nhanh nhiều lần chỉ tốn 1 PUT cuối.
- **`parseAppData`** ở `lib/storage.ts` migrate cả format legacy Python (key `"Tuần X (DD/MM/YYYY)"`, day label tiếng Việt) → schema mới. Khi sửa schema phải cập nhật cả nhánh legacy.
- **Identity per-group**: chuyển nhóm là phải chọn lại "tôi là ai". Khi `members` list thay đổi và identity cũ không còn → reset identity (logic ở `App.tsx` effect `[sync.groupCode, data]`). `setIdentity`/`setEntryMode` giữ nguyên trường còn lại của record.
- **Draft nhập liệu nằm trong `DaySheet` state**, không nằm trong `data` — polling 5s thay `data` không làm mất chữ đang gõ. `DaySheet` không remount khi đổi ngày (không có `key={selectedDay}`) để giữ draft.
- **Bàn phím iOS**: `Sheet` đặt overlay theo `visualViewport` (top/height). Trong `DaySheet`, vùng header + danh sách có `shrink-[1000]` để co trước, giữ hàng chip + ô nhập luôn thấy được; đừng đặt `shrink-0` cho phần gợi ý/picker trong `QuickEntry`.
- **`resolveConflictPull`** là async: nếu lúc conflict chưa lấy được bản server (`serverData` null) thì fetch lại trước khi áp dụng; fetch fail thì giữ dialog conflict.
- **Conflict UI** trong Dashboard: render qua prop `conflict` của Dashboard, không phải state nội bộ. Resolved qua `onResolveConflictPull` / `onResolveConflictOverwrite`.
- **Trạng thái sync** ở header `Dashboard.tsx` là text + chấm màu (`role="status"`), không phải nút. Menu (dropdown) có: Thành viên, Đồng bộ ngay, Đẩy thay đổi (chỉ khi dirty), Sao chép link mời, Tải dữ liệu, Rời nhóm.

## 10. Khi user yêu cầu việc gì — heuristic nhanh

| Yêu cầu | Khả năng cao động vào |
|---|---|
| Thêm field cho expense | `types.ts`, `draft.ts`, `FullEntryForm.tsx` (+ `QuickEntry.tsx` nếu cần), `DaySheet.tsx` (save), `parseAppData` (cả legacy branch), có thể `settlement.ts` |
| Sửa cách tính balance | `features/balances/settlement.ts` |
| Sửa cách gom tuần | `features/expenses/week.ts` + `MonthCalendar.tsx` + `WeekSheet.tsx` |
| Sửa luồng nhập | `DaySheet.tsx`, `QuickEntry.tsx`, `FullEntryForm.tsx`, `suggestions.ts` |
| Thêm action sync mới | `features/sync/api.ts` + `useGroupSync.ts` + UI ở `Dashboard.tsx` |
| Đổi UX header / menu | `Dashboard.tsx` (menu đã được consolidate vào 1 dropdown duy nhất) |
| Đổi UX welcome / mật khẩu | `WelcomeScreen.tsx`, `App.tsx` (bootstrap flow); mật khẩu: cả `netlify/functions/data.ts` + `dev/mockNetlifyData.ts` |
| Sửa backend behavior | `netlify/functions/data.ts` — nhớ sync regex/contract với `features/sync/api.ts` |
| Thêm migration data cũ | `lib/storage.ts` `convertLegacy` |

## 11. Việc KHÔNG làm trừ khi user yêu cầu

- Không thêm test framework (chưa có).
- Không thêm state library hay routing library.
- Không đổi sang i18n framework — copy hardcode tiếng Việt.
- Không thêm authentication thật (mã nhóm = passphrase là design choice).
- Không lưu lại localStorage cho `data` — đã bỏ chủ ý. Tuỳ chọn UI theo nhóm thì gộp vào identity record, không tạo key mới.
- Không tạo file `.md` document mới trừ khi user bảo. Folder `prompts/` chỉ chứa file context cho Claude.
- Không add comment giải thích WHAT — chỉ WHY khi non-obvious.

---

**Khi đọc file này xong**: bạn đã biết đủ để nhận yêu cầu mới, định vị file cần đọc, đề xuất thay đổi mà không hỏi lại context cơ bản. Vẫn cần `Read` file cụ thể để verify state hiện tại trước khi `Edit` (tránh stale assumption).
