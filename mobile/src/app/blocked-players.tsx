import { useRouter } from 'expo-router';

import BlockedPlayersScreen from '../screens/BlockedPlayersScreen';
import { services } from '../servicesInstance';

export default function BlockedPlayersRoute() {
  const router = useRouter();
  return <BlockedPlayersScreen services={services} onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} />;
}
