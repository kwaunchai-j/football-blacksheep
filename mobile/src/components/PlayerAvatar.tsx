import { StyleSheet, Text, View } from 'react-native';

import type { AvatarInfo } from '../api/auth';
import { BG_BASE, INK_SUBTLE, ON_SOLID, colorForName } from '../theme';
import { frameRing } from '../config/frames';
import ProfileFrame from './ProfileFrame';

// อวาตาร์ผู้เล่นหนึ่งตัว (ย้ายพฤติกรรมจาก client/src/components/PlayerAvatar.jsx) — ใช้ร่วมทุกจอ
// ลำดับถอยเมื่อข้อมูลไม่ครบ (ไม่มีทางเป็นช่องว่าง): preset → อีโมจิที่เลือก · นอกนั้น (letter · guest · ข้อมูลไม่ครบ) → ตัวอักษรแรกของชื่อบนพื้นสีคงที่ต่อชื่อ
// ไม่มีรูปจากบัญชี Google (AV-2) · แสดงชื่อ = public_name เท่านั้นที่ผู้เรียกส่งมา (MA-14)
export type PlayerAvatarProps = {
  name?: string;
  avatar?: AvatarInfo | { kind?: string; ref?: string | null; frameCode?: string | null };
  size?: number;
  dimmed?: boolean;
  /** รูปของกรอบนี้จากแคตตาล็อก (assetUrl) — ไม่ส่ง = ใช้สูตรของ code */
  frameAssetUrl?: string | null;
};

export default function PlayerAvatar({ name = '', avatar = null, size = 40, dimmed = false, frameAssetUrl = null }: PlayerAvatarProps) {
  const initial = String(name).trim().charAt(0).toUpperCase() || '?';
  const tint = dimmed ? INK_SUBTLE : colorForName(String(name));
  const frameCode = avatar?.frameCode || null;
  // สองทางที่แยกกันเด็ดขาด — อีโมจิของ preset ห้ามมีตัวอักษรแรกโผล่ข้าง
  const showPreset = !dimmed && avatar?.kind === 'preset' && Boolean(avatar.ref);
  // ช่องว่างสีเข้มคั่นวงแหวนกับหน้าอวาตาร์ — จำเป็น: สีพื้นอวาตาร์สุ่มจากชื่อ อาจใกล้สีกรอบจนกลืน
  const hasRing = Boolean(frameAssetUrl) || frameRing(frameCode, size) !== null;

  return (
    <ProfileFrame frameCode={frameCode} size={size} assetUrl={frameAssetUrl}>
      <View
        accessibilityLabel={name || undefined}
        style={[
          styles.face,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: showPreset ? 'rgba(255,255,255,0.08)' : tint,
          },
          hasRing && { borderWidth: 2, borderColor: BG_BASE },
        ]}
      >
        <Text
          allowFontScaling={false}
          style={{ color: ON_SOLID, fontWeight: '700', fontSize: Math.round(size * (showPreset ? 0.58 : 0.42)) }}
        >
          {showPreset ? avatar?.ref : initial}
        </Text>
      </View>
    </ProfileFrame>
  );
}

const styles = StyleSheet.create({
  face: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
