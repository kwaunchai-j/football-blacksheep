import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { deliverCredential, fetchGoogleSignInEnabled, loadGsi, type GsiApi } from '../auth/webGoogle';
import { appConfig } from '../config/env';
import { useTheme } from '../useTheme';
import type { GoogleButtonProps } from './GoogleButton';

// ปุ่ม Google บนเว็บ = ปุ่มที่ Google Identity Services วาดเอง (หน้าตาตามคู่มือแบรนด์ของ Google)
// ยังไม่ได้เปิดที่ server / ไม่มี client ID / โหลดสคริปต์ไม่ได้ → ไม่วาดอะไรเลย (ไม่ให้กดแล้ว error)
const BUTTON_MAX_WIDTH = 400; // เพดานความกว้างของ renderButton

export default function GoogleButton({ onPress, disabled = false, busy = false, testID }: GoogleButtonProps) {
  const { name, colors } = useTheme();
  const clientId = appConfig.googleWebClientId;
  const [api, setApi] = useState<GsiApi | null>(null);
  const [width, setWidth] = useState(0);
  const host = useRef<ComponentRef<typeof View>>(null);
  const press = useRef(onPress);
  useEffect(() => {
    press.current = onPress;
  });

  useEffect(() => {
    if (!clientId) return undefined;
    let cancelled = false;
    void fetchGoogleSignInEnabled().then(async (enabled) => {
      if (!enabled || cancelled) return;
      const loaded = await loadGsi();
      if (!loaded || cancelled) return;
      loaded.initialize({
        client_id: clientId,
        callback: ({ credential }) => {
          if (!credential) return;
          deliverCredential(credential);
          press.current();
        },
      });
      setApi(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  useEffect(() => {
    if (!api || !host.current || !width) return;
    api.renderButton(host.current, {
      type: 'standard',
      theme: name === 'dark' ? 'filled_black' : 'outline',
      size: 'large',
      shape: 'rectangular',
      text: 'signin_with',
      locale: 'th',
      width: Math.min(BUTTON_MAX_WIDTH, Math.floor(width)),
    });
  }, [api, name, width]);

  if (!api) return null;
  return (
    <View testID={testID} style={styles.box} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View ref={host} pointerEvents={disabled || busy ? 'none' : 'auto'} style={[styles.host, (disabled || busy) && styles.inactive]} />
      {busy ? <ActivityIndicator color={colors.ink} style={StyleSheet.absoluteFill} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { minHeight: 44, justifyContent: 'center' },
  host: { alignItems: 'center' },
  inactive: { opacity: 0.4 },
});
