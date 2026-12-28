# mobile — แอปผู้เล่น (Expo SDK 58 · React Native)

stack และคำสั่ง: ดู `.agent-team/config.yaml` `stack:` · design `MA-1` `MA-3` · งาน T-1203

## คำสั่ง

```
npm run lint -w mobile
npm run typecheck -w mobile
npm test -w mobile
npm run start -w mobile        # expo start (ต้องใช้ development build บนเครื่องจริง — ไม่ใช่ Expo Go)
```

เพิ่ม native package: `npx expo install <pkg>` จากโฟลเดอร์ `mobile/` แล้ว `npm install` ที่ root
(root มี `overrides` ล็อก react / react-dom = 19.3.0 — ห้ามมี React ตัวที่สอง)

## Build profile (3 ชุด) และ API_BASE_URL

`eas.json` กำหนด `APP_ENV` + `API_BASE_URL` ต่อ profile → `app.config.ts` ฝังลง `extra` → แอปอ่านผ่าน `src/config/env.ts`
เท่านั้น (ห้ามเขียน URL ที่อื่น)

| profile | ใช้เมื่อ | API_BASE_URL |
|---|---|---|
| `development` | dev client บนเครื่องจริง/emulator | `http://<IP ใน LAN ของเครื่อง dev>:3000` หรือ URL ของ tunnel — **ไม่ใช่ `localhost`** บนเครื่องจริง (MA-3) |
| `preview` | build ภายในให้ทดสอบ | host ทดสอบ (ยังไม่มี) |
| `production` | ขึ้นสโตร์ | **ต้องเป็น `https://`** (socket เป็น WSS) · host ยังไม่ได้เลือก (T-2302) · ค่าตัวอย่างหรือ http = build ล้ม |

ตอน `expo start` บนเครื่อง ไม่ผ่าน eas.json — สร้างไฟล์ `mobile/.env` (ไม่ขึ้น git) แล้วใส่:

```
APP_ENV=development
API_BASE_URL=http://192.168.1.50:3000
GOOGLE_WEB_CLIENT_ID=<เลข>-<ข้อความ>.apps.googleusercontent.com
GOOGLE_IOS_CLIENT_ID=<เลข>-<ข้อความ>.apps.googleusercontent.com
```

## ค่าที่ผู้ใช้ต้องเติมก่อน build จริง

- `app.config.ts`: `IOS_BUNDLE_IDENTIFIER` · `ANDROID_PACKAGE` (ต้องตรงกับสโตร์ และ `APPLE_BUNDLE_ID` ของ server)
- `eas.json`: `API_BASE_URL` ของ 3 profile · `submit.production.ios.ascAppId` · `submit.production.android.serviceAccountKeyPath`
  (ไฟล์ key เก็บใน `mobile/secrets/` ซึ่ง `.gitignore` กันไว้)
- **Google Sign-In (MA-7 · T-2001)**: `GOOGLE_WEB_CLIENT_ID` (OAuth client แบบ Web — เป็น audience ของ ID token ต้องอยู่ใน `GOOGLE_CLIENT_IDS` ฝั่ง server) และ `GOOGLE_IOS_CLIENT_ID` (OAuth client แบบ iOS · URL scheme ของ iOS คำนวณจากค่านี้ให้เอง) ใน `eas.json` (ทุก profile) หรือ `mobile/.env` · ตอนนี้เป็น `REPLACE-ME-…` = ถือว่ายังไม่ตั้ง: ปุ่ม Google บนจอ login ปิดอยู่ · **profile `production` ไม่ยอม build ถ้ายังไม่ตั้ง** · Android ต้องลงทะเบียน OAuth client แบบ Android (package name + SHA-1 ของกุญแจที่เซ็น build — EAS กับ Play App Signing คนละตัว) ที่ Google Cloud ด้วย (RM-16)
- **Sign in with Apple (MA-8)**: ต้องเปิด capability "Sign in with Apple" ให้ App ID ที่ Apple Developer · `ios.usesAppleSignIn` เปิดไว้แล้ว · ต้องตั้ง `ios.bundleIdentifier` ให้ตรงกับ `APPLE_BUNDLE_ID` ฝั่ง server
- ไม่มี `eas init` / project id / credential ในรีโพนี้ — ผู้ใช้ทำเองตอนล็อกอิน EAS

## ชั้นเชื่อมต่อ (T-1204) และค่าตั้ง/ธีม (T-1205)

- `src/services.ts` `createServices()` ประกอบ session + HTTP client + socket · ตัวสำเร็จรูป `services` อยู่ที่ `src/servicesInstance.ts` (อ่าน `apiBaseUrl` จาก `src/config/env.ts`)
- token: สมาชิก → `expo-secure-store` · guest → AsyncStorage (`src/auth/session.ts`) · `pid` ของ reconnect grace → AsyncStorage (`src/auth/pid.ts`)
- HTTP (`src/api/client.ts`): ส่ง `Authorization: Bearer` · เส้น login เรียกด้วย `{ auth: false }` · 401 ที่แนบ token = token ใช้ไม่ได้ → `session` ถูกล้าง → `useSession()` ได้ `null` → จอพาไป login
- Socket (`src/realtime/socket.ts`): `io(apiBaseUrl, { auth: { token }, transports: ['websocket'] })` · ไม่มี token = ไม่ต่อ · handshake `unauthorized` หรือถูก server ตัด (MA-16) จัดการให้เอง
- กรอบโปรไฟล์: `src/config/frames.ts` (สูตรต่อ `frames.code`) + `src/components/ProfileFrame.tsx` / `PlayerAvatar.tsx` · เทสต์เทียบ code กับ `0001_baseline.sql`
- ห้ามย้าย logic ตัดสินเกม/เหรียญจาก server มาไว้ในแอป (MA-13)

## ทางเข้า · release mode · กรอบ beta (T-2001…T-2003 · T-2707 · T-2716)

- **ด่านทางเข้า** (`src/app/_layout.tsx` + `src/auth/entryGate.ts`): ไม่มี token → `/login` · สมาชิกที่ยังไม่ตั้งชื่อ → `/set-name` (ข้ามไม่ได้ PN-7) · นอกนั้นเข้าแอป · ใช้ `Stack.Protected` ซ่อนจอเกมทุกจอจนผ่านด่าน (เป็นแค่ UX — ด่านจริงอยู่ที่ server) · เปิดแอปด้วย token ที่เก็บไว้แล้วโหลดข้อมูลผู้ใช้ไม่ได้ (เครือข่าย/5xx) = หน้าลองใหม่ ไม่ล้าง session
- **release mode** (`src/features/`): `GET /api/app/config` เรียกตอนเปิดแอปและหลัง login · ก่อนมีคำตอบ/เรียกไม่สำเร็จ/รูปผิด = ทำตัวเป็น `beta` · เก็บคำตอบล่าสุดใน AsyncStorage และใช้ **เฉพาะเมื่อเรียกไม่ได้เพราะออฟไลน์** · จอทุกจอถามผ่าน `useFeatures(services.features)` — ห้ามฝังผลเป็นค่าคงที่ (RM-8) · จอ `leaderboard`/`headsup` ถูกซ่อนเป็น route ตาม `features.leaderboard`/`features.headsup`
- **เข้าระบบ** (`src/auth/loginActions.ts`): ทุกทางผ่าน `services.login(() => ...)` (GA-5 hold) · guest = device secret 256 บิตใน AsyncStorage → `POST /api/auth/guest { deviceSecret }` · Apple = ขอ nonce จาก server ก่อน → `sha256(nonce)` ให้ Apple → `rawNonce` ให้ server · 401 → ขอ nonce ใหม่และทำซ้ำ 1 ครั้ง · **ไม่ส่ง `guestToken` และไม่ลบ device secret** (T-2006/PQ-22 หลัง MVP)
- **กรอบ beta**: `beta_tester` แบบ B (ลายทางส้ม/ขาว 9 แถบ + ป้าย "BETA") วาดด้วยโค้ดใน `src/config/frames.ts` + `src/components/ProfileFrame.tsx` · มี `asset_url` แล้ว (T-2717) ใช้รูปแทนทั้งวงและป้าย · แอปดึงแคตตาล็อกจาก `GET /api/frames` (`src/frames/catalog.ts`)
- **เทสต์**: helper อยู่ที่ `test-utils/harness.tsx` (server ปลอมแบบ route table + services จริงบน memory store)

## ห้อง · คิว · รายงาน (T-2101 · T-2104 · T-2107)

- **สถานะห้อง/เกม** อยู่ที่ `src/game/gameStore.ts` (store ธรรมดา ผูก `services.socket`) → `GameProvider` ที่ `app/_layout.tsx` · จอใช้ `useGameState()` / `useGameActions()` (`src/game/gameContexts.ts`) · **สถานะทุกอย่างมาจาก event ของ server** ไม่มี logic ตัดสินเกม (MA-13) · ชื่อในห้องเป็นของ server (PN-12) แอปไม่ส่ง nickname
- **route ตามสถานะ**: `GameNavigator` แปลง `state.screen` → route (`ROUTE_FOR_SCREEN`) ด้วย `router.replace` · จอเล่นเกมครบ 3 โหมดแล้ว (T-2101 ชุดที่ 3): แกะดำ `clue`/`voting`/`result` · ทายคำถาม `question`/`quiz-reveal`/`quiz-finished` · ใครคือใคร `whoami-turn`/`whoami-reveal` (`src/screens/*Screen.tsx`) · ทุกจอมีลูกศรออกจากห้อง + ยืนยัน (`LeaveRoomButton` ใน `GameScreen`) · ชิ้นส่วนร่วม: `CountdownRing` (วาดด้วย View ล้วน ไม่ใช้ svg) · `RankList` (คะแนนในห้อง — ไม่มีตารางคะแนนฤดูกาลช่วง beta) · `ReadyFooter` · `GuessPicker` · `Confetti` (ชาวบ้านชนะ — ยิงครั้งเดียวต่อผล)
- **กลับเข้าห้อง**: `rejoinToken` เก็บใน AsyncStorage (`src/game/roomSession.ts`, key `futdiva.room`) · ต่อ socket ได้ (ต่อครั้งแรก/ต่อใหม่) → ส่ง `rejoinRoom { code, pid, rejoinToken }` · `rejoinFailed` → ล้างและกลับหน้าแรก · ออกจากระบบ/เปลี่ยน token → ล้างห้อง
- **ข้อความแจ้ง** (`NoticeBar` · ข้อความ error/สำเร็จมาจาก server ตามที่ส่งมา) · เพดานรายงานต่อห้องเป็นของ server — แอปไม่ฝังตัวเลข
- **cache ของ release mode** แยกตาม `API_BASE_URL` (key `futdiva.app_config@<url>`) · 401 จาก `/api/app/config` = beta ชั่วคราว **เก็บแคช** (login ใหม่ → ถามซ้ำ) · server ตอบผิดปกติอื่น = beta + ลบแคช · ออฟไลน์ = ใช้แคช (RM-8)
- เทสต์ห้อง/เกมใช้ `test-utils/fakeSocket.ts` (socket ปลอม) + `test-utils/gameHarness.tsx`

## บัญชีและความเป็นส่วนตัว (F-18)

- **ด่านอายุ 13 ปี** ถามครั้งเดียวก่อนเข้าระบบ เก็บในเครื่อง/เบราว์เซอร์เท่านั้น (`src/auth/ageStore.ts`)
- **ลบบัญชี** โปรไฟล์ › บัญชีและความเป็นส่วนตัว · ระหว่างรอลบแอปอยู่ได้หน้าเดียว (`deletion-pending`) · ห้ามลบ device secret ของ guest ตอนขอลบ (`src/auth/deletionActions.ts`)
- **บัญชีถูกปิด** ล็อกอินได้ `ACCOUNT_DISABLED` พร้อม `deletionToken` → ลบบัญชีได้จากจอเดิม ยกเลิกเองไม่ได้ (DL-13)
- **บล็อก** ปุ่มในห้องรอและจอใบ้คำ · server ส่ง `blockedPlayers` ตามหลังรายชื่อ แอปจึงยังไม่วาดชื่อคนใหม่จนได้คำตอบ หรือครบ `BLOCK_WAIT_MS` (`src/game/blockState.ts`)
- **นโยบายความเป็นส่วนตัว** เป็นหน้า `/privacy` ของ server — ยังไม่ตั้งชื่อผู้พัฒนา/อีเมล server ตอบ 503 และแอปบอกว่าหน้านี้ยังไม่พร้อม (ติดต่อ server ไม่ได้ = บอกให้เช็กอินเทอร์เน็ต) · แอปเปิดในแอป (`expo-web-browser` — ต้อง build ใหม่) เว็บเปิดแท็บใหม่

## เว็บ (โค้ดชุดเดียวกับแอป)

```
npm run export:web -w mobile          # สร้างไฟล์ลง mobile/dist (ค่าตั้งจาก eas.json profile preview)
$env:WEB_APP_DIR='mobile/dist'; npm start   # server ตัวเดียวส่งทั้งหน้าเว็บและ API → http://localhost:3000
```

- หน้าเว็บเรียก API/socket ที่ origin ของตัวเองเสมอ (server ไม่มี CORS) จึงใช้ `expo start --web` ต่อ server แยกไม่ได้
- ต้องเปิดผ่าน `https` หรือ `localhost` เท่านั้น (เปิดด้วย IP ในวงแลนแบบ `http` ใช้ไม่ได้)
- ส่วนที่ต่างจากแอปอยู่ในไฟล์ `.web.*` — เพิ่ม export ในไฟล์ native ที่มีคู่ `.web` ต้องเพิ่มทั้งสองไฟล์
- ปุ่ม Google ซ่อนอยู่จนกว่าจะตั้ง `WEB_GOOGLE_SIGNIN=true` ที่ server และเพิ่ม origin ของเว็บใน OAuth client ชนิด Web ที่ Google Cloud · ไม่มี Apple บนเว็บ
- token และรหัสเครื่องของ guest เก็บใน localStorage ของเบราว์เซอร์
- ห้องที่สร้างจากเว็บรับได้มากกว่าห้องจากแอป (`src/game/roomOptions.web.ts` ส่ง `webRoom` ตอนสร้าง · ตัวเลขอยู่ที่ `server/src/game/constants.js` — เว็บ 30 · แอปและคิวสุ่ม 12) · จออ่านค่า `maxPlayers` จาก server
