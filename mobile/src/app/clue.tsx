import ClueScreen from '../screens/ClueScreen';
import { services } from '../servicesInstance';

export default function ClueRoute() {
  return <ClueScreen services={services} />;
}
