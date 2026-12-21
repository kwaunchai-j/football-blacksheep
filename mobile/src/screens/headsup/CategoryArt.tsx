import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { ClipPath, Defs, G, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';

import type { HeadsCategory, ShirtStyle } from '../../game/headsup';
import { ART_LIGHT, AVATAR_INK, contrastRatio, mixHex, type Theme } from '../../theme';
import { useTheme } from '../../useTheme';

// รูปเริ่มต้นของหมวด (เมื่อเจ้าของแอปไม่ได้ใส่รูปเอง): เสื้อบอล 8 ลาย ผู้ใช้ขอ 2026-12-19
// สีและเลขมาจากข้อมูลหมวด · ลายเลือกใน server/images/headsup/shirts.json · ลายทั่วไป ไม่มีตราสโมสรหรือสปอนเซอร์
const LINE = 3.2;

const BODY = 'M62 52 Q80 68 98 52 L120 60 L112 92 L114 150 Q80 157 46 150 L48 92 L40 60Z';
const SLEEVE_L = 'M41 59.5 L13 88 L34 106 L48 92Z';
const SLEEVE_R = 'M119 59.5 L147 88 L126 106 L112 92Z';
const CUFF_L = 'M13 88 L34 106 L38.5 101.5 L18 83Z';
const CUFF_R = 'M147 88 L126 106 L121.5 101.5 L142 83Z';

/** สีของภาพ: เสื้อ = สีเสื้อของหมวด · พื้น = สีเดียวกันที่อ่อนลง (เสื้อขาว/ดำใช้สีขอบแทน ไม่งั้นพื้นเป็นเทาหม่น) */
export function artColors(c: Pick<HeadsCategory, 'kitColor' | 'trimColor'>, colors: Pick<Theme['colors'], 'pitch' | 'primary'>) {
  const kit = c.kitColor ?? colors.pitch;
  const trim = c.trimColor ?? colors.primary;
  const colorless = contrastRatio(kit, ART_LIGHT) < 1.35 || contrastRatio(kit, AVATAR_INK) < 1.35;
  return { kit, trim, bg: mixHex(colorless ? trim : kit, ART_LIGHT, 0.45) };
}

function pattern(shirt: ShirtStyle, trim: string): ReactNode {
  switch (shirt) {
    case 'stripes':
      return [52, 74, 96].map((x) => <Rect key={x} x={x} y={40} width={12} height={120} fill={trim} />);
    case 'hoops':
      return [72, 98, 124].map((y) => <Rect key={y} x={30} y={y} width={100} height={13} fill={trim} />);
    case 'halves':
      return <Rect x={80} y={40} width={50} height={120} fill={trim} />;
    case 'band':
      return <Rect x={66} y={40} width={28} height={120} fill={trim} />;
    case 'sash':
      return <Polygon points="36,60 56,50 124,136 124,160 108,158" fill={trim} />;
    case 'checks':
      return Array.from({ length: 35 }, (_, i) => i)
        .filter((i) => i % 2 === 0)
        .map((i) => <Rect key={i} x={40 + (i % 5) * 16} y={46 + Math.floor(i / 5) * 16} width={16} height={16} fill={trim} />);
    default:
      return null; // plain · sleeves (สีต่างอยู่ที่แขน)
  }
}

export default function CategoryArt({ category: c }: { category: HeadsCategory }) {
  const { colors } = useTheme();
  const { kit, trim, bg } = artColors(c, colors);
  const stripe = mixHex(bg, ART_LIGHT, 0.22);
  const rightSleeve = c.shirt === 'sleeves' || c.shirt === 'halves' ? trim : kit;
  const leftSleeve = c.shirt === 'sleeves' ? trim : kit;
  const number = { x: 80, y: 127, textAnchor: 'middle' as const, fontFamily: 'ChakraPetch-Bold', fontSize: 44 };
  return (
    <View
      testID={`headsup-shirt-${c.code}-${c.shirt}`}
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: bg }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width="100%" height="100%" viewBox="0 0 160 160" preserveAspectRatio="xMidYMax slice">
        <Defs>
          <ClipPath id="body">
            <Path d={BODY} />
          </ClipPath>
        </Defs>
        {/* แถบเอียง 10° แบบเดียวกับปุ่มของแอป */}
        <Polygon points="34,-10 74,-10 44,170 4,170" fill={stripe} />
        <Polygon points="122,-10 176,-10 146,170 92,170" fill={stripe} />

        <Path d={SLEEVE_L} fill={leftSleeve} />
        <Path d={SLEEVE_R} fill={rightSleeve} />
        <Path d={CUFF_L} fill={leftSleeve === trim ? kit : trim} />
        <Path d={CUFF_R} fill={rightSleeve === trim ? kit : trim} />
        <Path d={BODY} fill={kit} />
        <G clipPath="url(#body)">{pattern(c.shirt, trim)}</G>

        <G fill="none" stroke={AVATAR_INK} strokeWidth={LINE} strokeLinejoin="round" strokeLinecap="round">
          <Path d={SLEEVE_L} />
          <Path d={SLEEVE_R} />
          <Path d="M18 83 L38.5 101.5 M142 83 L121.5 101.5" strokeWidth={2} />
          <Path d={BODY} />
          <Path d="M62 52 Q80 68 98 52" strokeWidth={9} />
          <Path d="M62 52 Q80 68 98 52" stroke={trim} strokeWidth={3.6} />
        </G>
        {c.shirtNo !== null ? (
          <>
            <SvgText {...number} fill={AVATAR_INK} stroke={AVATAR_INK} strokeWidth={7} strokeLinejoin="round">
              {String(c.shirtNo)}
            </SvgText>
            <SvgText {...number} fill={ART_LIGHT}>
              {String(c.shirtNo)}
            </SvgText>
          </>
        ) : null}
      </Svg>
    </View>
  );
}
