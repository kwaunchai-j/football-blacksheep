import { useCallback, useEffect, useState } from 'react';
import { Modal, List, Typography, Button, Space, Alert, Tag } from 'antd';
import { fetchItems, purchaseItem } from '../wallet';
import { useGameActions, useGameState } from '../gameContexts';
import { HIGHLIGHT, INK, INK_MUTED, INK_SUBTLE, SURFACE_ALT } from '../theme';

const { Text, Paragraph } = Typography;

// ร้านค้า — ของที่ซื้อด้วยเหรียญที่ไม่ใช่กรอบ (design.md §3.8 · plan.md T-805)
// - ทุกการซื้อผ่านกล่องยืนยันก่อนหักเหรียญ (requirement.md F-6 · เคาะ 2026-09-12) และบอกชัดว่าคืนเหรียญไม่ได้
// - Idempotency-Key สร้าง 1 ค่าต่อ 1 ความตั้งใจซื้อ ตอน "กดยืนยัน" — กดซ้ำ/เน็ตกระตุกแล้ว retry ใช้ key เดิม = หักครั้งเดียว (IT-3)
// - รายการที่ขายมาจาก server ทั้งหมด (item_catalog) client ไม่รู้จักชื่อ/ราคาของอะไรเอง
function newIdempotencyKey() {
  return window.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export default function ShopModal({ open, onClose }) {
  const { user } = useGameState();
  const { setCoins } = useGameActions();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(null); // { item, key }
  const [buying, setBuying] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { items: list } = await fetchItems();
      setItems(list);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // โหลดใหม่ทุกครั้งที่เปิดกล่อง (ราคา/ของที่มีเปลี่ยนได้ระหว่างปิดอยู่) — load() เป็น async จึงไม่ setState ตรง ๆ ใน effect
  useEffect(() => {
    if (!open) return;
    Promise.resolve().then(load);
  }, [open, load]);

  const confirmBuy = async () => {
    if (!confirming || buying) return;
    setBuying(true);
    setError('');
    try {
      const result = await purchaseItem(confirming.item.code, confirming.key);
      setCoins(result.balance);
      setItems((prev) => prev.map((it) => (it.code === result.code ? { ...it, ownedQty: result.ownedQty } : it)));
      setConfirming(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBuying(false);
    }
  };

  const coins = user?.coins ?? 0;

  return (
    <Modal open={open} onCancel={onClose} footer={null} title="ร้านค้า" destroyOnHidden>
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={{ color: INK_MUTED }}>เหรียญของคุณ</Text>
          <Text style={{ color: HIGHLIGHT, fontSize: 22, fontWeight: 700 }}>{coins}</Text>
        </div>
        <Paragraph style={{ color: INK_SUBTLE, fontSize: 12, margin: 0 }}>
          เหรียญใช้ซื้อของตกแต่งและโหมดพิเศษเท่านั้น — ทุกโหมดที่เล่นฟรีอยู่ยังฟรีเสมอ · ซื้อแล้วคืนเหรียญไม่ได้
        </Paragraph>
        {error && <Alert type="error" showIcon message={error} />}
        <List
          loading={loading}
          dataSource={items}
          locale={{ emptyText: 'ยังไม่มีของขาย' }}
          renderItem={(item) => {
            const soldOut = !item.repeatable && item.ownedQty > 0;
            return (
              <List.Item style={{ padding: '10px 0' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: INK, fontWeight: 600 }}>
                    {item.nameTh}{' '}
                    {item.ownedQty > 0 && <Tag color="green">{item.repeatable ? `มี ${item.ownedQty}` : 'มีแล้ว'}</Tag>}
                  </div>
                  <div style={{ fontSize: 12, color: INK_SUBTLE }}>{describe(item)}</div>
                </div>
                <Button
                  type="primary"
                  disabled={soldOut || item.code === 'hard_mode_pass' /* หักตอนเกมเริ่ม ไม่ต้องซื้อล่วงหน้า */}
                  onClick={() => setConfirming({ item, key: newIdempotencyKey() })}
                >
                  {soldOut ? 'มีแล้ว' : `${item.priceCoins} เหรียญ`}
                </Button>
              </List.Item>
            );
          }}
        />
      </Space>

      {/* หน้ายืนยันก่อนหักเหรียญ — กดครั้งเดียวหักเลยไม่ได้ (requirement.md F-6) */}
      <Modal
        open={Boolean(confirming)}
        onCancel={() => (buying ? null : setConfirming(null))}
        onOk={confirmBuy}
        okText="ยืนยันซื้อ"
        cancelText="ยกเลิก"
        confirmLoading={buying}
        title="ยืนยันการซื้อ"
        destroyOnHidden
      >
        {confirming && (
          <div style={{ background: SURFACE_ALT, borderRadius: 10, padding: 12 }}>
            <div style={{ color: INK, fontWeight: 600 }}>{confirming.item.nameTh}</div>
            <div style={{ color: INK_MUTED, fontSize: 13, marginTop: 4 }}>
              ราคา {confirming.item.priceCoins} เหรียญ · เหลือหลังซื้อ {coins - confirming.item.priceCoins} เหรียญ
            </div>
            <div style={{ color: INK_SUBTLE, fontSize: 12, marginTop: 6 }}>ซื้อแล้วคืนเหรียญไม่ได้</div>
          </div>
        )}
      </Modal>
    </Modal>
  );
}

function describe(item) {
  switch (item.code) {
    case 'hard_mode_unlock':
      return 'เล่นโหมดยากได้ตลอดไป ไม่ต้องจ่ายต่อเกมอีก';
    case 'hard_mode_pass':
      return 'จ่ายต่อเกมตอนกด "เริ่มเกม" ในห้องระดับยาก — ไม่ต้องซื้อล่วงหน้า';
    case 'rename_card':
      return 'ใช้เปลี่ยนชื่อที่คนอื่นเห็น 1 ครั้ง';
    default:
      return '';
  }
}
