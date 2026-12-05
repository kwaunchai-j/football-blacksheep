import QueueScreen from '../screens/QueueScreen';
import { services } from '../servicesInstance';

export default function QueueRoute() {
  return <QueueScreen services={services} />;
}
