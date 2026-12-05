import HomeScreen from '../screens/HomeScreen';
import { services } from '../servicesInstance';

export default function HomeRoute() {
  return <HomeScreen services={services} />;
}
