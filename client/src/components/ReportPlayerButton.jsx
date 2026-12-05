import { useState } from 'react';
import { Button, Modal, Space, Typography } from 'antd';
import { FlagOutlined, ExclamationCircleFilled } from '@ant-design/icons';
import { useGameActions } from '../gameContexts';
import { INK_MUTED, DANGER } from '../theme';

const { Text } = Typography;

// ปุ่มรายงานผู้เล่น (design.md MD-5 · plan.md T-1005) — guest กดได้ · ผลคือ log ให้ทีมงานดู
// ข้อความต้อง "ไม่สัญญาว่าจะมีการลงโทษ" (design.md R-13): ระบบไม่ปิดบัญชีอัตโนมัติ และบังคับใช้กับ guest ไม่ได้
//
// กล่องยืนยันต้องเป็น <Modal> ในทรีนี้ ห้ามใช้ Modal.confirm() — static method สร้าง React root แยกนอก
// <ConfigProvider theme={antdTheme}> (darkAlgorithm) จึงเรนเดอร์เป็นธีมสว่างของ antd เอง ไม่ใช่ธีมมืดของแอป
// และ INK_MUTED ที่ตั้งเองซึ่งออกแบบไว้สำหรับพื้นมืดจะอ่านแทบไม่ออกบนพื้นสว่าง (review.md Open Issue #29)
/** @param {{ playerId: string, nickname: string, size?: 'small' | 'middle' | 'large' }} props */
export default function ReportPlayerButton({ playerId, nickname, size = 'small' }) {
  const { reportPlayer } = useGameActions();
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <Button
        size={size}
        type="text"
        icon={<FlagOutlined />}
        onClick={() => setConfirming(true)}
        title="รายงานผู้เล่นคนนี้"
        aria-label={`รายงาน ${nickname}`}
      />
      <Modal
        open={confirming}
        centered
        title={
          <Space>
            <ExclamationCircleFilled style={{ color: DANGER }} />
            {`รายงาน ${nickname}?`}
          </Space>
        }
        okText="ส่งรายงาน"
        okButtonProps={{ danger: true }}
        cancelText="ยกเลิก"
        onCancel={() => setConfirming(false)}
        onOk={() => {
          setConfirming(false);
          reportPlayer(playerId);
        }}
      >
        <Text style={{ color: INK_MUTED }}>
          คำใบ้ล่าสุดของผู้เล่นคนนี้จะถูกส่งให้ทีมงานดู · การรายงานไม่มีผลอัตโนมัติ ทีมงานเป็นคนตัดสินเอง · รายงานได้ 3 ครั้งต่อห้อง
        </Text>
      </Modal>
    </>
  );
}
