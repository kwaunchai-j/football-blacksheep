import WhoamiScreen from '../screens/WhoamiScreen';
import { services } from '../servicesInstance';

export default function WhoamiRoute() {
  return <WhoamiScreen services={services} />;
}
