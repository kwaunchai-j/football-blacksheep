// ตัวตรวจลายเซ็น AdMob SSV — ไม่ต้องมี DB (T-1601 · AD-4 · TP-1606 ข้อ 1 · UQ-17)
// กุญแจทุกดอกสร้างตอนรัน (EC P-256) ไม่มีคีย์/ลายเซ็นจริงในไฟล์ · ลายเซ็นรูปแบบเดียวกับ AdMob: ECDSA SHA-256 · DER · base64 URL-safe
// ข้อความที่เซ็น = query ดิบก่อน &signature= ตามลำดับที่ส่ง · signature กับ key_id เป็นสองตัวท้ายเสมอ
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const crypto = require('crypto');
const ROOT = require('path').join(__dirname, '..');
const {
  VERIFIER_KEYS_URL, KEY_CACHE_MAX_AGE_MS, UNKNOWN_KEY_REFETCH_MIN_INTERVAL_MS, createKeySource, verifySsvQuery,
} = require(ROOT + '/server/src/ads/admobSsvVerifier');
const { extractSsvLogFields, SSV_LOG_VALUE_MAX } = require(ROOT + '/server/src/api/validators/adValidator');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};

function newKeyPair(keyId) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  return { keyId, privateKey, entry: { keyId, base64: publicKey.export({ type: 'spki', format: 'der' }).toString('base64') } };
}
const sign = (pair, content) => crypto.sign('sha256', Buffer.from(content, 'utf8'), { key: pair.privateKey, dsaEncoding: 'der' }).toString('base64url');
// ประกอบ query แบบที่ AdMob ส่ง: พารามิเตอร์ตามลำดับที่ให้ + &signature=…&key_id=…
function signedQuery(pair, pairs) {
  const content = pairs.map(([k, v]) => `${k}=${v}`).join('&');
  return `${content}&signature=${sign(pair, content)}&key_id=${pair.keyId}`;
}
function fakeKeySource(entries, clock = { t: 1_000_000 }) {
  let calls = 0;
  let list = entries;
  const source = createKeySource({ fetchKeys: async () => { calls += 1; if (list instanceof Error) throw list; return list; }, now: () => clock.t });
  return { source, clock, calls: () => calls, setList: (l) => { list = l; } };
}

const BASE = [['ad_network', '5450213213286189855'], ['ad_unit', '1234567890'], ['custom_data', 'abc123def456abc123def456'], ['reward_amount', '1'], ['reward_item', 'coin'], ['timestamp', '1700000000000'], ['transaction_id', 'tx-0001'], ['user_id', '42']];

(async () => {
  console.log('[1] ลายเซ็นถูก/ผิด');
  const k1 = newKeyPair(1111);
  const ks = fakeKeySource([k1.entry]);
  const good = signedQuery(k1, BASE);
  const r = await verifySsvQuery(good, ks.source);
  check('query ที่เซ็นถูก → valid · params มาจากส่วนที่ถูกเซ็น', r.valid && r.params.transaction_id === 'tx-0001' && r.params.custom_data === 'abc123def456abc123def456' && r.params.user_id === '42' && r.keyId === '1111', JSON.stringify(r));

  const tampered = good.replace('custom_data=abc123', 'custom_data=zzz123');
  check('แก้ค่าหนึ่งตัว → signature_mismatch', (await verifySsvQuery(tampered, ks.source)).reason === 'signature_mismatch');

  const [first, ...rest] = good.split('&');
  const reordered = [rest[0], first, ...rest.slice(1)].join('&');
  check('สลับลำดับพารามิเตอร์ที่เซ็น (ข้อความเดียวกันคนละลำดับ) → ไม่ผ่าน — ต้องตรวจตามลำดับที่ได้รับ ไม่ประกอบใหม่', (await verifySsvQuery(reordered, ks.source)).valid === false);

  const other = newKeyPair(1111);
  const forged = signedQuery(other, BASE); // คีย์คนละดอกแต่อ้าง key_id เดียวกัน
  check('เซ็นด้วยคีย์อื่นแต่อ้าง key_id ของ Google → signature_mismatch', (await verifySsvQuery(forged, ks.source)).reason === 'signature_mismatch');

  check('พารามิเตอร์ต่อท้ายหลัง key_id (ไม่ถูกเซ็น) → malformed_query ไม่ใช่ valid', (await verifySsvQuery(good + '&custom_data=evil', ks.source)).reason === 'malformed_query');
  check('key_id มาก่อน signature (ลำดับท้ายผิด) → malformed_query', (await verifySsvQuery(good.replace(/&signature=([^&]+)&key_id=(\d+)$/, '&key_id=$2&signature=$1'), ks.source)).reason === 'malformed_query');
  check('ไม่มี signature/key_id → malformed_query', (await verifySsvQuery(BASE.map(([k, v]) => `${k}=${v}`).join('&'), ks.source)).reason === 'malformed_query');
  check('query ว่าง / ไม่ใช่สตริง → ไม่ผ่านไม่ throw', (await verifySsvQuery('', ks.source)).valid === false && (await verifySsvQuery(undefined, ks.source)).valid === false);
  check('ชื่อพารามิเตอร์ซ้ำในส่วนที่เซ็น → malformed_query (กัน custom_data สองค่า)', (await verifySsvQuery(signedQuery(k1, [...BASE, ['custom_data', 'other']]), ks.source)).reason === 'malformed_query');
  check('key_id ที่ไม่ใช่ตัวเลข → malformed_query (ไม่เสียแรงไปหาคีย์)', (await verifySsvQuery(good.replace(/key_id=\d+$/, 'key_id=abc'), ks.source)).reason === 'malformed_query');
  const junkSigs = ['AAAA', '!!!!', 'A', Buffer.alloc(70, 1).toString('base64url')];
  let junkOk = true;
  for (const s of junkSigs) {
    const content = BASE.map(([k, v]) => `${k}=${v}`).join('&');
    const v = await verifySsvQuery(`${content}&signature=${s}&key_id=1111`, ks.source);
    if (v.valid) junkOk = false;
  }
  check('ลายเซ็นขยะ (สั้น/ไม่ใช่ base64/ไม่ใช่ DER) → ไม่ผ่านและไม่ throw', junkOk);
  check('query ยาวเกินเพดาน → ไม่ผ่านไม่ throw', (await verifySsvQuery('a=' + 'x'.repeat(5000) + '&signature=AAAA&key_id=1111', ks.source)).valid === false);

  console.log('[2] ค่าที่ percent-encoded — ตรวจกับ bytes ดิบ ไม่ใช่ค่าที่ถอดรหัสแล้ว');
  const enc = signedQuery(k1, [['custom_data', 'a%20b%2Bc'], ['transaction_id', 'tx-enc'], ['user_id', '7']]);
  const er = await verifySsvQuery(enc, ks.source);
  check('เซ็นบนข้อความที่ยัง encoded → valid · params ถอดรหัสแล้ว (custom_data = "a b+c")', er.valid && er.params.custom_data === 'a b+c', JSON.stringify(er));
  const reEncoded = enc.replace('a%20b%2Bc', 'a%20b%2bc'); // ตัวพิมพ์เล็กของ hex = bytes ต่างกัน = ต้องไม่ผ่าน (พิสูจน์ว่าไม่ได้ประกอบ query ใหม่)
  check('แก้แค่ตัวพิมพ์ของ %2B → %2b → ไม่ผ่าน (bytes ต่างกัน)', (await verifySsvQuery(reEncoded, ks.source)).valid === false);

  console.log('[3] key_id ที่ไม่รู้จัก · การแคช · การหมุนคีย์ (เอกสาร: แคชไม่เกิน 24 ชม.)');
  const k2 = newKeyPair(2222);
  const kx = fakeKeySource([k1.entry]);
  check('ดึงรายการครั้งแรกเมื่อแคชว่าง', (await verifySsvQuery(signedQuery(k1, BASE), kx.source)).valid && kx.calls() === 1);
  check('ครั้งถัดไปในเวลาไม่ถึงเพดาน → ใช้แคช ไม่ดึงซ้ำ', (await verifySsvQuery(signedQuery(k1, BASE), kx.source)).valid && kx.calls() === 1);
  const unknown = await verifySsvQuery(signedQuery(k2, BASE), kx.source);
  check('key_id ไม่รู้จักภายในช่วงกันถล่ม → unknown_key_id โดยไม่ยิงหา Google ซ้ำ', unknown.reason === 'unknown_key_id' && kx.calls() === 1, JSON.stringify(unknown) + kx.calls());
  kx.clock.t += UNKNOWN_KEY_REFETCH_MIN_INTERVAL_MS;
  kx.setList([k1.entry, k2.entry]); // Google หมุนคีย์: มีดอกใหม่
  check('พ้นช่วงกันถล่ม + key_id ใหม่ → ดึงรายการใหม่ แล้วผ่าน (รับมือการหมุนคีย์)', (await verifySsvQuery(signedQuery(k2, BASE), kx.source)).valid && kx.calls() === 2, String(kx.calls()));
  kx.clock.t += KEY_CACHE_MAX_AGE_MS;
  await verifySsvQuery(signedQuery(k1, BASE), kx.source);
  check('แคชอายุครบ 24 ชม. → ดึงใหม่เสมอ', kx.calls() === 3, String(kx.calls()));
  kx.clock.t += KEY_CACHE_MAX_AGE_MS;
  kx.setList([k2.entry]); // ดอกเก่าถูกถอด — ยังอยู่ในแคชได้จนครบ 24 ชม. (เอกสารอนุญาต) แล้วต้องหายไปหลังรีเฟรช
  check('คีย์ที่ถูกถอดออกจากรายการ → ไม่ผ่านหลังแคชหมดอายุแล้วรีเฟรช', (await verifySsvQuery(signedQuery(k1, BASE), kx.source)).reason === 'unknown_key_id');

  console.log('[4] ดึงคีย์ไม่ได้ = server ล้มจริง → โยน error (ไม่ใช่ "ลายเซ็นไม่ผ่าน")');
  const kf = fakeKeySource(new Error('network down'));
  let thrown = null;
  try { await verifySsvQuery(good, kf.source); } catch (e) { thrown = e; }
  check('fetch ล้ม → verifySsvQuery โยน error', thrown && /network down/.test(thrown.message), String(thrown));
  const kbad = fakeKeySource([{ keyId: 1111, base64: 'bm90LWEta2V5' }]);
  thrown = null;
  try { await verifySsvQuery(good, kbad.source); } catch (e) { thrown = e; }
  check('รายการคีย์พัง (DER ใช้ไม่ได้) → โยน error ไม่ผ่านแบบเงียบ', thrown !== null);

  console.log('[5] URL ของคีย์ตรึงในโค้ด (กัน SSRF)');
  check('VERIFIER_KEYS_URL เป็น https ของ gstatic.com', /^https:\/\/www\.gstatic\.com\/admob\/reward\/verifier-keys\.json$/.test(VERIFIER_KEYS_URL), VERIFIER_KEYS_URL);

  console.log('[6] extractSsvLogFields — ฟิลด์สำหรับบันทึก (AD-6 · จำกัดขนาด)');
  const lf = extractSsvLogFields('transaction_id=t1&key_id=9&custom_data=a%20b&ad_unit=u&transaction_id=second');
  check('อ่านสี่ฟิลด์ · ใช้ค่าแรกเมื่อซ้ำ · decode', lf.transactionId === 't1' && lf.keyId === '9' && lf.customData === 'a b' && lf.adUnit === 'u', JSON.stringify(lf));
  const big = extractSsvLogFields('custom_data=' + 'x'.repeat(10000));
  check(`ค่ายาวถูกตัดที่ ${SSV_LOG_VALUE_MAX} ตัว`, big.customData.length === SSV_LOG_VALUE_MAX, String(big.customData.length));
  check('%00 ถูกตัดทิ้ง (Postgres TEXT เก็บ NUL ไม่ได้)', !extractSsvLogFields('custom_data=a%00b').customData.includes('\u0000') && extractSsvLogFields('custom_data=a%00b').customData === 'ab');
  const bad = extractSsvLogFields('custom_data=%E0%A4%A&transaction_id');
  check('percent-encoding เสีย / ไม่มี = → ไม่ throw ได้ฟิลด์เท่าที่อ่านได้', bad.customData === '%E0%A4%A' && bad.transactionId === null, JSON.stringify(bad));
  const none = extractSsvLogFields('');
  check('query ว่าง → ทุกฟิลด์ null', Object.values(none).every((v) => v === null));
  check('ไม่ใช่สตริง → ทุกฟิลด์ null ไม่ throw', Object.values(extractSsvLogFields(undefined)).every((v) => v === null));

  console.log(`\nผ่าน ${pass} · ไม่ผ่าน ${fail}`);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
