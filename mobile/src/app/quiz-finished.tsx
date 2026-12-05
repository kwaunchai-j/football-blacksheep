import QuizFinishedScreen from '../screens/QuizFinishedScreen';
import { services } from '../servicesInstance';

export default function QuizFinishedRoute() {
  return <QuizFinishedScreen services={services} />;
}
