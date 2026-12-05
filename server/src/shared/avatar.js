// รูปแบบเดียวของ "อวาตาร์ที่ส่งออกไปนอก server" ใช้ร่วมกันทั้ง REST และ socket
// client มีคอมโพเนนต์เดียวที่วาดมัน (<PlayerAvatar>) จึงต้องได้รูปทรงเดียวกันจากทุกทาง
//
// มี 2 แบบเท่านั้น (design.md AV-1 · requirement.md F-5 เคาะ 2026-09-12):
//   letter = ตัวอักษรแรกของชื่อบนพื้นสี (ค่าตั้งต้น · ref เป็น null)
//   preset = อีโมจิจากลิสต์ที่ระบบกำหนด (ref = อีโมจิ)
// null = ไม่มีข้อมูลอวาตาร์เลย (guest ที่ไม่มีบัญชี) — client วาดตัวอักษรแรกของชื่อ guest (AV-4)
// ไม่มีรูปจากบัญชี Google ที่จุดใดในระบบอีก (AV-2) — คอลัมน์ google_picture ถูกถอดแล้ว
function publicAvatar(user) {
  if (!user) return null;
  const kind = user.avatar_kind || 'letter';
  return {
    kind,
    ref: kind === 'preset' ? user.avatar_ref || null : null,
    frameCode: user.equipped_frame_code || null,
  };
}

module.exports = { publicAvatar };
