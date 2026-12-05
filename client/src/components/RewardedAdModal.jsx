import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Button, Typography, Space, Alert, Progress } from 'antd';
import { HIGHLIGHT, SURFACE_ALT, INK_MUTED, BORDER } from '../theme';

const { Text, Paragraph } = Typography;

// กล่องดูโฆษณาแลกเหรียญของสมาชิก (เดิมเคยใช้แลกสิทธิ์สร้างห้องให้ guest ด้วย — ยกเลิก 2026-09-12
// เพราะสร้างห้องฟรีสำหรับทุกคนแล้ว)
//
// ลำดับต้องเป็น "ขอตั๋ว -> ดูจนครบเวลา -> ขึ้นรางวัลด้วยตั๋วใบนั้น" เสมอ ฝั่ง server บังคับเวลาขั้นต่ำเอง
// ตัวนับถอยหลังตรงนี้เป็นแค่ UI — ต่อให้แก้ค่าใน devtools ให้เหลือ 0 วินาที server ก็ยังไม่ให้รางวัล
export default function RewardedAdModal({ open, onCancel, onSuccess, requestTicket, claimReward }) {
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
  // การรีเซ็ตสถานะตอนกล่องถูกเปิดใหม่เป็นความตั้งใจ: กล่องนี้ถูก mount ค้างไว้ตลอด ไม่ได้ถอดทิ้งตอนปิด
  // จึงต้องล้างผลของการเปิดครั้งก่อนก่อนวาดรอบใหม่ ไม่ใช่การคำนวณค่าที่ derive จาก props ได้
  useEffect(() => {
    if (!open) return undefined;
    cancelledRef.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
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
  // ยิง finish() จากในตัวจับเวลาของวินาทีสุดท้าย ไม่ใช่จาก render รอบที่เห็นเลข 0 แล้ว
  // — เวลารวมที่ต้องดูเท่าเดิม แต่ไม่มีการ setState ซ้อนกันกลางรอบ render
  useEffect(() => {
    if (phase !== 'watching') return undefined;
    const timer = setTimeout(() => {
      if (secondsLeft <= 1) finish(ticket);
      else setSecondsLeft((s) => s - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [phase, secondsLeft, ticket, finish]);

  const watched = totalSeconds > 0 ? ((totalSeconds - secondsLeft) / totalSeconds) * 100 : 0;

  return (
    <Modal
      open={open}
      onCancel={onCancel}
      title="ดูโฆษณาเพื่อรับเหรียญ"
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
              background: SURFACE_ALT,
              border: `1px dashed ${BORDER}`,
            }}
          >
            <div style={{ fontSize: 40 }}>📺</div>
            <Text strong style={{ color: HIGHLIGHT }}>
              โฆษณาจำลอง (โหมดทดสอบ)
            </Text>
            <Paragraph style={{ color: INK_MUTED, margin: '6px 0 0', fontSize: 12 }}>
              ของจริงจะเป็น rewarded ad ของ Google Ad Manager
            </Paragraph>
          </div>

          <Progress percent={Math.round(watched)} showInfo={false} strokeColor={HIGHLIGHT} />
          <Text style={{ color: INK_MUTED }}>
            {phase === 'loading' && 'กำลังเตรียมโฆษณา...'}
            {phase === 'watching' && `เหลืออีก ${secondsLeft} วินาที`}
            {phase === 'claiming' && 'กำลังรับเหรียญ...'}
          </Text>
        </Space>
      )}
    </Modal>
  );
}
