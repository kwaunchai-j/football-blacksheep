// เว็บ: ขอ "ห้องแบบเว็บ" ที่รับคนได้มากกว่าห้องจากแอป (เพดานตัดสินที่ server — จอห้องใช้ค่า maxPlayers ที่ server ส่งมา) · ขั้นต่ำ 3 คนเท่าเดิม · คิวสุ่มไม่เกี่ยว
export const CREATE_ROOM_OPTIONS: { webRoom?: true } = { webRoom: true };
// ตัวเลขต้องตรงกับ server/src/game/constants.js (MIN_PLAYERS · MAX_PLAYERS_WEB) — มีเทสต์เทียบ
export const PLAYERS_LABEL: string = '3–30 คน';
/** สวิตช์ของ server ที่คุมการ์ด "ใครคือใคร" — แอปกับเว็บเปิดแยกกันได้ */
export const WHOAMI_FEATURE: 'whoami' | 'whoamiWeb' = 'whoamiWeb';
