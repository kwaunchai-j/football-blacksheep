import ResultScreen from '../screens/ResultScreen';
import { services } from '../servicesInstance';

export default function ResultRoute() {
  return <ResultScreen services={services} />;
}
