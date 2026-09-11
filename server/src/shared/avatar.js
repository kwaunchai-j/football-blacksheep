// รูปแบบเดียวของ "อวาตาร์ที่ส่งออกไปนอก server" ใช้ร่วมกันทั้ง REST และ socket
// client มีคอมโพเนนต์เดียวที่วาดมัน (<PlayerAvatar>) จึงต้องได้รูปทรงเดียวกันจากทุกทาง
//
// null = ไม่มีข้อมูลอวาตาร์เลย (guest ที่ไม่มีบัญชี) — client ถอยไปวาดตัวอักษรแรกของชื่อเล่น
// kind 'google' + ref null = บัญชีที่ Google ไม่ได้ให้รูปมา ก็ถอยไปตัวอักษรแรกเหมือนกัน
//
// `ref` ที่ส่งออกไปคือ "รูปที่กำลังแสดงอยู่" ซึ่งมาจากคนละคอลัมน์ตาม kind — client ไม่ต้องรู้ว่า
// ฐานข้อมูลเก็บสองที่ และการสลับ kind ไปมาก็ไม่ทำให้ค่าฝั่งใดฝั่งหนึ่งหาย (ดู QA #17)
function publicAvatar(user) {
  if (!user) return null;
  const kind = user.avatar_kind || 'google';
  return {
    kind,
    ref: (kind === 'google' ? user.google_picture : user.avatar_ref) || null,
    frameCode: user.equipped_frame_code || null,
  };
}

module.exports = { publicAvatar };
