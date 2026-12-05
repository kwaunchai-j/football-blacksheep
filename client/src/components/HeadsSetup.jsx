import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Modal, message } from 'antd';
import { CheckOutlined, LockOutlined } from '@ant-design/icons';
import { useGameActions, useGameState } from '../gameContexts';
import { fetchAdConfig, requestAdTicket, claimAdReward, rewardedAdsAvailable, purchaseItem } from '../wallet';
import { fetchHeadsCategories, headsItemCode, TIME_OPTIONS } from '../headsup';
import RewardedAdModal from './RewardedAdModal';
import HeadsAvatar from './HeadsAvatar';
import { SectionTitle } from './mobile';
import { ACCENT, HIGHLIGHT, INK_MUTED, INK_SUBTLE, ON_SOLID } from '../theme';

function newIdempotencyKey() {
  return window.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

const CoinIcon = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={HIGHLIGHT} strokeWidth="2.2" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v10M9.5 9.5h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4" />
  </svg>
);

// หน้าตั้งค่าก่อนเล่น: เวลาต่อรอบ · เลือกหมวด · ปลดล็อคหมวดที่เสียเหรียญ
// สิทธิ์จริงตัดสินที่ server (POST /api/headsup/deck) — หน้านี้แค่บอกผู้ใช้ว่าอะไรปลดแล้ว/ยัง
export default function HeadsSetup({ seconds, setSeconds, onStart, onBack, starting }) {
  const { user } = useGameState();
  const { setCoins } = useGameActions();
  const [categories, setCategories] = useState(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState([]);
  const [buying, setBuying] = useState(null); // หมวดที่กำลังเปิดกล่องปลดล็อค
  const [paying, setPaying] = useState(false);
  const [adConfig, setAdConfig] = useState(null);
  const [watchingAd, setWatchingAd] = useState(false);
  const defaultedRef = useRef(false);
  const userId = user?.id ?? null;

  const load = useCallback(async () => {
    try {
      const { categories: list } = await fetchHeadsCategories();
      setCategories(list);
      setError('');
      // เลือกเริ่มต้น 2 หมวดแรกที่เล่นได้ (ครั้งแรกเท่านั้น — หลังจากนั้นเป็นของผู้ใช้) · หมวดที่หายไปจากรายการถูกถอดออก
      setPicked((cur) => {
        const owned = list.filter((c) => c.owned).map((c) => c.code);
        if (!defaultedRef.current) {
          defaultedRef.current = true;
          return owned.slice(0, 2);
        }
        return cur.filter((code) => owned.includes(code));
      });
    } catch (err) {
      setError(err.message);
    }
  }, []);

  // โหลดใหม่เมื่อสถานะล็อกอินเปลี่ยน — owned ขึ้นกับบัญชี
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load, userId]);

  useEffect(() => {
    fetchAdConfig()
      .then(setAdConfig)
      .catch(() => setAdConfig(null));
  }, []);

  const rewarded = adConfig?.rewarded ?? null;
  const adsAvailable = Boolean(user) && rewardedAdsAvailable(rewarded);

  const toggle = (code) => setPicked((cur) => (cur.includes(code) ? cur.filter((c) => c !== code) : [...cur, code]));

  const confirmBuy = async () => {
    if (!buying) return;
    setPaying(true);
    try {
      // 1 ความตั้งใจซื้อ = 1 key — กดซ้ำ/เน็ตกระตุกแล้ว retry ด้วย key เดิมจะหักครั้งเดียว (IT-3)
      const res = await purchaseItem(headsItemCode(buying.code), newIdempotencyKey());
      setCoins(res.balance);
      message.success(`ปลดล็อค “${buying.nameTh}” แล้ว`);
      const code = buying.code;
      setBuying(null);
      await load();
      setPicked((cur) => (cur.includes(code) ? cur : [...cur, code]));
    } catch (err) {
      message.error(err.message);
    } finally {
      setPaying(false);
    }
  };

  const owned = (categories ?? []).filter((c) => c.owned);
  const locked = (categories ?? []).filter((c) => !c.owned);
  const enough = user && buying ? (user.coins ?? 0) >= buying.priceCoins : false;

  return (
    <div className="m-screen">
      <header className="m-header" style={{ display: 'flex', alignItems: 'center', gap: 8, paddingLeft: 12 }}>
        <button type="button" className="m-ico-btn" aria-label="กลับหน้าแรก" onClick={onBack}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: 17, fontWeight: 600 }}>ทายนักเตะบนหัว</span>
          <span style={{ fontSize: 12, color: INK_MUTED }}>แปะมือถือที่หน้าผาก ให้เพื่อนใบ้</span>
        </div>
        {user && (
          <span className="m-pill">
            <CoinIcon />
            {user.coins}
          </span>
        )}
      </header>

      <div className="m-body" style={{ gap: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          <div className="m-card" style={{ padding: '10px 12px', borderRadius: 14, display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: '#9cc795' }}>
            <span aria-hidden="true">↓</span> ก้มหัว = ถูก
          </div>
          <div className="m-card" style={{ padding: '10px 12px', borderRadius: 14, display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: INK_MUTED }}>
            <span aria-hidden="true">↑</span> เงยหัว = ผ่าน
          </div>
        </div>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionTitle>เวลาต่อรอบ</SectionTitle>
          <div
            role="group"
            aria-label="เวลาต่อรอบ"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 4, padding: 4, borderRadius: 14, background: 'var(--surface)' }}
          >
            {TIME_OPTIONS.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={seconds === t}
                onClick={() => setSeconds(t)}
                style={{
                  height: 44, border: 0, borderRadius: 10, fontFamily: 'inherit', fontSize: 15, cursor: 'pointer',
                  background: seconds === t ? 'var(--border)' : 'transparent', color: seconds === t ? 'var(--ink)' : INK_MUTED,
                  fontWeight: seconds === t ? 600 : 400,
                }}
              >
                {t} วิ
              </button>
            ))}
          </div>
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <SectionTitle>เลือกหมวดนักเตะ</SectionTitle>
            <span style={{ fontSize: 12, color: INK_MUTED }}>เลือกแล้ว {picked.length} หมวด</span>
          </div>

          {error && <span style={{ fontSize: 14, color: '#d4685c' }}>{error}</span>}
          {categories === null && !error && <span style={{ fontSize: 14, color: INK_SUBTLE }}>กำลังโหลดหมวด...</span>}
          {categories !== null && categories.length === 0 && (
            <span style={{ fontSize: 14, color: INK_SUBTLE }}>ยังไม่มีหมวดนักเตะ — แอดมินเพิ่มได้ที่หน้าแอดมิน</span>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
            {owned.map((c) => {
              const on = picked.includes(c.code);
              return (
                <button
                  key={c.code}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(c.code)}
                  style={{
                    position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '12px 8px',
                    borderRadius: 18, border: `2px solid ${on ? ACCENT : 'var(--border)'}`, background: 'var(--surface)', color: 'var(--ink)',
                    fontFamily: 'inherit', cursor: 'pointer',
                  }}
                >
                  <HeadsAvatar category={c} />
                  <span style={{ fontSize: 15, fontWeight: 600, textAlign: 'center' }}>{c.nameTh}</span>
                  <span style={{ fontSize: 12, color: INK_MUTED, textAlign: 'center' }}>{c.subtitle}</span>
                  {on && (
                    <span style={{ position: 'absolute', top: 8, right: 8, width: 22, height: 22, borderRadius: '50%', background: ACCENT, color: ON_SOLID, display: 'grid', placeItems: 'center', fontSize: 12 }}>
                      <CheckOutlined />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {locked.length > 0 && (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <LockOutlined style={{ color: HIGHLIGHT }} />
              <SectionTitle>ปลดล็อคด้วยเหรียญ</SectionTitle>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
              {locked.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  aria-label={`ปลดล็อค ${c.nameTh} ราคา ${c.priceCoins} เหรียญ`}
                  onClick={() => setBuying(c)}
                  style={{
                    position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '12px 8px',
                    borderRadius: 18, border: '2px dashed var(--border)', background: '#1c1d22', color: 'var(--ink)',
                    fontFamily: 'inherit', cursor: 'pointer',
                  }}
                >
                  <span style={{ opacity: 0.45, display: 'grid' }}>
                    <HeadsAvatar category={c} />
                  </span>
                  <span style={{ position: 'absolute', top: 8, right: 8, color: HIGHLIGHT }}>
                    <LockOutlined />
                  </span>
                  <span style={{ fontSize: 15, fontWeight: 600, textAlign: 'center' }}>{c.nameTh}</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13, color: HIGHLIGHT }}>
                    <CoinIcon size={14} />
                    {c.priceCoins} เหรียญ
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      <footer className="m-footer">
        <Button type="primary" block className="m-cta" disabled={picked.length === 0 || starting} loading={starting} onClick={() => onStart(picked)}>
          เริ่มเลย
        </Button>
        <span style={{ fontSize: 12, color: INK_MUTED, textAlign: 'center' }}>
          {picked.length === 0 ? 'เลือกอย่างน้อย 1 หมวด' : 'เล่นบนเครื่องเดียว · หมุนจอเป็นแนวนอนตอนเริ่ม'}
        </span>
      </footer>

      {/* กล่องยืนยันปลดล็อค — ต้องเป็น <Modal> ในทรีนี้ ห้าม Modal.confirm() (เหตุผลเดียวกับ LobbyScreen: static method หลุดจาก ConfigProvider/GameProvider) */}
      <Modal
        open={Boolean(buying)}
        centered
        title="ปลดล็อคหมวด"
        okText="ปลดล็อคเลย"
        cancelText="ยกเลิก"
        okButtonProps={{ disabled: !user || !enough, loading: paying }}
        onCancel={() => setBuying(null)}
        onOk={confirmBuy}
      >
        {buying && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textAlign: 'center' }}>
            <HeadsAvatar category={buying} size={110} />
            <strong style={{ fontSize: 20 }}>{buying.nameTh}</strong>
            <span style={{ fontSize: 13, color: INK_MUTED }}>{buying.subtitle ? `${buying.subtitle} · ` : ''}ปลดล็อคถาวร เล่นได้ทุกรอบ</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 18, fontWeight: 700, color: HIGHLIGHT }}>
              <CoinIcon size={18} />
              {buying.priceCoins} เหรียญ
            </span>
            {!user ? (
              <span style={{ fontSize: 13, color: '#d4685c' }}>ต้องเข้าสู่ระบบด้วย Google ที่หน้าแรกก่อนจึงจะปลดล็อคได้</span>
            ) : (
              <>
                <span style={{ fontSize: 13, color: enough ? INK_MUTED : '#d4685c' }}>
                  คุณมี {user.coins ?? 0} เหรียญ{enough ? '' : ' — ยังไม่พอ'}
                </span>
                {!enough && adsAvailable && (
                  <Button onClick={() => setWatchingAd(true)}>เหรียญไม่พอ? ดูโฆษณารับเหรียญ</Button>
                )}
              </>
            )}
          </div>
        )}
      </Modal>

      <RewardedAdModal
        open={watchingAd}
        onCancel={() => setWatchingAd(false)}
        onSuccess={(result) => {
          setCoins(result.balance);
          message.success(`ได้รับ ${result.coins} เหรียญ (คงเหลือ ${result.balance})`);
          setWatchingAd(false);
        }}
        requestTicket={requestAdTicket}
        claimReward={claimAdReward}
      />
    </div>
  );
}
