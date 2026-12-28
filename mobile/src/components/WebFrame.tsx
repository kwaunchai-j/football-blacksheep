import type { ReactNode } from 'react';

// กรอบหน้าเว็บ (จำกัดความกว้างบนจอคอม) — native ไม่ครอบอะไร · ดู WebFrame.web.tsx
export default function WebFrame({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
