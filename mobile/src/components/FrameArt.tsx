import { useEffect, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, View, type ViewStyle } from 'react-native';

import { ART_BOX, FRAME_ART, MOTIONS, type ArtLayer, type FrameArtCode, type Motion, type Track } from '../config/frameArt';
import { useReduceMotion } from '../useReduceMotion';

// วาดกรอบแบบภาพ (config/frameArt.ts) — สี่เหลี่ยม `size` จุดกลางตรงกับหน้าอวาตาร์ · เป็นของตกแต่ง ไม่รับการแตะ ไม่อ่านออกเสียง
// ขยับเฉพาะ animated และเครื่องไม่ได้เปิด "ลดการเคลื่อนไหว" (MA-17) นอกนั้นเป็นภาพนิ่งภาพเดียว
// ใช้ Animated + native driver ล้วน (ขยับภาพที่วาดไว้แล้ว ไม่วาดใหม่ทุกเฟรม) ไม่เพิ่ม native package
export default function FrameArt({ code, size, animated }: { code: FrameArtCode; size: number; animated: boolean }) {
  const reduceMotion = useReduceMotion();
  const moving = animated && !reduceMotion;
  return (
    <View
      testID={moving ? 'frame-art-moving' : 'frame-art-still'}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
    >
      {moving ? <MovingArt key={`${code}:${size}`} code={code} size={size} /> : <StillArt code={code} size={size} large={animated} />}
    </View>
  );
}

function StillArt({ code, size, large }: { code: FrameArtCode; size: number; large: boolean }) {
  const k = size / ART_BOX;
  const p = large ? FRAME_ART[code].still : FRAME_ART[code].stillSmall;
  return <Image source={p.src} fadeDuration={0} style={[styles.piece, { left: p.x * k, top: p.y * k, width: p.w * k, height: p.h * k }]} />;
}

type Built = { layer: ArtLayer; style: object };

// นาฬิกาหนึ่งตัวต่อความยาวรอบ — ชิ้นที่รอบเท่ากันใช้ร่วมกันแล้วเหลื่อมด้วย phase
function buildScene(code: FrameArtCode, k: number): { clocks: { period: number; value: Animated.Value }[]; items: Built[] } {
  const clocks = new Map<number, Animated.Value>();
  const items = FRAME_ART[code].layers.map((layer): Built => {
    if (!layer.motion || !layer.period) return { layer, style: {} };
    let clock = clocks.get(layer.period);
    if (!clock) {
      clock = new Animated.Value(0);
      clocks.set(layer.period, clock);
    }
    const t = Animated.modulo(Animated.add(clock, layer.phase ?? 0), 1);
    return { layer, style: motionStyle(MOTIONS[layer.motion], t, k) };
  });
  return { clocks: Array.from(clocks, ([period, value]) => ({ period, value })), items };
}

function motionStyle(m: Motion, t: Animated.AnimatedModulo, k: number): object {
  const num = (track: Track, mul = 1) => t.interpolate({ inputRange: [...track[0]], outputRange: track[1].map((v) => v * mul) });
  const transform: object[] = [];
  if (m.x) transform.push({ translateX: num(m.x, k) });
  if (m.y) transform.push({ translateY: num(m.y, k) });
  if (m.rotate) transform.push({ rotate: t.interpolate({ inputRange: [...m.rotate[0]], outputRange: m.rotate[1].map((v) => `${v}deg`) }) });
  if (m.scale) transform.push({ scale: num(m.scale) });
  return { ...(m.opacity ? { opacity: num(m.opacity) } : null), ...(transform.length ? { transform } : null) };
}

function MovingArt({ code, size }: { code: FrameArtCode; size: number }) {
  const k = size / ART_BOX;
  const [scene] = useState(() => buildScene(code, k));

  useEffect(() => {
    const loops = scene.clocks.map(({ period, value }) =>
      Animated.loop(Animated.timing(value, { toValue: 1, duration: period, easing: Easing.linear, useNativeDriver: true, isInteraction: false })),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [scene]);

  return (
    <>
      {scene.items.map(({ layer, style }) => {
        const { piece, window: win } = layer;
        if (win) {
          const d = win.r * 2 * k;
          return (
            <View
              key={layer.id}
              style={[styles.window, { left: (win.cx - win.r) * k, top: (win.cy - win.r) * k, width: d, height: d, borderRadius: d / 2, transform: [{ rotate: `${win.tilt}deg` }] }]}
            >
              <Animated.View style={[box(piece.x - ART_BOX / 2 + win.r, piece.y - ART_BOX / 2 + win.r, piece.w, piece.h, k), style]}>
                <Image source={piece.src} fadeDuration={0} style={styles.fill} />
              </Animated.View>
            </View>
          );
        }
        const [ox, oy] = layer.origin ?? [ART_BOX / 2, ART_BOX / 2];
        const [dx, dy] = layer.at ?? [0, 0];
        const zoom = layer.zoom ?? 1;
        // ย่อ/ขยายรอบจุดหมุนก่อน แล้วเลื่อน — จุดหมุนในกล่องของชิ้นจึงคูณ zoom ด้วย
        const x = ox + (piece.x - ox) * zoom + dx;
        const y = oy + (piece.y - oy) * zoom + dy;
        const origin: ViewStyle = { transformOrigin: [(ox - piece.x) * zoom * k, (oy - piece.y) * zoom * k, 0] };
        return (
          <Animated.View key={layer.id} style={[box(x, y, piece.w * zoom, piece.h * zoom, k), origin, style]}>
            <Image source={piece.src} fadeDuration={0} style={[styles.fill, layer.flip && styles.flip]} />
          </Animated.View>
        );
      })}
    </>
  );
}

const box = (x: number, y: number, w: number, h: number, k: number): ViewStyle => ({ position: 'absolute', left: x * k, top: y * k, width: w * k, height: h * k });

const styles = StyleSheet.create({
  piece: { position: 'absolute' },
  window: { position: 'absolute', overflow: 'hidden' },
  fill: { width: '100%', height: '100%' },
  flip: { transform: [{ scaleX: -1 }] },
});
