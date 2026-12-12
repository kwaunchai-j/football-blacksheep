// การแปลงระดับของคลังคำตอนอ่าน — ที่เดียว (design.md §2.16 (ข) · R-26)
//
// ฐานมี "ยาก" สองรูป: 'ยาก' และ 'กลาง' (แถวเดิม — ไม่ถูกแปลง · CHECK/DEFAULT ของฐานไม่เปลี่ยน)
// ทุกคิวรีของ `entities` ที่ส่งระดับออกไป กรอง สุ่ม หรือนับตามระดับ ต้องผ่านตัวนี้ ห้ามอ่าน `difficulty` ดิบ
//   · ส่งออก:  SELECT ${readDifficulty('e.difficulty')} AS difficulty
//   · กรอง/สุ่ม/นับ:  WHERE ${readDifficulty('e.difficulty')} = $1   (ระดับ 'ยาก' จึงรวมแถว 'กลาง' · 'ง่าย' ได้เฉพาะ 'ง่าย')
// ไม่ใช้กับ `quiz_questions` (คง 3 ระดับ ไม่มีการแปลง)

/** @param {string} column ชื่อคอลัมน์ที่อ้างถึง `entities.difficulty` (เช่น 'e.difficulty') */
function readDifficulty(column) {
  return `(CASE WHEN ${column} = 'กลาง' THEN 'ยาก' ELSE ${column} END)`;
}

// ระดับของคู่คำ = 'ยาก' ถ้าคำใดคำหนึ่งเป็น 'ยาก' หรือ 'กลาง' · นอกนั้น 'ง่าย' (§2.16) — ใช้กรอง/สุ่ม/นับคู่ (ไม่ได้เก็บในฐาน)
/** @param {string} columnA @param {string} columnB */
function pairDifficulty(columnA, columnB) {
  return `(CASE WHEN ${readDifficulty(columnA)} = 'ยาก' OR ${readDifficulty(columnB)} = 'ยาก' THEN 'ยาก' ELSE 'ง่าย' END)`;
}

module.exports = { readDifficulty, pairDifficulty };
