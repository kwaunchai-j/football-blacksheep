import LobbyScreen from '../screens/LobbyScreen';
import { services } from '../servicesInstance';

export default function LobbyRoute() {
  return <LobbyScreen services={services} />;
}
