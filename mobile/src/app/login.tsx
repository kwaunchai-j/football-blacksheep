import { useMemo, useSyncExternalStore } from 'react';

import { appleAdapter, createDefaultLoginActions, googleAdapter } from '../auth/loginInstance';
import LoginScreen from '../screens/LoginScreen';
import { services } from '../servicesInstance';

// ข้อความเดียวกับที่ server ตอบตอน login บัญชีที่ปิด (GA-12) — ใช้ตอนถูกเด้งระหว่างใช้ (review.md #137)
const END_REASON_MESSAGE = { account_disabled: 'บัญชีนี้ถูกปิดการใช้งาน' } as const;

export default function LoginRoute() {
  const actions = useMemo(() => createDefaultLoginActions(), []);
  const { subscribe, endReason, clearEndReason } = services.session;
  const reason = useSyncExternalStore(subscribe, endReason, endReason);
  return (
    <LoginScreen
      actions={actions}
      googleConfigured={googleAdapter.configured}
      apple={appleAdapter}
      notice={reason ? END_REASON_MESSAGE[reason] : null}
      onDismissNotice={clearEndReason}
      apiBaseUrl={services.apiBaseUrl}
    />
  );
}
