import VotingScreen from '../screens/VotingScreen';
import { services } from '../servicesInstance';

export default function VotingRoute() {
  return <VotingScreen services={services} />;
}
