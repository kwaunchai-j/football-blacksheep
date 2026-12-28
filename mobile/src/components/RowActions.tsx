// ท้ายแถวผู้เล่นคนอื่น (ห้องรอ · ใบ้คำ): ปกติ "รายงาน · บล็อก" · คนที่บล็อกแล้ว "ดู/ซ่อน · รายงาน" (F-18 UX-66 · UX-67)
import type { Who } from '../game/useRoomNames';
import BlockPlayerButton from './BlockPlayerButton';
import ReportPlayerButton from './ReportPlayerButton';
import RevealButton from './RevealButton';

export default function RowActions({ playerId, who, onToggle, reportable = true }: { playerId: string; who: Who; onToggle: () => void; reportable?: boolean }) {
  return (
    <>
      {who.blocked ? <RevealButton testID={`reveal-${playerId}`} revealed={!who.covered} onPress={onToggle} /> : null}
      {reportable ? <ReportPlayerButton playerId={playerId} nickname={who.name} /> : null}
      {who.blocked ? null : <BlockPlayerButton playerId={playerId} nickname={who.name} />}
    </>
  );
}
