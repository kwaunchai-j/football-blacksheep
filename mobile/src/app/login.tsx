import { useMemo } from 'react';

import { appleAdapter, createDefaultLoginActions, googleAdapter } from '../auth/loginInstance';
import LoginScreen from '../screens/LoginScreen';

export default function LoginRoute() {
  const actions = useMemo(() => createDefaultLoginActions(), []);
  return <LoginScreen actions={actions} googleConfigured={googleAdapter.configured} apple={appleAdapter} />;
}
