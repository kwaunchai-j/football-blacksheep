import { useEffect, useRef, useState } from 'react';
import { Input, Button, Segmented, message } from 'antd';
import { useGameActions, useGameState } from '../gameContexts';
import { fetchAuthConfig, loginWithGoogle, renderGoogleButton } from '../auth';
import { fetchAdConfig, requestAdTicket, claimAdReward, rewardedAdsAvailable } from '../wallet';
import RewardedAdModal from '../components/RewardedAdModal';
import PlayerAvatar from '../components/PlayerAvatar';
import ProfileCustomizeModal from '../components/ProfileCustomizeModal';
import CoinHistoryModal from '../components/CoinHistoryModal';
import ShopModal from '../components/ShopModal';
import { BottomNav, SectionTitle } from '../components/mobile';
import { ACCENT, HIGHLIGHT, INFO, PLUM, INK, INK_MUTED, INK_SUBTLE, ON_SOLID } from '../theme';

// คำอธิบายสั้นตามดีไซน์ mobile — การ์ดต้องอ่านจบในสายตาเดียว ไม่ใช่ย่อหน้า
// "ทายนักเตะบนหัว" ต่างจากสามโหมดบน: เล่นบนเครื่องเดียว ไม่มีห้อง → การ์ดนี้เปิดหน้าตั้งค่าของเกมเลย (opens) ไม่ได้เลือกโหมดของห้อง
const MODE_ICONS = {
  blacksheep: (
    <g fill="none" strokeWidth="2" strokeLinejoin="round">
      <path d="M8 20a4 4 0 0 1-1-7.6A4.5 4.5 0 0 1 15 9a4.5 4.5 0 0 1 8 2 4 4 0 0 1 1 8" />
      <path d="M10 20v5M21 20v5" />
      <ellipse cx="25" cy="15" rx="3" ry="3.5" fill="currentColor" />
    </g>
  ),
  quiz: (
    <g fill="none" strokeWidth="1.8" strokeLinejoin="round" transform="scale(1.33)">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7l4 3-1.5 4.5h-5L8 10z" />
      <path d="M12 3v4M21 10l-5 0M16.5 19l-2-4.5M7.5 19l2-4.5M3 10h5" />
    </g>
  ),
  whoami: (
    <g fill="none" strokeWidth="1.8" strokeLinecap="round" transform="scale(1.33)">
      <circle cx="12" cy="9" r="4" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
      <path d="M10.5 8.5h.01M13.5 8.5h.01" />
    </g>
  ),
  headsup: (
    <g fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" transform="scale(1.33)">
      <circle cx="12" cy="15" r="5.5" />
      <rect x="7" y="2.5" width="10" height="6" rx="1.5" />
      <path d="M12 8.5v1" />
    </g>
  ),
};

const GAME_MODES = [
  { value: 'blacksheep', label: 'แกะดำ', desc: 'ใบ้คำ แล้วจับคนที่ไม่เหมือนใคร · 3–12 คน', tint: ACCENT },
  { value: 'quiz', label: 'ทายคำถามฟุตบอล', desc: 'ตอบเร็วและถูก ได้แต้มเยอะ · 3–12 คน', tint: INFO },
  { value: 'whoami', label: 'ใครคือใคร', desc: 'ทุกคนเห็นตัวตนคุณ ยกเว้นคุณ · 3–12 คน', tint: PLUM },
  { value: 'headsup', label: 'ทายนักเตะบนหัว', desc: 'แปะมือถือที่หน้าผาก ให้เพื่อนใบ้ · 2+ คน', tint: HIGHLIGHT, opens: true, isNew: true },
];

// ปุ่ม Google Sign-In — ใช้ร่วมกันทั้งแท็บสร้างห้องและแจ้งเตือนตอนล็อกอินอยู่แล้ว
function GoogleSignInButton() {
  const containerRef = useRef(null);
  const { setUser } = useGameActions();

  useEffect(() => {
    let cancelled = false;
    fetchAuthConfig()
      .then(({ googleClientId }) => {
        if (cancelled || !googleClientId) return;
        return renderGoogleButton(containerRef.current, googleClientId, async (credential) => {
          try {
            const { user } = await loginWithGoogle(credential);
            setUser(user);
          } catch {
            // ปล่อยผ่าน — ปุ่ม Google เองมี error state ของตัวเองอยู่แล้ว ไม่ต้องซ้อน toast
          }
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [setUser]);

  return <div ref={containerRef} />;
}

// การ์ดเลือกโหมดหนึ่งใบ — เป็น <button> จริง ไม่ใช่ div ที่ผูก onClick ไว้เฉยๆ
// (คีย์บอร์ดกดได้ และสถานะ "เลือกอยู่" บอกผ่าน aria-pressed ไม่ใช่แค่สี)
function GameModeCard({ mode, selected, onSelect }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: 8,
        minHeight: 132,
        padding: 14,
        borderRadius: 18,
        border: `2px solid ${selected ? ACCENT : 'transparent'}`,
        background: 'var(--surface)',
        color: INK,
        font: 'inherit',
        textAlign: 'left',
        cursor: 'pointer',
        position: 'relative',
      }}
    >
      {mode.isNew && (
        <span style={{ position: 'absolute', top: 12, right: 12, fontSize: 10, fontWeight: 600, background: HIGHLIGHT, color: ON_SOLID, padding: '0 6px', borderRadius: 6, lineHeight: '16px' }}>
          ใหม่
        </span>
      )}
      <div style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--surface-alt)', display: 'grid', placeItems: 'center', color: mode.tint }}>
        <svg width="24" height="24" viewBox="0 0 32 32" stroke="currentColor" aria-hidden="true">
          {MODE_ICONS[mode.value]}
        </svg>
      </div>
      <span style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.25 }}>{mode.label}</span>
      <span style={{ fontSize: 12, color: INK_MUTED, lineHeight: 1.35 }}>{mode.desc}</span>
    </button>
  );
}

// ส่วนหัวหน้าแรก: สมาชิก = อวาตาร์จริง (<PlayerAvatar> ตัวเดียวกับในเกม) + ชื่อ + ยอดเหรียญ · guest = ชื่อแอป
function HomeHeader({ user, onProfile, onHistory }) {
  if (!user) {
    return (
      <header className="m-header">
        <span style={{ fontSize: 12, color: INK_MUTED }}>เล่นเป็น guest</span>
        <div style={{ fontSize: 16, fontWeight: 600 }}>ยินดีต้อนรับ</div>
      </header>
    );
  }
  return (
    <header className="m-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
      <button
        type="button"
        onClick={onProfile}
        aria-label="ปรับแต่งโปรไฟล์"
        style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, padding: 0, border: 0, background: 'none', color: INK, font: 'inherit', textAlign: 'left', cursor: 'pointer' }}
      >
        <PlayerAvatar name={user.publicName || user.displayName} avatar={user.avatar} size={40} />
        <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <span style={{ fontSize: 12, color: INK_MUTED, lineHeight: 1.2 }}>สวัสดี</span>
          <span style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {user.publicName || user.displayName}
          </span>
        </span>
      </button>
      {/* กดที่ยอดเหรียญ = เปิดประวัติเหรียญ (design.md §3.10) */}
      <button
        type="button"
        onClick={onHistory}
        aria-label={`เหรียญ ${user.coins} ดูประวัติเหรียญ`}
        style={{ display: 'flex', alignItems: 'center', gap: 6, height: 40, padding: '0 14px', borderRadius: 20, border: '1px solid var(--border)', background: 'var(--surface)', color: INK, font: 'inherit', fontSize: 15, fontWeight: 600, cursor: 'pointer', flex: '0 0 auto' }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={HIGHLIGHT} strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v10M9.5 9.5h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4" />
        </svg>
        {user.coins}
        <span style={{ color: INK_MUTED, fontWeight: 400 }}>›</span>
      </button>
    </header>
  );
}

export default function HomeScreen() {
  const { createRoom, joinRoom, setCoins, joinQueue, goLeaderboard, goHeadsUp } = useGameActions();
  const { user, authChecked } = useGameState();
  const [gameMode, setGameMode] = useState('blacksheep');
  const [clueRounds, setClueRounds] = useState(3);
  // 'standard' ฟรี · 'hard' หัวห้องจ่าย 2 เหรียญตอนเริ่มเกม (หรือมีสิทธิ์ถาวร) — guest เลือกไม่ได้ (ไม่มีกระเป๋าเหรียญ)
  const [difficulty, setDifficulty] = useState('standard');
  const [joining, setJoining] = useState(false); // แสดงช่องใส่รหัสห้องหรือยัง
  const [joinCode, setJoinCode] = useState('');
  const [adConfig, setAdConfig] = useState(null);
  const [watchingAd, setWatchingAd] = useState(false); // กล่องโฆษณาแลกเหรียญของสมาชิกเปิดอยู่ไหม
  const [customizing, setCustomizing] = useState(false);
  const [showingHistory, setShowingHistory] = useState(false);
  const [shopping, setShopping] = useState(false);
  const signInRef = useRef(null);

  // ชื่อในห้องไม่มีให้พิมพ์อีกแล้ว (design.md PN-12 · เคาะ 2026-09-12 รอบสอง) — server กำหนดเอง:
  // สมาชิกใช้ชื่อสาธารณะ (publicName) เสมอ · guest ได้ guest<เลข> ตอนเข้าห้อง
  // ปิดช่องเลี่ยงกฎห้ามซ้ำในห้อง และคนอื่นเห็นชื่อเดียวกับบนตารางคะแนน

  useEffect(() => {
    fetchAdConfig()
      .then(setAdConfig)
      .catch(() => setAdConfig(null));
  }, []);

  // /api/ads/config ตอบ { rewarded, display } เสมอ (DA-4) — หน้านี้สนใจแค่ rewarded (ปุ่มดูโฆษณาแลกเหรียญของสมาชิก)
  // สวิตช์ปิดหรือไม่มี provider = ซ่อนปุ่มดูโฆษณาทั้งหมด ไม่ใช่วาดแล้วกดไม่ได้ (design.md AD-2)
  const rewardedConfig = adConfig?.rewarded ?? null;
  const adsAvailable = rewardedAdsAvailable(rewardedConfig);

  const handleAdSuccess = (result) => {
    setCoins(result.balance);
    message.success(`ได้รับ ${result.coins} เหรียญ (คงเหลือ ${result.balance})`);
    setWatchingAd(false);
  };

  // สร้างห้องฟรีสำหรับทุกคน (เคาะ 2026-09-12) — ไม่มีโฆษณาหรือการล็อกอินคั่นกลาง
  const handleCreate = () => {
    createRoom(gameMode, gameMode === 'blacksheep' ? clueRounds : undefined, user ? difficulty : 'standard');
  };

  const handleJoin = () => {
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    joinRoom(code);
  };

  // ร้านค้า/โปรไฟล์ต้องมีบัญชี — guest พาไปที่ปุ่ม Google แทนที่จะเปิดกล่องที่ใช้ไม่ได้
  const openMemberOnly = (open) => {
    if (user) {
      open();
      return;
    }
    message.info('เข้าสู่ระบบด้วย Google ก่อนจึงจะใช้ส่วนนี้ได้');
    signInRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const queueDisabled = !user || (user.coins ?? 0) < 2;

  return (
    <div className="m-screen">
      {authChecked && (
        <HomeHeader user={user} onProfile={() => setCustomizing(true)} onHistory={() => setShowingHistory(true)} />
      )}

      <section style={{ padding: '12px 20px 4px' }}>
        <h1 style={{ margin: 0, fontSize: 30, fontWeight: 700, lineHeight: 1.2 }}>แกะดำฟุตบอล</h1>
        <p style={{ margin: '4px 0 0', fontSize: 15, color: INK_MUTED }}>เลือกเกม แล้วชวนเพื่อนมาเล่นกัน</p>
      </section>

      <div className="m-body">
        <SectionTitle>เลือกเกม</SectionTitle>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          {GAME_MODES.map((m) => (
            <GameModeCard key={m.value} mode={m} selected={!m.opens && gameMode === m.value} onSelect={() => (m.opens ? goHeadsUp() : setGameMode(m.value))} />
          ))}
        </div>

        {gameMode === 'blacksheep' && (
          <>
            <div style={{ height: 6 }} />
            <SectionTitle>จำนวนรอบใบ้ (ก่อนเปิดโหวต)</SectionTitle>
            <Segmented
              block
              size="large"
              value={clueRounds}
              onChange={setClueRounds}
              options={[
                { label: '3 รอบ', value: 3 },
                { label: '5 รอบ', value: 5 },
                { label: '7 รอบ', value: 7 },
              ]}
            />
          </>
        )}

        {/* ระดับความยาก — requirement.md F-10: มาตรฐานฟรีตลอดไป · ยาก 2 เหรียญ/เกม หรือ 100 ปลดถาวร */}
        {authChecked && user && (
          <>
            <div style={{ height: 6 }} />
            <SectionTitle>ระดับความยาก</SectionTitle>
            <Segmented
              block
              size="large"
              value={difficulty}
              onChange={setDifficulty}
              options={[
                { label: 'มาตรฐาน (ฟรี)', value: 'standard' },
                { label: 'ยาก · 2 เหรียญ/เกม', value: 'hard' },
              ]}
            />
          </>
        )}

        <div style={{ height: 8 }} />

        {/* คิวสุ่มหาผู้เล่น (requirement.md F-11) — สมาชิกเท่านั้นโดยเจตนา: คิวเป็นเหตุให้สมัคร · guest เห็นแต่กดไม่ได้ (T-1106) */}
        {authChecked && (
          <>
            <Button type="primary" block className="m-cta" disabled={queueDisabled} onClick={joinQueue}>
              {user && (user.coins ?? 0) < 2 ? 'เหรียญไม่พอ (ต้องมี 2)' : 'สุ่มหาผู้เล่น · 2 เหรียญ'}
            </Button>
            <p style={{ margin: 0, fontSize: 12, color: INK_MUTED, textAlign: 'center', lineHeight: 1.4 }}>
              {user
                ? 'ครบ 3 คนเกมเริ่มทันที (แกะดำ ระดับมาตรฐาน) · หักเหรียญตอนเกมเริ่มจริง รอคิวฟรี'
                : 'เข้าสู่ระบบด้วย Google เพื่อใช้คิว — guest สร้างห้องหรือใส่รหัสห้องได้ตามปกติ'}
            </p>
          </>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <Button block className="m-secondary" onClick={handleCreate}>
            สร้างห้อง
          </Button>
          <Button block className="m-secondary" aria-expanded={joining} onClick={() => setJoining((v) => !v)}>
            ใส่รหัสห้อง
          </Button>
        </div>

        {joining && (
          <div className="m-input-row">
            <Input
              placeholder="รหัสห้อง 5 ตัวอักษร"
              aria-label="รหัสห้อง"
              maxLength={5}
              autoFocus
              style={{ textTransform: 'uppercase', letterSpacing: 3, fontWeight: 700 }}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              onPressEnter={handleJoin}
            />
            <Button type="primary" className="m-send" aria-label="เข้าร่วมห้อง" disabled={!joinCode.trim()} onClick={handleJoin}>
              เข้า
            </Button>
          </div>
        )}

        <p style={{ margin: 0, fontSize: 12, color: INK_SUBTLE, textAlign: 'center' }}>
          {user ? (
            <>เล่นในชื่อ <strong style={{ color: INK }}>{user.publicName}</strong> (เปลี่ยนได้ที่โปรไฟล์)</>
          ) : (
            'คุณจะได้ชื่อ guest ตามด้วยตัวเลขตอนเข้าห้อง'
          )}
        </p>

        {authChecked && user && adsAvailable && (
          <Button block className="m-secondary" onClick={() => setWatchingAd(true)}>
            ดูโฆษณา +{rewardedConfig.coins} เหรียญ
          </Button>
        )}

        {/* ปุ่ม Google วาดที่เดียวในหน้านี้ — google.accounts.id.initialize() ห้ามถูกเรียกซ้อนกันสองจุด */}
        {authChecked && !user && (
          <div ref={signInRef} className="m-card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, color: INK_SUBTLE, textAlign: 'center' }}>
              เข้าสู่ระบบด้วย Google เพื่อเก็บสถิติ ตั้งชื่อเอง ใช้ร้านค้า และขึ้นกระดานผู้นำ
            </span>
            <GoogleSignInButton />
          </div>
        )}
      </div>

      <BottomNav
        active="home"
        onHome={() => {}}
        onRank={goLeaderboard}
        onShop={() => openMemberOnly(() => setShopping(true))}
        onProfile={() => openMemberOnly(() => setCustomizing(true))}
      />

      <RewardedAdModal
        open={watchingAd}
        onCancel={() => setWatchingAd(false)}
        onSuccess={handleAdSuccess}
        requestTicket={requestAdTicket}
        claimReward={claimAdReward}
      />
      {user && (
        <>
          <ProfileCustomizeModal open={customizing} onClose={() => setCustomizing(false)} />
          <CoinHistoryModal open={showingHistory} onClose={() => setShowingHistory(false)} />
          <ShopModal open={shopping} onClose={() => setShopping(false)} />
        </>
      )}
    </div>
  );
}
