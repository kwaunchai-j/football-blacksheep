import SetNameScreen from '../screens/SetNameScreen';
import { services } from '../servicesInstance';

export default function SetNameRoute() {
  return <SetNameScreen services={services} />;
}
