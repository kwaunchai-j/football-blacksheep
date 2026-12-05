import { useEffect, useState } from 'react';
import { Modal, Segmented, Button, Typography, Spin, Empty, Tag, Input, message } from 'antd';
import { LockOutlined, CheckOutlined } from '@ant-design/icons';
import { useGameActions, useGameState } from '../gameContexts';
import PlayerAvatar from './PlayerAvatar';
import {
  fetchProfileOptions,
  setAvatar as setAvatarRequest,
  setFrame as setFrameRequest,
  setPublicName as setPublicNameRequest,
  purchaseFrame,
} from '../profile';
import { ACCENT, HIGHLIGHT, BORDER, SURFACE_ALT, INK, INK_MUTED, INK_SUBTLE } from '../theme';

const { Text } = Typography;

// ช่องสี่เหลี่ยมที่กดเลือกได้ ใช้ร่วมกันทั้งแท็บรูปและแท็บกรอบ — สถานะ "เลือกอยู่" หน้าตาเดียวกัน
function Tile({ selected, disabled, onClick, children, footer = null }) {
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      style={{
        display: 'grid',
        placeItems: 'center',
        gap: 6,
        padding: '12px 6px',
        borderRadius: 14,
        cursor: disabled ? 'not-allowed' : 'pointer',
        border: `2px solid ${selected ? ACCENT : BORDER}`,
        background: selected ? `${ACCENT}1f` : SURFACE_ALT,
        color: INK,
        opacity: disabled ? 0.55 : 1,
        font: 'inherit',
      }}
    >
      {children}
      {footer}
    </button>
  );
}

// preset มี 18 ตัว ถ้าช่องกว้าง 88px จะได้ 3 คอลัมน์ = โมดอลสูงเกินจอมือถือทั้งหน้า
// 64px ได้ 5 คอลัมน์ ทำให้ทั้งแท็บจบในหน้าเดียว (วัดจริงตอนตรวจด้วยตา 2026-09-10)
const GRID = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(64px, 1fr))', gap: 8 };
// แท็บกรอบต้องกว้างกว่าเพราะมีชื่อกรอบ + ราคาอยู่ใต้รูป
const FRAME_GRID = { ...GRID, gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))' };

// หน้าเลือกรูปโปรไฟล์ + กรอบ ของผู้ใช้ที่ล็อกอินอยู่
//
// ทุกการกดยิง API แล้วเอา user ที่เซิร์ฟเวอร์ตอบกลับมาเป็นค่าจริงเสมอ ไม่เดาสถานะใหม่เองฝั่ง client
// (ยอดเหรียญหลังซื้อกรอบต้องตรงกับ DB เป๊ะ ไม่งั้นผู้ใช้เห็นเหรียญไม่ตรงกับที่หักจริง)
export default function ProfileCustomizeModal({ open, onClose }) {
  const { user } = useGameState();
  const { setProfile } = useGameActions();

  const [tab, setTab] = useState('avatar');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null); // ค่าที่กำลังยิง API อยู่ — กันกดรัวซ้อนกันบนช่องเดียว
  const [confirming, setConfirming] = useState(null); // กรอบที่กำลังถามยืนยันก่อนซื้อ
  const [nameDraft, setNameDraft] = useState(''); // ช่องแก้ชื่อสาธารณะ — ยังไม่บันทึกจนกว่าจะกด
  const [presets, setPresets] = useState([]);
  const [frames, setFrames] = useState([]);

  // เช่นเดียวกับ RewardedAdModal: กล่องนี้ mount ค้างไว้ กดเปิดใหม่ต้องกลับไปสถานะ "กำลังโหลด"
  // ก่อนข้อมูลรอบใหม่มาถึง ไม่งั้นผู้ใช้เห็นรายการของรอบก่อนค้างอยู่ระหว่างรอ
  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    fetchProfileOptions()
      .then((data) => {
        setPresets(data.presets);
        setFrames(data.frames);
        setProfile(data.user);
        setNameDraft(data.user.publicName || '');
      })
      .catch((err) => message.error(err.message))
      .finally(() => setLoading(false));
  }, [open, setProfile]);

  if (!user) return null;

  const avatar = user.avatar || { kind: 'letter', ref: null, frameCode: null };

  async function run(key, action, successText) {
    setBusy(key);
    try {
      const data = await action();
      setProfile(data.user);
      if (successText) message.success(successText);
      return data;
    } catch (err) {
      message.error(err.message);
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function saveName() {
    const name = nameDraft.trim();
    if (!name || name === user.publicName) return;
    await run('__name__', () => setPublicNameRequest(name), 'เปลี่ยนชื่อแล้ว');
  }

  async function buyFrame(frame) {
    // ซื้อแล้วเซิร์ฟเวอร์ใส่กรอบให้เลย จึงไม่ต้องยิง setFrame ตามอีกหนึ่งครั้ง
    const data = await run(frame.code, () => purchaseFrame(frame.code), `ซื้อ ${frame.nameTh} แล้ว`);
    if (data) setFrames((prev) => prev.map((f) => (f.code === frame.code ? { ...f, owned: true } : f)));
  }

  function chooseFrame(frame) {
    if (frame.owned) {
      // กรอบที่มีอยู่แล้ว กดสลับใส่/ถอดได้ทันที ไม่มีอะไรเสียหาย จึงไม่ต้องถาม
      const next = avatar.frameCode === frame.code ? null : frame.code;
      return run(frame.code, () => setFrameRequest(next));
    }
    // การซื้อต้องถามก่อนเสมอ — เหตุผลอยู่ที่ <Modal> ของ confirming ด้านล่าง
    return setConfirming(frame);
  }

  // โมดอลยืนยันการซื้อ ต้องเป็น <Modal> ที่เรนเดอร์อยู่ใน tree นี้ ห้ามใช้ Modal.confirm()
  // เพราะ static method ของ antd สร้าง React root แยกนอก <GameProvider> แล้ว <PlayerAvatar>
  // ข้างในจะโยน "useGameState must be used within GameProvider" ทิ้ง = กล่องยืนยันไม่โผล่เลย
  // และผู้ใช้กดซื้อไม่ได้ทั้งปุ่ม (เจอจริงตอนตรวจบนจอมือถือ 2026-09-10)
  const purchaseConfirm = confirming && (
    <Modal
      open
      centered
      title={`ซื้อ "${confirming.nameTh}" ?`}
      okText="ซื้อเลย"
      cancelText="ยกเลิก"
      confirmLoading={busy === confirming.code}
      onCancel={() => setConfirming(null)}
      onOk={async () => {
        await buyFrame(confirming);
        setConfirming(null);
      }}
      width={320}
    >
      {/* ต้องเห็นสามอย่างก่อนจ่าย: หน้าตาจริงหลังใส่กรอบ · ราคา · ยอดที่จะเหลือ
          การซื้อหักเหรียญทันทีและ **ไม่มีเส้นทางคืนเงินในระบบเลย** กรอบแพงสุด 200 เหรียญ
          ≈ ดูโฆษณาเต็มโควตา 20 วัน (1 เหรียญ/คลิป · 10 ครั้ง/24 ชม.) กดพลาดครั้งเดียวจึงแพงมาก
          หมายเหตุ: "ต้องมีหน้ายืนยันไหม" ในเชิงกติกาธุรกิจยังไม่มีใครเคาะ (QA #19) —
          อันนี้เป็นค่าตั้งต้นฝั่ง UI ที่ปลอดภัยกว่า ไม่ใช่การตัดสินกติกาแทนผู้ใช้ */}
      <div style={{ display: 'grid', gap: 10, justifyItems: 'center', padding: '8px 0' }}>
        <PlayerAvatar name={user.publicName} avatar={{ ...avatar, frameCode: confirming.code }} size={72} />
        <div style={{ textAlign: 'center' }}>
          <div style={{ color: HIGHLIGHT, fontWeight: 700, fontSize: 18 }}>{confirming.priceCoins} เหรียญ</div>
          <div style={{ color: INK_MUTED, fontSize: 12 }}>
            เหลือ {user.coins} → {user.coins - confirming.priceCoins} เหรียญ
          </div>
          <div style={{ color: INK_SUBTLE, fontSize: 12, marginTop: 6 }}>
            ซื้อแล้วเป็นของคุณถาวร แต่คืนเหรียญไม่ได้
          </div>
        </div>
      </div>
    </Modal>
  );

  return (
    <Modal open={open} onCancel={onClose} footer={null} title="ปรับแต่งโปรไฟล์" width={420} destroyOnClose>
      <div style={{ display: 'grid', placeItems: 'center', gap: 6, marginBottom: 14 }}>
        <PlayerAvatar name={user.publicName} avatar={avatar} size={88} />
        <Text style={{ color: INK_SUBTLE, fontSize: 12 }}>นี่คือสิ่งที่คนอื่นเห็น</Text>
      </div>

      {/* ชื่อที่คนอื่นเห็น — แยกจากชื่อจริงในบัญชี Google โดยตั้งใจ
          ตารางคะแนนเป็นหน้าสาธารณะที่คนไม่ล็อกอินก็เปิดดูได้ จึงต้องไม่ใช่ชื่อจริง
          ชื่อห้ามซ้ำกันทั้งระบบ (ผู้ใช้เคาะ 2026-09-10) — ฐานข้อมูลเป็นคนตัดสิน ชนกันแล้วได้ 409 */}
      <div style={{ marginBottom: 14 }}>
        <Text style={{ color: INK_MUTED, fontSize: 13 }}>ชื่อที่คนอื่นเห็น</Text>
        <Input.Search
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
          onSearch={saveName}
          enterButton="บันทึก"
          maxLength={20}
          placeholder="ตั้งชื่อของคุณ"
          loading={busy === '__name__'}
          disabled={busy !== null && busy !== '__name__'}
        />
        <Text style={{ color: INK_SUBTLE, fontSize: 11 }}>
          ไทย/อังกฤษ/ตัวเลข/_ 3–20 ตัว · ห้ามซ้ำกับคนอื่น · ชื่อจริงในบัญชี Google ไม่ถูกเปิดเผย
          {user.publicNameSet && ' · เปลี่ยนชื่อต้องใช้การ์ดเปลี่ยนชื่อ 1 ใบ (ยังไม่เปิดขาย)'}
        </Text>
      </div>

      <Segmented
        block
        value={tab}
        onChange={setTab}
        options={[
          { label: 'รูปโปรไฟล์', value: 'avatar' },
          { label: 'กรอบ', value: 'frame' },
        ]}
        style={{ marginBottom: 14 }}
      />

      {loading ? (
        <Spin style={{ display: 'block', margin: '32px auto' }} />
      ) : tab === 'avatar' ? (
        <div style={GRID}>
          {/* letter เป็นตัวเลือกแรกและเป็นค่าตั้งต้น (design.md AV-1/AV-4) — ช่อง "รูป Google" ถูกถอดแล้ว 2026-09-13 */}
          <Tile
            selected={avatar.kind === 'letter'}
            disabled={busy !== null}
            onClick={() => run('letter', () => setAvatarRequest('letter', null))}
            footer={<Text style={{ fontSize: 11, color: INK_MUTED }}>ตัวอักษรแรก</Text>}
          >
            <PlayerAvatar name={user.publicName} avatar={{ kind: 'letter', ref: null }} size={40} />
          </Tile>
          {presets.map((preset) => (
            <Tile
              key={preset}
              selected={avatar.kind === 'preset' && avatar.ref === preset}
              disabled={busy !== null}
              onClick={() => run(preset, () => setAvatarRequest('preset', preset))}
            >
              <PlayerAvatar name={user.publicName} avatar={{ kind: 'preset', ref: preset }} size={40} />
            </Tile>
          ))}
        </div>
      ) : frames.length === 0 ? (
        <Empty description="ยังไม่มีกรอบให้เลือก" />
      ) : (
        <>
          <Tile
            selected={!avatar.frameCode}
            disabled={busy !== null}
            onClick={() => run('__none__', () => setFrameRequest(null))}
            footer={<Text style={{ fontSize: 11, color: INK_MUTED }}>ไม่ใส่กรอบ</Text>}
          >
            <PlayerAvatar name={user.publicName} avatar={{ ...avatar, frameCode: null }} size={40} />
          </Tile>
          <div style={{ ...FRAME_GRID, marginTop: 8 }}>
            {frames.map((frame) => {
              // กรอบรางวัลที่ยังไม่ได้ กดไม่ได้เลย — ได้มาทางเดียวคือติดอันดับตอนปิดฤดูกาล
              const locked = !frame.owned && frame.source === 'rank';
              return (
                <Tile
                  key={frame.code}
                  selected={avatar.frameCode === frame.code}
                  disabled={busy !== null || locked}
                  onClick={() => chooseFrame(frame)}
                  footer={
                    <div style={{ display: 'grid', gap: 2, justifyItems: 'center' }}>
                      <Text style={{ fontSize: 11, color: INK_MUTED }}>{frame.nameTh}</Text>
                      {frame.owned ? (
                        <Tag color="default" style={{ margin: 0, fontSize: 10 }}>
                          <CheckOutlined /> มีแล้ว
                        </Tag>
                      ) : locked ? (
                        <Text style={{ fontSize: 10, color: INK_SUBTLE }}>
                          <LockOutlined /> อันดับ {frame.rankMin}-{frame.rankMax}
                        </Text>
                      ) : (
                        <Text style={{ fontSize: 11, color: HIGHLIGHT }}>{frame.priceCoins} เหรียญ</Text>
                      )}
                    </div>
                  }
                >
                  <PlayerAvatar name={user.publicName} avatar={{ ...avatar, frameCode: frame.code }} size={40} />
                </Tile>
              );
            })}
          </div>
          <Text style={{ display: 'block', marginTop: 12, fontSize: 12, color: INK_SUBTLE }}>
            กรอบที่ซื้อแล้วเป็นของคุณถาวร · กรอบรางวัลได้จากอันดับตอนปิดฤดูกาล
          </Text>
        </>
      )}

      <Button block style={{ marginTop: 16 }} onClick={onClose}>
        เสร็จแล้ว
      </Button>

      {purchaseConfirm}
    </Modal>
  );
}
