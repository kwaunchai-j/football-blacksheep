import QuizRevealScreen from '../screens/QuizRevealScreen';
import { services } from '../servicesInstance';

export default function QuizRevealRoute() {
  return <QuizRevealScreen services={services} />;
}
