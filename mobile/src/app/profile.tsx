import ProfileScreen from '../screens/ProfileScreen';
import { services } from '../servicesInstance';

export default function ProfileRoute() {
  return <ProfileScreen services={services} />;
}
