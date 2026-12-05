// ตัวการ์ตูนนักเตะของหมวด (หน้าเลือกหมวด / กล่องปลดล็อค) — วาดจากค่าที่แอดมินตั้งต่อหมวด: สีเสื้อ/ขอบเสื้อ/ผิว/ผม + ทรงผม + เลขเสื้อ
// เป็นของตกแต่งล้วน ไม่กระทบกติกา · ทรงผมเป็นเส้นทาง SVG ตายตัวตาม enum ใน DB (hair_style)
const HAIR = {
  spiky: 'M23 33c0-12 7-19 17-19s17 7 17 19l-4-6-3 5-3-7-3 6-4-7-3 6-3-6-3 5z',
  short: 'M24 33c0-11 7-18 16-18s16 7 16 18c-4-6-10-8-16-8s-12 2-16 8z',
  afro: 'M21 35c-5-15 6-26 19-26s24 11 19 26c-2-6-6-9-9-9-3 3-7 3-10 1-3 2-7 2-10-1-3 0-7 3-9 9z',
  long: 'M23 38c0-13 7-21 17-21s17 8 17 21v9c-2-5-3-9-3-13-4-3-9-4-14-4s-10 1-14 4c0 4-1 8-3 13z',
  mohawk: 'M35 22c0-8 2-13 5-15 3 2 5 7 5 15-2-1-3-1-5-1s-3 0-5 1z',
};

export default function HeadsAvatar({ category, size = 84 }) {
  const { kitColor, trimColor, skinColor, hairColor, hairStyle, shirtNo } = category;
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden="true">
      <path d="M12 80c0-15 12-23 28-23s28 8 28 23z" fill={kitColor} />
      <path d="M33 57l7 7 7-7" fill="none" stroke={trimColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <text x="40" y="77" textAnchor="middle" fontFamily="Kanit, sans-serif" fontSize="10" fontWeight="700" fill={trimColor}>
        {shirtNo}
      </text>
      <rect x="35" y="47" width="10" height="11" rx="3" fill={skinColor} />
      <circle cx="24.5" cy="37" r="3.5" fill={skinColor} />
      <circle cx="55.5" cy="37" r="3.5" fill={skinColor} />
      <circle cx="40" cy="35" r="16" fill={skinColor} />
      <path d={HAIR[hairStyle] || HAIR.short} fill={hairColor} />
      <circle cx="34" cy="37" r="1.9" fill="#17181c" />
      <circle cx="46" cy="37" r="1.9" fill="#17181c" />
      <circle cx="30.5" cy="42" r="2.4" fill="#e8968c" opacity="0.45" />
      <circle cx="49.5" cy="42" r="2.4" fill="#e8968c" opacity="0.45" />
      <path d="M35 43c2.5 3 7.5 3 10 0" fill="none" stroke="#17181c" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
