import { useEffect, useState } from 'react';
import { Button, Space, Modal, Typography } from 'antd';
import { ExclamationCircleFilled } from '@ant-design/icons';
import { useGameState, useGameActions } from '../gameContexts';
import { fetchItems } from '../wallet';
import { HIGHLIGHT, INK_MUTED, INK_SUBTLE, INFO, ON_SOLID } from '../theme';
import PlayerAvatar from '../components/PlayerAvatar';
import AdBanner from '../components/AdBanner';
import ReportPlayerButton from '../components/ReportPlayerButton';
import { LeaveRoomButton, SectionTitle } from '../components/mobile';

const { Text } = Typography;
const MIN_PLAYERS = 3;
const MAX_PLAYERS = 12;

const MODE_LABEL = {
  blacksheep: 'แกะดำ',
  quiz: 'ทายคำถามฟุตบอล',
  whoami: 'ใครคือใคร',
};

export default function LobbyScreen() {
  const { code, players, isHost, mode, difficulty, clueRoundsSetting, user, pid } = useGameState();
  const { startRound } = useGameActions();
  // หัวห้องของห้องระดับยากต้องรู้ก่อนกดว่าจะถูกหักไหม — เจ้าของสิทธิ์ถาวรไม่ถูกหัก (requirement.md F-10)
  const [hardPrice, setHardPrice] = useState(null);
  const [hardUnlocked, setHardUnlocked] = useState(false);
  // กล่องเตือนก่อนหักต้องเป็น <Modal> ในทรีนี้ ห้ามใช้ Modal.confirm() — static method สร้าง React root
  // แยกนอก <ConfigProvider theme={antdTheme}> (darkAlgorithm) ทำให้กล่องเรนเดอร์เป็นธีมสว่างของ antd เอง
  // ไม่ใช่ธีมมืดของแอป และสีที่ตั้งเอง (INK_MUTED) ซึ่งออกแบบไว้สำหรับพื้นมืดจะอ่านแทบไม่ออกบนพื้นสว่าง —
  // คนละอาการกับ Open Issue #24 (บั๊กนั้นทำให้กล่องไม่โผล่เลย) แต่รากเดียวกัน: ห้ามใช้ static method
  // (review.md Open Issue #29 · ดูรูปแบบเดียวกันที่ ProfileCustomizeModal.jsx ใช้แก้ #24 ไปแล้ว)
  const [confirmingHardStart, setConfirmingHardStart] = useState(false);

  useEffect(() => {
    if (!isHost || difficulty !== 'hard') return;
    let cancelled = false;
    fetchItems()
      .then(({ items }) => {
        if (cancelled) return;
        setHardPrice(items.find((i) => i.code === 'hard_mode_pass')?.priceCoins ?? null);
        setHardUnlocked((items.find((i) => i.code === 'hard_mode_unlock')?.ownedQty ?? 0) > 0);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isHost, difficulty]);

  // กล่องเตือนก่อนหัก (plan.md T-809): ต้องบอกว่า "ถ้าเกมถูกยกเลิก เหรียญไม่คืน" — คนจ่ายไม่ใช่คนทำให้เกมล่ม
  const handleStart = () => {
    if (difficulty !== 'hard' || hardUnlocked) return startRound();
    setConfirmingHardStart(true);
    return undefined;
  };

  const canStart = players.length >= MIN_PLAYERS;
  const modeText = MODE_LABEL[mode] || MODE_LABEL.blacksheep;
  const subtitle = [
    mode === 'blacksheep' ? `${clueRoundsSetting} รอบใบ้` : null,
    difficulty === 'hard' ? 'ระดับยาก' : 'ระดับมาตรฐาน',
  ]
    .filter(Boolean)
    .join(' · ');
  const emptySlots = Math.max(0, Math.min(MAX_PLAYERS, Math.max(players.length + 1, 8)) - players.length);

  return (
    <div className="m-screen">
      <header className="m-header" style={{ display: 'flex', alignItems: 'center', gap: 8, paddingLeft: 12 }}>
        <LeaveRoomButton />
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <span style={{ fontSize: 17, fontWeight: 600 }}>ห้องรอ · {modeText}</span>
          <span style={{ fontSize: 12, color: INK_MUTED }}>{subtitle}</span>
        </div>
      </header>

      <div className="m-body" style={{ gap: 18 }}>
        <section className="m-card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: 18 }}>
          <span style={{ fontSize: 13, color: INK_MUTED }}>รหัสห้อง</span>
          <Text
            copyable={{ text: code, tooltips: ['คัดลอก', 'คัดลอกแล้ว'] }}
            style={{ fontSize: 40, fontWeight: 700, letterSpacing: '0.18em', lineHeight: 1.1, color: HIGHLIGHT }}
          >
            {code}
          </Text>
          <span style={{ fontSize: 12, color: INK_SUBTLE }}>ชวนเพื่อนใส่รหัสนี้เพื่อเข้าร่วม</span>
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <SectionTitle>ผู้เล่น</SectionTitle>
            <span style={{ fontSize: 13, color: INK_MUTED }}>{players.length} / {MAX_PLAYERS} คน</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '12px 8px' }}>
            {players.map((p) => (
              <div key={p.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, position: 'relative' }}>
                <div style={{ position: 'relative' }}>
                  <PlayerAvatar name={p.nickname} avatar={p.avatar} size={56} dimmed={p.connected === false} />
                  {p.isHost && (
                    <span
                      style={{
                        position: 'absolute', bottom: -6, left: '50%', transform: 'translateX(-50%)',
                        fontSize: 10, fontWeight: 600, background: HIGHLIGHT, color: ON_SOLID,
                        padding: '0 6px', borderRadius: 6, lineHeight: '16px', whiteSpace: 'nowrap',
                      }}
                    >
                      หัวห้อง
                    </span>
                  )}
                </div>
                <span
                  style={{
                    maxWidth: '100%', fontSize: 13, marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap', color: p.connected === false ? INK_SUBTLE : undefined,
                  }}
                >
                  {p.nickname}
                </span>
                {p.connected === false && <span style={{ fontSize: 11, color: INK_SUBTLE }}>หลุดการเชื่อมต่อ</span>}
                {p.id !== pid && <ReportPlayerButton playerId={p.id} nickname={p.nickname} />}
              </div>
            ))}
            {Array.from({ length: emptySlots }, (_, i) => (
              <div key={`empty-${i}`} aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                <div
                  style={{
                    width: 56, height: 56, borderRadius: '50%', background: '#1c1d22', border: '2px solid var(--surface)',
                    display: 'grid', placeItems: 'center', color: INK_SUBTLE, fontSize: 20,
                  }}
                >
                  +
                </div>
                <span style={{ fontSize: 13, color: INK_SUBTLE, marginTop: 4 }}>ว่าง</span>
              </div>
            ))}
          </div>
        </section>

        <div
          style={{
            display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 14,
            background: '#1f2026', border: '1px dashed var(--border)',
          }}
        >
          <ExclamationCircleFilled style={{ color: INFO, marginTop: 3 }} />
          <span style={{ fontSize: 13, color: INK_MUTED, lineHeight: 1.45 }}>
            ถ้าเกมถูกยกเลิกกลางคัน (คนออกจนเหลือไม่ถึง {MIN_PLAYERS} คน) เหรียญไม่คืน
          </span>
        </div>

        {/* แบนเนอร์ใต้ห้องรอ — จุดที่คนนั่งรอเพื่อนนานที่สุด · แสดงกับ guest ด้วย · ไม่วาดถ้ายังไม่ตั้ง AdSense */}
        <AdBanner slot="lobby" />
      </div>

      <footer className="m-footer">
        {isHost ? (
          <>
            <Button type="primary" className="m-cta" block disabled={!canStart} onClick={handleStart}>
              เริ่มเกม
            </Button>
            <span style={{ fontSize: 12, color: INK_MUTED, textAlign: 'center' }}>
              {canStart ? `ผู้เล่นครบ ${MIN_PLAYERS} คนขึ้นไปแล้ว` : `ต้องมีผู้เล่นอย่างน้อย ${MIN_PLAYERS} คนถึงจะเริ่มได้`}
            </span>
          </>
        ) : (
          <span style={{ fontSize: 15, color: INK_MUTED, textAlign: 'center', padding: '14px 0' }}>รอหัวห้องเริ่มเกม...</span>
        )}
      </footer>

      <Modal
        open={confirmingHardStart}
        centered
        title={
          <Space>
            <ExclamationCircleFilled style={{ color: HIGHLIGHT }} />
            {`เริ่มเกมระดับยาก — หัก ${hardPrice ?? 2} เหรียญ`}
          </Space>
        }
        okText={`จ่าย ${hardPrice ?? 2} เหรียญแล้วเริ่ม`}
        cancelText="ยกเลิก"
        onCancel={() => setConfirmingHardStart(false)}
        onOk={() => {
          setConfirmingHardStart(false);
          startRound();
        }}
      >
        <div>หัวห้องจ่ายคนเดียว ทุกคนในห้องเล่นระดับยากได้ · คุณมี {user?.coins ?? 0} เหรียญ</div>
        <div style={{ color: INK_MUTED, marginTop: 6 }}>ถ้าเกมถูกยกเลิกกลางคัน (คนออกจนเหลือไม่ถึง 3 คน) เหรียญไม่คืน</div>
      </Modal>
    </div>
  );
}
