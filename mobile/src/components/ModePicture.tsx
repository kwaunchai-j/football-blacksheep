import Svg, { Circle, Ellipse, G, Path, Rect, Text as SvgText } from 'react-native-svg';

import { SHEEP_COLORS } from '../theme';
import { useTheme } from '../useTheme';

// ภาพประจำโหมดของหน้าแรก (UX-29 · UX-50) — วาดด้วย react-native-svg ตามร่าง `pic()` ใน redesign-v2.html · ตกแต่งอย่างเดียว screen reader ข้าม
// สีจาก token: ปกติ p1=ink p2=primary p3=bg · บนการ์ดที่เลือก (พื้น primary) p1=onPrimary p2=ink p3=primary · แกะใช้สีตายตัว (ดำ/ขาวคือความหมายของเกม)
export type ModePictureKind = 'sheep' | 'question' | 'forehead' | 'circle';

const VIEWBOX: Record<ModePictureKind, [number, number, number, number]> = {
  sheep: [4, 24, 154, 88],
  question: [0, 0, 160, 110],
  forehead: [0, 0, 160, 110],
  circle: [0, 0, 160, 110],
};

const WOOL: readonly (readonly [number, number, number])[] = [
  [-14, 0, 12],
  [-3, -9, 13],
  [11, -7, 12],
  [18, 4, 11],
  [5, 9, 13],
  [-10, 8, 11],
];

function Sheep({ x, y, k, black, flip }: { x: number; y: number; k: number; black: boolean; flip: boolean }) {
  const f = black ? SHEEP_COLORS.black : SHEEP_COLORS.white;
  const l = black ? SHEEP_COLORS.white : SHEEP_COLORS.black;
  return (
    <G transform={`translate(${x} ${y}) scale(${flip ? -k : k} ${k})`}>
      {[-12, 7].map((lx) => (
        <Rect key={lx} x={lx} y={12} width={6} height={18} fill={f} stroke={l} strokeWidth={2} />
      ))}
      {WOOL.map((c, i) => (
        <Circle key={`o${i}`} cx={c[0]} cy={c[1]} r={c[2]} fill={l} stroke={l} strokeWidth={5} />
      ))}
      {WOOL.map((c, i) => (
        <Circle key={`i${i}`} cx={c[0]} cy={c[1]} r={c[2]} fill={f} />
      ))}
      <Ellipse cx={-34} cy={-9} rx={8} ry={4} transform="rotate(-24 -34 -9)" fill={f} stroke={l} strokeWidth={2} />
      <Ellipse cx={-24} cy={0} rx={10} ry={13} fill={f} stroke={l} strokeWidth={2.5} />
      <Ellipse cx={-15} cy={-10} rx={8} ry={4} transform="rotate(24 -15 -10)" fill={f} stroke={l} strokeWidth={2} />
      <Circle cx={-28} cy={-3} r={2.4} fill={l} />
      <Circle cx={-20} cy={-3} r={2.4} fill={l} />
    </G>
  );
}

export default function ModePicture({ kind, selected, width }: { kind: ModePictureKind; selected: boolean; width: number }) {
  const { colors: c, fonts } = useTheme();
  const p1 = selected ? c.onPrimary : c.ink;
  const p2 = selected ? c.ink : c.primary;
  const p3 = selected ? c.primary : c.bg;
  const vb = VIEWBOX[kind];
  const q = (x: number, y: number, size: number, deg: number, fill: string) => (
    <SvgText key={`${x}-${y}`} x={x} y={y} textAnchor="middle" transform={`rotate(${deg} ${x} ${y})`} fill={fill} fontFamily={fonts.displayBold} fontSize={size}>
      ?
    </SvgText>
  );
  return (
    <Svg width={width} height={Math.round((width * vb[3]) / vb[2])} viewBox={vb.join(' ')} accessible={false} importantForAccessibility="no-hide-descendants">
      {kind === 'sheep' ? (
        <>
          <Sheep x={30} y={52} k={0.72} black={false} flip={false} />
          <Sheep x={132} y={52} k={0.72} black={false} flip />
          <Sheep x={86} y={68} k={1.3} black flip={false} />
        </>
      ) : kind === 'question' ? (
        <>
          {q(36, 88, 72, -14, p1)}
          {q(128, 82, 64, 14, p1)}
          {q(82, 92, 108, 0, p2)}
        </>
      ) : kind === 'circle' ? (
        <>
          {[34, 126].map((x) => (
            <G key={x}>
              <Path d={`M${x - 30} 108c1-20 12-29 30-29s29 9 30 29z`} fill={p1} />
              <Circle cx={x} cy={58} r={18} fill={p1} />
            </G>
          ))}
          <Path d="M44 108c2-24 14-34 36-34s34 10 36 34z" fill={p2} />
          <Circle cx={80} cy={48} r={24} fill={p2} />
          <SvgText x={80} y={59} textAnchor="middle" fill={p3} fontFamily={fonts.displayBold} fontSize={32}>
            ?
          </SvgText>
        </>
      ) : (
        <>
          <Path d="M30 108c2-24 22-34 50-34s48 10 50 34z" fill={p1} />
          <Circle cx={80} cy={48} r={30} fill={p1} />
          <G transform="rotate(-7 80 24)">
            <Rect x={55} y={4} width={50} height={38} fill={p2} />
            <SvgText x={80} y={34} textAnchor="middle" fill={p3} fontFamily={fonts.displayBold} fontSize={32}>
              ?
            </SvgText>
          </G>
        </>
      )}
    </Svg>
  );
}
