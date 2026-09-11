import { useGameState } from '../GameContext';
import { colorForName, ON_SOLID, INK_SUBTLE, BG_BASE } from '../theme';
import { frameRingStyle, frameRingWidth } from '../frames';

// อวาตาร์ผู้เล่นหนึ่งตัว ใช้ร่วมกันทุกหน้าจอ — ห้องรอ, โหวต, ใครคือใคร, ตารางคะแนน, การ์ดโปรไฟล์
// เดิมแต่ละหน้าจอวาด <Avatar> ของ antd เองพร้อม colorForName ซ้ำๆ ทำให้เพิ่ม "กรอบ" ทีเดียวไม่ได้
//
// ลำดับการถอย เมื่อข้อมูลไม่ครบ (ตั้งใจให้ไม่มีทางแสดงเป็นช่องว่าง):
//   preset → อีโมจิที่ผู้ใช้เลือก
//   google + มี URL → รูปจากบัญชี Google (โหลดไม่ขึ้นก็ถอยไปตัวอักษรแรก ดู onError)
//   นอกนั้น → ตัวอักษรแรกของชื่อเล่น บนพื้นสีที่คงที่ต่อชื่อ (guest มาทางนี้เสมอ)
export default function PlayerAvatar({ name = '', avatar = null, size = 40, dimmed = false }) {
  const { frameAssets } = useGameState();

  const initial = String(name).trim().charAt(0).toUpperCase() || '?';
  const tint = dimmed ? INK_SUBTLE : colorForName(String(name));
  const frameCode = avatar?.frameCode || null;
  const assetUrl = frameCode ? frameAssets?.[frameCode] || null : null;
  const ring = assetUrl ? null : frameRingStyle(frameCode, size);

  /** @type {import('react').CSSProperties} */
  const face = {
    width: size,
    height: size,
    borderRadius: '50%',
    display: 'grid',
    placeItems: 'center',
    overflow: 'hidden',
    position: 'relative',
    flex: '0 0 auto',
    background: tint,
    color: ON_SOLID,
    fontWeight: 700,
    fontSize: Math.round(size * 0.42),
    lineHeight: 1,
    userSelect: 'none',
  };

  // สามทางที่แยกกันเด็ดขาด — เคยเขียนรวมกันแล้วตัวอักษรแรกโผล่ทับข้างอีโมจิของ preset (เห็นเป็น "ท🦊")
  const showPreset = !dimmed && avatar?.kind === 'preset' && Boolean(avatar.ref);
  const showPhoto = !dimmed && avatar?.kind === 'google' && Boolean(avatar.ref);

  if (showPreset) {
    // อีโมจิวาดด้วยฟอนต์ของเครื่องผู้ใช้ พื้นหลังจึงเป็นสีกลางไม่ใช่สีของชื่อ ไม่งั้นสีตีกับตัวอีโมจิเอง
    face.background = 'rgba(255,255,255,0.08)';
    face.fontSize = Math.round(size * 0.58);
  }

  // ช่องว่างสีเข้มคั่นระหว่างวงแหวนกับหน้าอวาตาร์ — จำเป็น ไม่ใช่ของประดับ:
  // สีพื้นของอวาตาร์สุ่มจากชื่อ (colorForName) จึงมีโอกาสใกล้เคียงสีกรอบ เช่นทองแดงบนพื้นน้ำตาลอ่อน
  // แล้วกรอบจะกลืนหายไปเลย (เห็นจริงตอนตรวจด้วยตา 2026-09-10) · box-shadow ไม่กินขนาดเหมือน border
  if (ring) face.boxShadow = `0 0 0 2px ${BG_BASE}`;

  const body = (
    <div style={face} title={name || undefined}>
      {showPreset ? (
        <span aria-hidden="true">{avatar.ref}</span>
      ) : showPhoto ? (
        <>
          {/* ตัวอักษรแรกวางซ้อนไว้ข้างหลังรูป เพื่อให้รูปที่โหลดไม่ขึ้น (onError ซ่อน <img>) ถอยมาที่นี่
              เองได้โดยไม่ต้องมี state — คอมโพเนนต์นี้ถูกวาดพร้อมกันได้เป็นสิบตัวในหน้าเดียว
              เฉพาะทางนี้เท่านั้นที่ซ้อน ทาง preset ห้ามซ้อนเพราะอีโมจิโหลดไม่พลาด */}
          <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>{initial}</span>
          <img
            src={avatar.ref}
            alt=""
            referrerPolicy="no-referrer"
            style={{ position: 'relative', width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        </>
      ) : (
        initial
      )}
    </div>
  );

  if (assetUrl) {
    const pad = frameRingWidth(size);
    return (
      <div style={{ position: 'relative', flex: '0 0 auto', width: size + pad * 2, height: size + pad * 2 }}>
        <div style={{ position: 'absolute', inset: pad }}>{body}</div>
        <img
          src={assetUrl}
          alt=""
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
      </div>
    );
  }

  if (!ring) return body;
  return <div style={{ ...ring, display: 'inline-flex', background: ring.background || BG_BASE }}>{body}</div>;
}
