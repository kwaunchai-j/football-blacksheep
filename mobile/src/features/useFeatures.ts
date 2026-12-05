import { useSyncExternalStore } from 'react';

import type { FeatureKey } from '../api/appConfig';
import type { FeatureState, FeatureStore } from './featureStore';

// อ่านโหมดปล่อยเป็น React state — จอทุกจอถามผ่านที่นี่ ไม่ฝังค่าเอง (RM-8)
export function useFeatures(store: FeatureStore): FeatureState {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

export function useFeature(store: FeatureStore, key: FeatureKey): boolean {
  return useFeatures(store).features[key];
}
