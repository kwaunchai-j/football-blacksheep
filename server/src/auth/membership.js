const { ForbiddenError } = require('../shared/errors');

// "เป็นสมาชิก" ตัดสินที่นี่ที่เดียว (design.md GA-4 · D-7 · R-16 · plan.md T-1402 · security.md #24)
//
// ตั้งแต่ 0002_mobile_app **guest เป็นแถวใน users** จึงมี userId/req.user เหมือนสมาชิก — การเช็กแค่ "มี userId/req.user"
// = ปล่อย guest ผ่านเงียบ ๆ · ด่านสิทธิ์ทุกด่านต้องเรียกฟังก์ชันของไฟล์นี้
//
// **ปิดเมื่อสงสัย (fail-closed)**: ถามว่า "เป็น member ใช่ไหม" ไม่ใช่ "ไม่ใช่ guest" — แถวที่ไม่มี/ค่าแปลก (undefined · null ·
// ค่าใหม่ในอนาคต) ถูกปฏิเสธ ไม่ใช่ได้สิทธิ์สมาชิกโดยบังเอิญ
// ค่าที่ใช้ตัดสินต้องมาจากแถว users ในฐาน (req.user / socket.data.user มาจากฐาน) ไม่ใช่จาก claim ใน token (MA-4)
//
// guest ทำได้ตาม GA-4 (ห้ามเรียกด่านนี้): สร้าง/เข้าห้อง · rewarded · ห้อง Hard แบบจ่ายครั้งละ · คิว standard · รายงาน · ดูตารางคะแนน
// · สินค้าที่ item_catalog.guest_allowed = true (IT-8)

/** @param {{ account_kind?: string | null } | null | undefined} user แถวจากฐาน */
function isMember(user) {
  return Boolean(user) && user.account_kind === 'member';
}

/** โยน 403 ถ้าไม่ใช่สมาชิก (REST) · socket ใช้ isMember แล้วโยน GameError ของตัวเอง */
function requireMember(user, message = 'ต้องเป็นสมาชิกจึงจะทำสิ่งนี้ได้') {
  if (!isMember(user)) throw new ForbiddenError(message);
}

module.exports = { isMember, requireMember };
