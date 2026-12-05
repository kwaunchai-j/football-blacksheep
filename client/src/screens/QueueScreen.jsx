import { Button, Spin } from 'antd';
import { useGameActions, useGameState } from '../gameContexts';
import { HIGHLIGHT, INK_MUTED, INK_SUBTLE } from '../theme';

// หน้ารอคิวสุ่มหาผู้เล่น (requirement.md F-11 · design.md §3.11 · plan.md T-1105)
// - รอคิวฟรี ยกเลิกได้ตลอด (MM-3) · ค่าเข้าถูกหักตอนเกมเริ่มจริง ไม่ใช่ตอนจับคู่ได้ (MM-4) — บอกผู้ใช้ก่อน ไม่ใช่หักแล้วเพิ่งรู้
// - จับคู่ได้แล้ว server พาเข้าห้องและเริ่มเกมเอง (matchFound → หน้าเกม) หน้านี้ไม่ต้องทำอะไรต่อ
export default function QueueScreen() {
  const { queue } = useGameState();
  const { leaveQueue } = useGameActions();
  const waiting = queue?.waiting ?? 1;
  const needed = queue?.needed ?? 3;

  return (
    <div className="m-screen">
      <div className="m-body" style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 14 }}>
        <Spin size="large" />
        <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700 }}>กำลังหาผู้เล่น…</h1>
        <span style={{ color: HIGHLIGHT, fontSize: 40, fontWeight: 700, lineHeight: 1 }}>
          {waiting}/{needed}
        </span>
        <p style={{ margin: 0, fontSize: 15, color: INK_MUTED }}>
          ครบ {needed} คนเมื่อไรเกมเริ่มทันที (แกะดำฟุตบอล ระดับมาตรฐาน)
        </p>
        <span style={{ fontSize: 12, color: INK_SUBTLE, lineHeight: 1.5 }}>
          ค่าเข้า {queue?.entryCoins ?? 2} เหรียญ/คน จะถูกหัก<strong>ตอนเกมเริ่มจริง</strong>เท่านั้น — รอคิวหรือยกเลิกไม่เสียอะไร
        </span>
      </div>
      <footer className="m-footer">
        <Button block className="m-cta" onClick={leaveQueue}>
          ยกเลิกการรอ
        </Button>
      </footer>
    </div>
  );
}
