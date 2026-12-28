const { env } = require('../config/env');

// หน้านโยบายและหน้าขอลบเปิดได้ต่อเมื่อมีชื่อผู้พัฒนาและอีเมลติดต่อจริง (design.md PP-1) — ไม่มีค่าตั้งต้นที่แต่งขึ้น
const isPublicPagesReady = () => Boolean(env.privacy.developerName && env.privacy.contactEmail);

module.exports = { isPublicPagesReady };
