import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Button, Typography, Space, Alert, Progress } from 'antd';
import { NEON_GOLD } from '../theme';

const { Text, Paragraph } = Typography;

// กล่องดูโฆษณาแลกรางวัล ใช้ร่วมกันสองแบบ (ต่างกันแค่ "ได้อะไรตอนจบ"):
//   purpose="coins"      สมาชิก -> ได้เหรียญเข้ากระเป๋า
//   purpose="guest-room" ผู้เล่นที่ไม่ได้ล็อกอิน -> ได้สิทธิ์สร้างห้อง 1 ครั้ง
//
// ลำดับต้องเป็น "ขอตั๋ว -> ดูจนครบเวลา -> ขึ้นรางวัลด้วยตั๋วใบนั้น" เสมอ ฝั่ง server บังคับเวลาขั้นต่ำเอง
// ตัวนับถอยหลังตรงนี้เป็นแค่ UI — ต่อให้แก้ค่าใน devtools ให้เหลือ 0 วินาที server ก็ยังไม่ให้รางวัล
export default function RewardedAdModal({ open, purpose, onCancel, onSuccess, requestTicket, claimReward }) {
  const [phase, setPhase] = useState('loading'); // loading | watching | claiming | error
  const [error, setError] = useState('');
  const [ticket, setTicket] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [totalSeconds, setTotalSeconds] = useState(0);
  const cancelledRef = useRef(false);

  const finish = useCallback(
    async (issuedTicket) => {
      setPhase('claiming');
      try {
        const result = await claimReward(issuedTicket);
        if (!cancelledRef.current) onSuccess(result);
      } catch (err) {
        if (!cancelledRef.current) {
          setError(err.message);
          setPhase('error');
        }
      }
    },
    [claimReward, onSuccess]
  );

  // ขอตั๋วใหม่ทุกครั้งที่เปิดกล่อง — ตั๋วมีอายุจำกัด เก็บใบเก่าไว้ใช้ซ้ำไม่ได้
  useEffect(() => {
    if (!open) return undefined;
    cancelledRef.current = false;
    setPhase('loading');
    setError('');
    setTicket(null);

    requestTicket()
      .then((issued) => {
        if (cancelledRef.current) return;
        setTicket(issued.ticket);
        setTotalSeconds(issued.minWatchSeconds);
        setSecondsLeft(issued.minWatchSeconds);
        setPhase('watching');
      })
      .catch((err) => {
        if (cancelledRef.current) return;
        setError(err.message);
        setPhase('error');
      });

    return () => {
      cancelledRef.current = true;
    };
  }, [open, requestTicket]);

  // นับถอยหลังระหว่างดู แล้วขึ้นรางวัลให้เองตอนครบ (ผู้ใช้ไม่ต้องกดปุ่มซ้ำ)
  useEffect(() => {
    if (phase !== 'watching') return undefined;
    if (secondsLeft <= 0) {
      finish(ticket);
      return undefined;
    }
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [phase, secondsLeft, ticket, finish]);

  const watched = totalSeconds > 0 ? ((totalSeconds - secondsLeft) / totalSeconds) * 100 : 0;
  const rewardLabel = purpose === 'coins' ? 'รับเหรียญ' : 'รับสิทธิ์สร้างห้อง';

  return (
    <Modal
      open={open}
      onCancel={onCancel}
      title={`ดูโฆษณาเพื่อ${rewardLabel}`}
      footer={
        phase === 'error'
          ? [
              <Button key="close" onClick={onCancel}>
                ปิด
              </Button>,
            ]
          : null
      }
      // ห้ามปิดด้วยการคลิกนอกกล่องระหว่างนับเวลา ไม่งั้นเผลอปิดแล้วเสียตั๋วใบนั้นฟรีๆ
      maskClosable={phase === 'error'}
      destroyOnHidden
    >
      {phase === 'error' ? (
        <Alert type="error" showIcon message={error} />
      ) : (
        <Space direction="vertical" size={16} style={{ width: '100%', textAlign: 'center' }}>
          <div
            style={{
              borderRadius: 14,
              padding: '28px 12px',
              background: 'rgba(255,255,255,0.04)',
              border: '1px dashed rgba(255,255,255,0.2)',
            }}
          >
            <div style={{ fontSize: 40 }}>📺</div>
            <Text strong style={{ color: NEON_GOLD }}>
              โฆษณาจำลอง (โหมดทดสอบ)
            </Text>
            <Paragraph style={{ color: 'rgba(255,255,255,0.6)', margin: '6px 0 0', fontSize: 12 }}>
              ของจริงจะเป็น rewarded ad ของ Google Ad Manager
            </Paragraph>
          </div>

          <Progress percent={Math.round(watched)} showInfo={false} strokeColor={NEON_GOLD} />
          <Text style={{ color: 'rgba(255,255,255,0.75)' }}>
            {phase === 'loading' && 'กำลังเตรียมโฆษณา...'}
            {phase === 'watching' && `เหลืออีก ${secondsLeft} วินาที`}
            {phase === 'claiming' && `กำลัง${rewardLabel}...`}
          </Text>
        </Space>
      )}
    </Modal>
  );
}
