import { useCallback, useEffect, useState } from 'react';
import { Modal, List, Typography, Button, Space, Alert, Progress } from 'antd';
import { fetchWalletHistory } from '../wallet';
import { useGameActions } from '../gameContexts';
import { HIGHLIGHT, SUCCESS, DANGER, INK, INK_MUTED, INK_SUBTLE, SURFACE_ALT } from '../theme';

const { Text } = Typography;

// ประวัติเหรียญของเจ้าตัว (design.md §3.10 CH-1…CH-5)
// - ยอดคงเหลือที่โชว์คือ balance ที่ server ตอบ (users.coin_balance) ไม่ใช่บวกจากรายการเอง (CH-5)
// - reasonLabel แปลมาจาก server แล้ว client ไม่มีตารางแปล (CH-3)
// - โหลดเพิ่มด้วย nextCursor ที่ server ให้ (CH-4) — client ไม่รู้และไม่ต้องรู้ว่าข้างในคืออะไร
export default function CoinHistoryModal({ open, onClose }) {
  const { setCoins } = useGameActions();
  const [items, setItems] = useState([]);
  const [balance, setBalance] = useState(null);
  const [cap, setCap] = useState(null); // { earnedFreeToday, dailyFreeCap }
  const [nextCursor, setNextCursor] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    async (cursor) => {
      setLoading(true);
      setError('');
      try {
        const page = await fetchWalletHistory(cursor);
        setBalance(page.balance);
        setCoins(page.balance); // ยอดบนการ์ดโปรไฟล์ต้องตรงกับที่ server บอก ณ ตอนนี้
        setCap({ earnedFreeToday: page.earnedFreeToday, dailyFreeCap: page.dailyFreeCap });
        setItems((prev) => (cursor ? [...prev, ...page.items] : page.items));
        setNextCursor(page.nextCursor);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [setCoins]
  );

  // โหลดใหม่ทุกครั้งที่เปิดกล่อง — ยอดเปลี่ยนได้ระหว่างที่กล่องปิดอยู่ (เล่นเกมจบ ซื้อของ)
  // การรีเซ็ตรายการตอนเปิดเป็นความตั้งใจ ไม่ใช่ค่าที่ derive จาก props ได้
  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setItems([]);
    setNextCursor(null);
    load(null);
  }, [open, load]);

  return (
    <Modal open={open} onCancel={onClose} footer={null} title="ประวัติเหรียญ" destroyOnHidden>
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <Text style={{ color: INK_MUTED }}>คงเหลือ</Text>
          <Text style={{ color: HIGHLIGHT, fontSize: 26, fontWeight: 700 }}>{balance ?? '—'} เหรียญ</Text>
        </div>

        {cap && (
          <div style={{ background: SURFACE_ALT, borderRadius: 10, padding: '8px 12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: INK_MUTED }}>
              <span>เหรียญฟรีวันนี้ (เล่นเกมจบ)</span>
              <span>
                {cap.earnedFreeToday}/{cap.dailyFreeCap}
              </span>
            </div>
            <Progress
              percent={cap.dailyFreeCap > 0 ? Math.round((cap.earnedFreeToday / cap.dailyFreeCap) * 100) : 0}
              showInfo={false}
              strokeColor={HIGHLIGHT}
              size="small"
            />
            <div style={{ fontSize: 11, color: INK_SUBTLE }}>รีเซ็ตเที่ยงคืนเวลาไทย · เล่นต่อได้แม้เพดานเต็ม แค่ไม่ได้เหรียญเพิ่ม</div>
          </div>
        )}

        {error && <Alert type="error" showIcon message={error} />}

        <List
          size="small"
          loading={loading && items.length === 0}
          dataSource={items}
          locale={{ emptyText: 'ยังไม่มีรายการ' }}
          renderItem={(t) => (
            <List.Item style={{ padding: '8px 0' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: INK }}>{t.reasonLabel}</div>
                <div style={{ fontSize: 11, color: INK_SUBTLE }}>{new Date(t.createdAt).toLocaleString('th-TH')}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontWeight: 700, color: t.amount > 0 ? SUCCESS : DANGER }}>
                  {t.amount > 0 ? `+${t.amount}` : t.amount}
                </div>
                <div style={{ fontSize: 11, color: INK_SUBTLE }}>เหลือ {t.balanceAfter}</div>
              </div>
            </List.Item>
          )}
        />

        {nextCursor && (
          <Button block loading={loading} onClick={() => load(nextCursor)}>
            โหลดเพิ่ม
          </Button>
        )}
      </Space>
    </Modal>
  );
}
