// ตัวช่วยสร้างคิวรีรายการของหน้าแอดมิน (ค้นหา · กรอง · แบ่งหน้า) — ค่าจากผู้ใช้เข้า parameter เสมอ ไม่ต่อสตริง SQL

// คำค้นของผู้ใช้ → pattern ของ ILIKE แบบ "มีคำนี้อยู่" · % _ \ ในคำค้นเป็นตัวอักษรธรรมดา ไม่ใช่ wildcard
function likePattern(q) {
  return `%${String(q).replace(/[\\%_]/g, '\\$&')}%`;
}

// ใช้ $? ในส่วนของ SQL เป็นที่วางค่า: add('x', 'col = $?')
function filterBuilder() {
  const where = [];
  const params = [];
  const bind = (value) => {
    params.push(value);
    return `$${params.length}`;
  };
  return {
    params,
    add(value, sql) {
      where.push(sql.replace(/\$\?/g, bind(value)));
    },
    search(q, columns) {
      if (q) where.push(`(${columns.map((c) => `${c} ILIKE ${bind(likePattern(q))}`).join(' OR ')})`);
    },
    clause: () => (where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''),
    // limit = null → ไม่จำกัดจำนวน
    page: ({ limit, offset }) => `LIMIT ${bind(limit)} OFFSET ${bind(offset)}`,
  };
}

module.exports = { likePattern, filterBuilder };
