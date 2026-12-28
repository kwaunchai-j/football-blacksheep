// เว็บ: เบราว์เซอร์บอกสถานะออนไลน์ได้ — จอที่ต้องใช้เน็ตปิดปุ่มและบอกเหตุ (F-18)
import { useSyncExternalStore } from 'react';

function subscribe(listener: () => void) {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}

export const useOnline = (): boolean => useSyncExternalStore(subscribe, () => window.navigator.onLine !== false, () => true);
