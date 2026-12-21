// เกม "ทายนักเตะบนหัว" — ส่วนที่ไม่ใช่ UI (ย้ายจาก client/src/headsup.js · T-1205 · แก้ตาม RM-19 ใน T-2106)
// เล่นบนเครื่องเดียว ไม่มีห้อง/socket · การสุ่มชุด ตรวจสิทธิ์หมวด และตัดสินว่า "เล่นจบ" อยู่ที่ server (MA-13) — ที่นี่มีแค่ตัวเรียก API กับตัวแปลงสัญญาณเซ็นเซอร์
// เซ็นเซอร์จริง/การหมุนจอ/กันจอดับอยู่ที่ headsupDevice.ts · กติกาในรอบ (ใบละหนึ่งคำตอบ · 300 ms · พัก) อยู่ที่ headsupEngine.ts
import { ApiError, type ApiClient } from '../api/client';

export const TIME_OPTIONS = [30, 60, 90] as const;
export type HeadsSeconds = (typeof TIME_OPTIONS)[number];
// ขนาดชุดเต็ม — แอปขอ count เท่านี้เสมอ (U-46: การ์ดหมดก่อนเวลานับว่าเล่นจบได้เฉพาะเมื่อหมวดมีรายชื่อไม่พอจริง)
export const DECK_SIZE = 60;

// รหัสสินค้าของหมวดที่เสียเหรียญ — ซื้อผ่านเส้นร้านค้า (ช่วง beta ไม่มีร้าน และจอ Heads Up ไม่ทำการซื้อ — RM-19)
export const headsItemCode = (code: string): string => `headsup_cat_${code}`;

// ลายเสื้อที่วาดได้ (ต้องตรงกับ SHIRTS ใน server/src/game/headsupArt.js) — ลายที่แอปรุ่นนี้ไม่รู้จักวาดเป็นสีเดียว
export const SHIRT_STYLES = ['plain', 'stripes', 'hoops', 'halves', 'band', 'sash', 'sleeves', 'checks'] as const;
export type ShirtStyle = (typeof SHIRT_STYLES)[number];

// หมวดที่ server คืน (headsupRepository.listForPlayer + headsupArt.withArt) — รูปที่เจ้าของแอปใส่เอง หรือเสื้อบอลที่วาดจากลาย/สี/เลข
export type HeadsCategory = {
  code: string;
  nameTh: string;
  subtitle: string;
  owned: boolean;
  kitColor: string | null;
  trimColor: string | null;
  shirtNo: number | null;
  shirt: ShirtStyle;
  /** path ของรูปที่ใส่เอง (ใต้ /api/headsup/images/) · null = ใช้รูปเสื้อ */
  imagePath: string | null;
};

export type HeadsCard = { id: number; nameTh: string; hint: string | null };
export type HeadsDeck = { players: HeadsCard[]; deckToken: string };

const asString = (v: unknown): string => (typeof v === 'string' ? v : '');
const asColor = (v: unknown): string | null => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null);

// รูปที่ไม่ครบ (ไม่มี code/ชื่อ) ถูกทิ้งทีละแถว — server เพิ่มฟิลด์ใหม่ได้โดยแอปรุ่นเก่าไม่พัง
export function parseCategories(raw: unknown): HeadsCategory[] {
  const list = (raw as { categories?: unknown } | null)?.categories;
  if (!Array.isArray(list)) return [];
  const out: HeadsCategory[] = [];
  for (const row of list) {
    const r = row as Record<string, unknown> | null;
    const code = asString(r?.code);
    const nameTh = asString(r?.nameTh).trim();
    if (!r || !code || !nameTh) continue;
    out.push({
      code,
      nameTh,
      subtitle: asString(r.subtitle).trim(),
      // false = ยังไม่ได้ซื้อ → จอแสดงเป็นหมวดล็อก เลือกไม่ได้ (server ปฏิเสธการขอชุดด้วย 403 อยู่ดี)
      owned: r.owned !== false,
      kitColor: asColor(r.kitColor),
      trimColor: asColor(r.trimColor),
      shirtNo: typeof r.shirtNo === 'number' && Number.isFinite(r.shirtNo) ? r.shirtNo : null,
      shirt: SHIRT_STYLES.find((s) => s === r.shirt) ?? 'plain',
      imagePath: /^\/api\/headsup\/images\/[a-z0-9]{1,24}(\?v=\d+)?$/.test(asString(r.imagePath)) ? asString(r.imagePath) : null,
    });
  }
  return out;
}

// ทุกหมวดที่เปิดอยู่ รวมหมวดที่ยังไม่ได้ซื้อ (owned = false) — ต้องมี Bearer (MA-11) · guest ก็มี
export const fetchHeadsCategories = async (api: ApiClient): Promise<HeadsCategory[]> =>
  parseCategories(await api.get<unknown>('/api/headsup/categories'));

// รูปคำตอบของ POST /api/headsup/deck: { players: [{ id, nameTh, hint }], deckToken } — ขาดชิ้นใดชิ้นหนึ่ง = ใช้ไม่ได้ (คืน null)
export function parseDeck(raw: unknown): HeadsDeck | null {
  const r = raw as { players?: unknown; deckToken?: unknown } | null;
  if (!r || !Array.isArray(r.players) || typeof r.deckToken !== 'string' || !r.deckToken) return null;
  const players: HeadsCard[] = [];
  for (const p of r.players) {
    const row = p as Record<string, unknown> | null;
    const nameTh = asString(row?.nameTh).trim();
    if (!row || typeof row.id !== 'number' || !nameTh) continue;
    players.push({ id: row.id, nameTh, hint: asString(row.hint) || null });
  }
  return { players, deckToken: r.deckToken };
}

// สุ่มชุดนักเตะ — `seconds` บังคับ (30/60/90 · ไม่ส่ง = 400) server เอาไปออก deckToken · ครั้งละ 1 หมวด · หมวดที่ไม่มี → 404 · หมวดที่ยังล็อก → 403
export const fetchHeadsDeck = (api: ApiClient, category: string, count: number, seconds: HeadsSeconds) =>
  api.post<Record<string, unknown>>('/api/headsup/deck', { categories: [category], count, seconds });

// ---------- เล่นจบ → /finish ----------
// 200 { granted, newlyGranted } · 400 "ไม่นับเป็นเกมที่เล่นจบ" (ทุกเหตุที่ตรวจไม่ผ่าน) · 500 "บันทึกกรอบไม่สำเร็จ ลองใหม่" (token ยังดี)
export type FinishOutcome =
  | { kind: 'done'; granted: boolean; newlyGranted: boolean }
  | { kind: 'notCounted' }
  | { kind: 'failed' };

/** ลองซ้ำเฉพาะ 500 (U-45) · เว้นระยะเพิ่มขึ้น · สูงสุด 3 ครั้ง — 429 (#88 ถังร่วมกับโปรไฟล์) ไม่ใช่เคสลองซ้ำ */
export const FINISH_RETRY_DELAYS_MS: readonly number[] = [1_000, 3_000, 6_000];
/** หน้าต่างของ token ถึง issuedAt + seconds + 3600 (RM-19 · เผื่อพักเกม) */
export const TOKEN_WINDOW_AFTER_SEC = 3_600;

/** เวลา (ms epoch) ที่ token หมดอายุ จากรูป `hd1.<userId>.<issuedAt>.<seconds>.<minSec>.<mac>` — อ่านไม่ได้ = null (ปล่อยให้ server ตัดสิน) */
export function deckTokenExpiresAt(token: string): number | null {
  const m = /^hd1\.\d+\.(\d+)\.(\d+)\./.exec(token);
  if (!m) return null;
  return (Number(m[1]) + Number(m[2]) + TOKEN_WINDOW_AFTER_SEC) * 1000;
}

export async function submitFinish(
  api: ApiClient,
  deckToken: string,
  { delaysMs = FINISH_RETRY_DELAYS_MS, sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)), now = Date.now }: { delaysMs?: readonly number[]; sleep?: (ms: number) => Promise<void>; now?: () => number } = {},
): Promise<FinishOutcome> {
  const expiresAt = deckTokenExpiresAt(deckToken);
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await api.post<{ granted?: unknown; newlyGranted?: unknown }>('/api/headsup/finish', { deckToken });
      return { kind: 'done', granted: res?.granted === true, newlyGranted: res?.newlyGranted === true };
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) return { kind: 'notCounted' };
      // 500 เท่านั้นที่ลองซ้ำเอง (token เดิม ปลอดภัยเพราะการแจกซ้ำไม่มีผล) · เครือข่ายหลุด/429/อื่น ๆ → failed ให้ผู้เล่นกดลองอีกครั้งเอง
      const retryable = err instanceof ApiError && err.status === 500;
      if (!retryable || attempt >= delaysMs.length) return { kind: 'failed' };
      await sleep(delaysMs[attempt]);
      if (expiresAt !== null && now() > expiresAt) return { kind: 'notCounted' }; // เลยหน้าต่างของ token แล้ว server จะตอบ 400 อยู่ดี
    }
  }
}

// ---------- ตรวจการเอียง ----------
// ก้มหัว = ถูก (หน้าจอหันลงพื้น) · เงยหัว = ผ่าน (หน้าจอหันขึ้นฟ้า)
// ใช้ "ส่วนประกอบแนวดิ่งของแกน z ของเครื่อง" = cos(beta)·cos(gamma): +1 หน้าจอหงายขึ้นฟ้า · -1 คว่ำหน้าลง · 0 ตั้งตรง
// ไม่ขึ้นกับว่าถือเครื่องแนวตั้งหรือนอน และไม่ขึ้นกับทิศเข็มทิศ (alpha) · cos เป็นฟังก์ชันคู่ จึงไม่ขึ้นกับเครื่องหมายของมุมที่แต่ละแพลตฟอร์มให้
export function screenUpness(beta: unknown, gamma: unknown): number | null {
  if (typeof beta !== 'number' || typeof gamma !== 'number') return null;
  const b = (beta * Math.PI) / 180;
  const g = (gamma * Math.PI) / 180;
  return Math.cos(b) * Math.cos(g);
}

/** expo-sensors DeviceMotion ให้ rotation เป็นเรเดียน (ต่างจาก DeviceOrientation ของเว็บที่เป็นองศา) */
export function upnessFromRadians(beta: unknown, gamma: unknown): number | null {
  if (typeof beta !== 'number' || typeof gamma !== 'number') return null;
  return screenUpness((beta * 180) / Math.PI, (gamma * 180) / Math.PI);
}

export type TiltDetectorOptions = {
  onHit: () => void;
  onPass: () => void;
  hitAt?: number;
  passAt?: number;
  rearmAt?: number;
};

// ยิง onHit/onPass ได้ก็ต่อเมื่อ "กลับมาตั้งตรงแล้ว" (armed) — กันหนึ่งการก้มนับซ้ำรัว ๆ ตอนเครื่องยังคว่ำอยู่
// เริ่มต้นไม่ armed: เริ่มเกมตอนเครื่องเอียงอยู่ต้องตั้งตรงก่อนถึงจะนับ ไม่ให้การ์ดใบแรกถูกข้ามเอง
// disarm(): ตอบด้วยปุ่มแตะ/กลับจากพักเกม → ต้องตั้งเครื่องตรงอีกครั้งก่อนการเอียงนับใบถัดไป (RM-19 3.5)
export function createTiltDetector({ onHit, onPass, hitAt = -0.6, passAt = 0.6, rearmAt = 0.3 }: TiltDetectorOptions) {
  let armed = false;
  return {
    feed(upness: number | null | undefined): void {
      if (upness == null || Number.isNaN(upness)) return;
      if (armed) {
        if (upness <= hitAt) {
          armed = false;
          onHit();
        } else if (upness >= passAt) {
          armed = false;
          onPass();
        }
      } else if (Math.abs(upness) <= rearmAt) {
        armed = true;
      }
    },
    disarm(): void {
      armed = false;
    },
    isArmed: (): boolean => armed,
  };
}
