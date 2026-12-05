import { useSyncExternalStore } from 'react';

import type { UserState, UserStore } from './userStore';

export function useUserState(store: UserStore): UserState {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
