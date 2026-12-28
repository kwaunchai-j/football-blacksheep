import type { ReactNode } from 'react';

// บนแอป จอเป็นความกว้างมือถืออยู่แล้ว — เว็บใช้ PhoneColumn.web.tsx
export default function PhoneColumn({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
