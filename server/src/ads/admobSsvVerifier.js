const crypto = require('crypto');

// ตัวตรวจลายเซ็น SSV ของ AdMob (design.md AD-4 · plan T-1601 · UQ-17)
// ตรวจกับเอกสารจริงแล้ว: developers.google.com/admob/android/ssv · developers.google.com/admob/ios/ssv
//   - ลายเซ็น ECDSA + SHA-256 · bytes ของลายเซ็นเป็น DER · ส่งมาใน query เป็น base64 แบบ URL-safe
//   - ข้อความที่ถูกเซ็น = query string ดิบ "ก่อน &signature=" ตามลำดับที่ได้รับ (ห้ามแก้ ห้ามประกอบใหม่)
//   - signature กับ key_id เป็นสองพารามิเตอร์ท้ายสุดเสมอ ตามลำดับนี้
//   - public key เป็น X.509 SubjectPublicKeyInfo (ฟิลด์ base64 ในไฟล์ verifier-keys.json)
//   - key แคชได้ไม่เกิน 24 ชั่วโมง · หมุนคีย์ตามตารางที่ไม่แน่นอน

// ตรึง URL ไว้ในโค้ด — ห้ามรับ URL ของคีย์จาก callback (กัน SSRF · security.md เช็กลิสต์เฟส 16 ข้อ 1)
const VERIFIER_KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';
// เอกสารกำหนดเพดาน 24 ชั่วโมงสำหรับการแคช
const KEY_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
// key_id ที่ไม่รู้จักอาจแปลว่าคีย์หมุนแล้ว → ดึงรายการใหม่ แต่ต้องไม่ให้ผู้โจมตีใช้ key_id มั่วสั่งให้เรายิงไปหา Google รัว ๆ
// ค่านี้เป็นตัวเลขที่ engineer เลือกเอง (ไม่อยู่ใน design) — ให้ SA/security ยืนยันหรือแก้
const UNKNOWN_KEY_REFETCH_MIN_INTERVAL_MS = 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;
const MAX_KEYS_RESPONSE_CHARS = 64 * 1024;
// query ของ SSV จริงสั้นมาก — เกินนี้ถือว่าไม่ใช่ของ Google ไม่ต้องเสียแรงตรวจ
const MAX_QUERY_CHARS = 4096;

const KEY_ID_PATTERN = /^\d{1,20}$/;

async function fetchKeysFromGoogle() {
  const res = await fetch(VERIFIER_KEYS_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`ดึงรายการ public key ของ AdMob ไม่สำเร็จ (HTTP ${res.status})`);
  const text = await res.text();
  if (text.length > MAX_KEYS_RESPONSE_CHARS) throw new Error('รายการ public key ของ AdMob ใหญ่ผิดปกติ');
  const body = JSON.parse(text);
  if (!body || !Array.isArray(body.keys)) throw new Error('รูปแบบรายการ public key ของ AdMob ไม่ตรงที่คาด');
  return body.keys;
}

// แหล่งคีย์ที่แคชไว้ — แยกเป็น factory เพื่อให้เทสต์ฉีดตัวดึงคีย์/นาฬิกาปลอมได้ โดยไม่มีทางลัดข้ามตัวตรวจ
function createKeySource({ fetchKeys = fetchKeysFromGoogle, now = Date.now } = {}) {
  /** @type {Map<string, crypto.KeyObject>} */
  let keys = new Map();
  let fetchedAt = 0;
  /** @type {Promise<void> | null} */
  let inflight = null;

  function refresh() {
    if (!inflight) {
      inflight = (async () => {
        try {
          const list = await fetchKeys();
          const next = new Map();
          for (const entry of list) {
            if (!entry || typeof entry.base64 !== 'string') continue;
            const keyObject = crypto.createPublicKey({ key: Buffer.from(entry.base64, 'base64'), format: 'der', type: 'spki' });
            next.set(String(entry.keyId), keyObject);
          }
          keys = next;
          fetchedAt = now();
        } finally {
          inflight = null;
        }
      })();
    }
    return inflight;
  }

  // คืน null เมื่อไม่รู้จัก key_id · โยน error เมื่อดึงรายการไม่ได้ (server ล้มจริง → 5xx)
  async function getKey(keyId) {
    const age = now() - fetchedAt;
    if (keys.size === 0 || age >= KEY_CACHE_MAX_AGE_MS) {
      await refresh();
    } else if (!keys.has(keyId) && age >= UNKNOWN_KEY_REFETCH_MIN_INTERVAL_MS) {
      await refresh();
    }
    return keys.get(keyId) || null;
  }

  function clear() {
    keys = new Map();
    fetchedAt = 0;
  }

  return { getKey, clear };
}

const defaultKeySource = createKeySource();

function decodeOrNull(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

// แยก query ดิบแบบเข้มงวด: ต้องจบด้วย signature=… แล้ว key_id=… เท่านั้น · ห้ามชื่อซ้ำ · ค่าที่ใช้ตัดสินมาจากส่วนที่ถูกเซ็นเท่านั้น
// (พารามิเตอร์ที่ต่อท้ายหลัง signature ไม่ถูกเซ็น — ถ้ายอมให้อ่านจะยัด custom_data ปลอมต่อท้ายได้)
function parseSignedQuery(rawQuery) {
  if (typeof rawQuery !== 'string' || rawQuery.length === 0 || rawQuery.length > MAX_QUERY_CHARS) return null;
  const parts = rawQuery.split('&');
  if (parts.length < 3) return null;
  const keyIdPart = parts[parts.length - 1];
  const signaturePart = parts[parts.length - 2];
  if (!keyIdPart.startsWith('key_id=') || !signaturePart.startsWith('signature=')) return null;

  const signedParts = parts.slice(0, -2);
  const params = Object.create(null);
  for (const part of signedParts) {
    const eq = part.indexOf('=');
    const name = decodeOrNull(eq === -1 ? part : part.slice(0, eq));
    const value = decodeOrNull(eq === -1 ? '' : part.slice(eq + 1));
    if (name === null || value === null || name === '' || name in params) return null;
    params[name] = value;
  }
  const signature = decodeOrNull(signaturePart.slice('signature='.length));
  const keyId = decodeOrNull(keyIdPart.slice('key_id='.length));
  if (!signature || !keyId || !KEY_ID_PATTERN.test(keyId)) return null;

  return { signedContent: signedParts.join('&'), params, signature, keyId };
}

/**
 * ตรวจ query string ดิบของ callback — ไม่ประกอบ query ใหม่ ใช้ bytes ที่ได้รับตรง ๆ
 * @param {string} rawQuery ส่วนหลัง `?` ของ URL ตามที่ได้รับ (ยัง percent-encoded)
 * @param {{ getKey: (keyId: string) => Promise<crypto.KeyObject | null> }} [keySource]
 * @returns {Promise<{ valid: true, params: Record<string, string>, keyId: string } | { valid: false, reason: string }>}
 */
async function verifySsvQuery(rawQuery, keySource = defaultKeySource) {
  const parsed = parseSignedQuery(rawQuery);
  if (!parsed) return { valid: false, reason: 'malformed_query' };

  const key = await keySource.getKey(parsed.keyId);
  if (!key) return { valid: false, reason: 'unknown_key_id' };

  const signatureBytes = Buffer.from(parsed.signature, 'base64url');
  if (signatureBytes.length === 0) return { valid: false, reason: 'malformed_signature' };

  // signature ที่ไม่ใช่ DER จะโยน error จาก crypto — นับเป็น "ไม่ผ่าน" ไม่ใช่ server ล้ม
  const ok = (() => {
    try {
      return crypto.verify('sha256', Buffer.from(parsed.signedContent, 'utf8'), { key, dsaEncoding: 'der' }, signatureBytes);
    } catch {
      return false;
    }
  })();
  if (!ok) return { valid: false, reason: 'signature_mismatch' };
  return { valid: true, params: parsed.params, keyId: parsed.keyId };
}

module.exports = { VERIFIER_KEYS_URL, KEY_CACHE_MAX_AGE_MS, UNKNOWN_KEY_REFETCH_MIN_INTERVAL_MS, createKeySource, defaultKeySource, verifySsvQuery };
