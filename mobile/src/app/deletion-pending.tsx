import { useMemo, useSyncExternalStore } from 'react';

import { createDefaultDeletionActions } from '../auth/deletionInstance';
import { appleAdapter } from '../auth/loginInstance';
import { defaultCrypto } from '../auth/nativeProviders';
import AccountDisabledScreen from '../screens/AccountDisabledScreen';
import DeletionPendingScreen from '../screens/DeletionPendingScreen';
import { services } from '../servicesInstance';

// ด่านเดียวกันใช้กับสองสถานะที่ไม่มี token ใช้งาน: รอลบ และบัญชีถูกปิด (DL-13)
export default function DeletionPendingRoute() {
  const actions = useMemo(() => createDefaultDeletionActions(), []);
  const { subscribe, get } = services.deletion;
  const pending = useSyncExternalStore(subscribe, get, get);
  if (!pending) return null;
  if (pending.status === 'disabled') {
    return <AccountDisabledScreen account={pending} services={services} actions={actions} apple={appleAdapter} crypto={defaultCrypto} />;
  }
  return <DeletionPendingScreen pending={pending} actions={actions} apiBaseUrl={services.apiBaseUrl} />;
}
