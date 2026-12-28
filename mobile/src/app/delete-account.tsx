import { useRouter } from 'expo-router';
import { useMemo } from 'react';

import { createDefaultDeletionActions } from '../auth/deletionInstance';
import { appleAdapter } from '../auth/loginInstance';
import { defaultCrypto } from '../auth/nativeProviders';
import DeleteAccountScreen from '../screens/DeleteAccountScreen';
import { services } from '../servicesInstance';

export default function DeleteAccountRoute() {
  const router = useRouter();
  const actions = useMemo(() => createDefaultDeletionActions(), []);
  return (
    <DeleteAccountScreen
      services={services}
      actions={actions}
      apple={appleAdapter}
      crypto={defaultCrypto}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
    />
  );
}
