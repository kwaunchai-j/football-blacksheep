import { useSyncExternalStore } from 'react';

import AgeScreen from '../screens/AgeScreen';
import { services } from '../servicesInstance';

export default function AgeRoute() {
  const { subscribe, get, answer } = services.age;
  const age = useSyncExternalStore(subscribe, get, get);
  return <AgeScreen age={age} onAnswer={answer} apiBaseUrl={services.apiBaseUrl} />;
}
