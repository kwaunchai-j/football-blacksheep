import { useEffect, useRef, useState } from 'react';
import { Image, type ImageProps } from 'react-native';

// react-native-web ไม่ส่ง header ของ source — โหลดด้วย fetch (แนบ header) แล้วให้ <Image> วาดจาก blob: URL
// ไม่มี header → ส่ง source ตามเดิม · โหลดไม่ได้ → onError เหมือนรูปเสีย
type Loaded = { uri: string; blobUrl: string };

export default function AuthImage({ source, onError, ...rest }: ImageProps) {
  const single = Array.isArray(source) ? source[0] : source;
  const remote = typeof single === 'object' && single !== null && 'uri' in single ? single : null;
  const uri = remote?.headers ? (remote.uri ?? null) : null;
  const headersKey = remote?.headers ? JSON.stringify(remote.headers) : '';
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const failed = useRef(onError);
  useEffect(() => {
    failed.current = onError;
  });

  useEffect(() => {
    if (!uri) return undefined;
    const controller = new AbortController();
    let blobUrl: string | null = null;
    fetch(uri, { headers: JSON.parse(headersKey) as Record<string, string>, signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (controller.signal.aborted) return;
        blobUrl = URL.createObjectURL(blob);
        setLoaded({ uri, blobUrl });
      })
      .catch(() => {
        if (!controller.signal.aborted) failed.current?.({ nativeEvent: { error: 'load failed' } } as never);
      });
    return () => {
      controller.abort();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      setLoaded(null); // ที่อยู่ blob เดิมถูกคืนแล้ว ห้ามนำกลับมาวาด
    };
  }, [uri, headersKey]);

  if (!uri) return <Image {...rest} source={source} onError={onError} />;
  if (!loaded || loaded.uri !== uri) return null;
  return <Image {...rest} source={{ uri: loaded.blobUrl }} onError={onError} />;
}
