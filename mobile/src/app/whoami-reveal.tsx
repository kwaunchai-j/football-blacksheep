import WhoamiRevealScreen from '../screens/WhoamiRevealScreen';
import { services } from '../servicesInstance';

export default function WhoamiRevealRoute() {
  return <WhoamiRevealScreen services={services} />;
}
