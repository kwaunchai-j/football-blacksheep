// ค่าที่ต่างกันระหว่างแอปกับเว็บตอนสร้างห้อง — เว็บใช้ roomOptions.web.ts
/** ห้องที่สร้างจากแอปมีเพดาน 12 คนตามเดิม (server ใช้ค่าตั้งต้นเมื่อไม่ส่ง) */
export const CREATE_ROOM_OPTIONS: { webRoom?: true } = {};
export const PLAYERS_LABEL: string = '3–12 คน';
/** สวิตช์ของ server ที่คุมการ์ด "ใครคือใคร" — แอปกับเว็บเปิดแยกกันได้ */
export const WHOAMI_FEATURE: 'whoami' | 'whoamiWeb' = 'whoami';
