import HeadsUpScreen from '../screens/HeadsUpScreen';
import { services } from '../servicesInstance';

export default function HeadsUpRoute() {
  return <HeadsUpScreen services={services} />;
}
