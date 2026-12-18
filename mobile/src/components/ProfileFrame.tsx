import { LinearGradient } from 'expo-linear-gradient';
import { useState, type ReactNode } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';

import { ART_BOX, ART_HOLE, ART_MOTION_MIN_SIZE } from '../config/frameArt';
import { FRAME_BADGE_BG, FRAME_BADGE_TEXT, FRAME_BASE, frameRing, frameRingWidth } from '../config/frames';
import FrameArt from './FrameArt';

// กรอบรูปโปรไฟล์บน RN (T-1205 · MA-12) — วาดจาก `frames.code` ชุดเดียวกับฐานข้อมูล (สูตรใน config/frames.ts)
// ครอบ children (วงกลมอวาตาร์ขนาด `size`) · ลำดับ: มี assetUrl → วาดรูปทับ · ไม่งั้นมีสูตรของ code → วงแหวน · ไม่งั้นไม่วาดกรอบ (ไม่พัง ไม่เว้นช่องว่าง)
// รูป asset ถูกวาดเต็มสี่เหลี่ยมที่ครอบอวาตาร์ — ไฟล์ต้องเว้นขอบในเผื่อวงกลมตรงกลาง · โหลดรูปไม่ได้ → ถอยไปวาดสูตรแทนที่จะเหลือกรอบว่าง
export type ProfileFrameProps = {
  frameCode?: string | null;
  size: number;
  /** `assetUrl` ของกรอบนี้จากแคตตาล็อก GET /api/frames (null/ไม่ส่ง = ใช้สูตร) */
  assetUrl?: string | null;
  children: ReactNode;
};

export default function ProfileFrame({ frameCode, size, assetUrl, children }: ProfileFrameProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const usableAsset = assetUrl && assetUrl !== failedUrl ? assetUrl : null;

  if (usableAsset) {
    const pad = frameRingWidth(size);
    const box = size + pad * 2;
    return (
      <View style={{ width: box, height: box }} testID="profile-frame-asset">
        <View style={[StyleSheet.absoluteFill, { padding: pad }]}>{children}</View>
        <Image
          testID="profile-frame-image"
          source={{ uri: usableAsset }}
          accessible={false}
          style={[StyleSheet.absoluteFill, { width: box, height: box }]}
          pointerEvents="none"
          onError={() => setFailedUrl(usableAsset)}
        />
      </View>
    );
  }

  const ring = frameRing(frameCode, size);
  if (!ring) return <>{children}</>;

  const outer = size + ring.width * 2 + 2; // +2 = เส้นขอบนอก 1px สองข้าง

  if (ring.art) {
    // กรอบแบบภาพ · ขนาดเล็ก (แถว/ห้อง): กินที่เท่ากรอบธรรมดา ชื่อและแถวไม่ขยับ ของประดับล้นออกนอกช่องได้
    // ขนาดใหญ่ (โปรไฟล์/ผู้ชนะ): จองที่เกือบเต็มของประดับ ไม่ให้ปากถ้วยโดนขอบจอตัดหรือริบบิ้นทับชื่อ
    const large = size >= ART_MOTION_MIN_SIZE;
    const faceScale = large ? 0.88 : 0.82;
    const artSize = (size * faceScale * ART_BOX) / ART_HOLE;
    const room = large ? Math.round(artSize * 0.91) : outer;
    const offset = (room - artSize) / 2;
    return (
      <View testID="profile-frame-ring" style={[styles.artBox, { width: room, height: room }]}>
        <View style={{ position: 'absolute', left: offset, top: offset }}>
          <FrameArt code={ring.art} size={artSize} animated={large} />
        </View>
        <View style={{ transform: [{ scale: faceScale }] }}>{children}</View>
      </View>
    );
  }

  return (
    <View
      testID="profile-frame-ring"
      style={
        ring.glowColor
          ? {
              borderRadius: outer / 2,
              shadowColor: ring.glowColor,
              shadowOpacity: ring.glowOpacity,
              shadowRadius: ring.glowRadius,
              shadowOffset: { width: 0, height: 0 },
              // Android วาดเงาสีจาก shadowColor ได้เมื่อมี elevation (API 28+)
              ...(Platform.OS === 'android' ? { elevation: 4 } : null),
            }
          : { borderRadius: outer / 2 }
      }
    >
      <LinearGradient
        colors={ring.colors as unknown as readonly [string, string, ...string[]]}
        locations={(ring.locations ?? undefined) as unknown as readonly [number, number, ...number[]] | undefined}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }} // เทียบเท่า linear-gradient(135deg, …) ของ CSS เดิม
        style={{
          width: outer,
          height: outer,
          borderRadius: outer / 2,
          padding: ring.width,
          borderWidth: 1,
          borderColor: ring.borderColor,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {children}
      </LinearGradient>
      {ring.badge ? (
        // ป้ายตัวหนังสือกึ่งกลางล่าง (UX-2 · แบบ B): พื้น/ตัวอักษร/ขอบเป็นค่าตายตัวของกรอบ (ไม่ขึ้นกับธีม — MA-17) หนา 800 ขอบ 2px โค้งเต็ม · ไม่ขยายตามฟอนต์ระบบ
        <View pointerEvents="none" style={styles.badgeRow}>
          <View
            testID="profile-frame-badge"
            accessible
            accessibilityLabel={ring.badge.a11yLabel}
            style={[styles.badge, { paddingHorizontal: ring.badge.paddingHorizontal }]}
          >
            <Text allowFontScaling={false} style={[styles.badgeText, { fontSize: ring.badge.fontSize }]}>
              {ring.badge.text}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  artBox: { alignItems: 'center', justifyContent: 'center' },
  badgeRow: { position: 'absolute', left: 0, right: 0, bottom: -5, alignItems: 'center' },
  badge: {
    backgroundColor: FRAME_BADGE_BG,
    borderColor: FRAME_BASE,
    borderWidth: 2,
    borderRadius: 999,
    paddingVertical: 0,
  },
  badgeText: { color: FRAME_BADGE_TEXT, fontWeight: '800', includeFontPadding: false },
});
