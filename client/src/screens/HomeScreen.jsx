import { useCallback, useEffect, useRef, useState } from 'react';
import { Card, Input, Button, Typography, Space, Segmented, message } from 'antd';
import {
  PlusCircleOutlined,
  LoginOutlined,
  LogoutOutlined,
  PlayCircleOutlined,
  CheckOutlined,
  SmileOutlined,
} from '@ant-design/icons';
import { useGameActions, useGameState } from '../GameContext';
import { fetchAuthConfig, loginWithGoogle, renderGoogleButton } from '../auth';
import {
  fetchAdConfig,
  requestAdTicket,
  claimAdReward,
  requestGuestRoomTicket,
  claimGuestRoomPass,
} from '../wallet';
import RewardedAdModal from '../components/RewardedAdModal';
import PlayerAvatar from '../components/PlayerAvatar';
import ProfileCustomizeModal from '../components/ProfileCustomizeModal';
import { generateGuestNickname } from '../socket';
import { ACCENT, HIGHLIGHT, INFO, PLUM, INK, INK_MUTED, INK_SUBTLE, SURFACE_ALT } from '../theme';

const { Paragraph, Text } = Typography;

// คำอธิบายสั้นลงจากเดิมทั้งสามโหมด — การ์ดต้องอ่านจบในสายตาเดียว ไม่ใช่ย่อหน้า
const GAME_MODES = [
  { value: 'blacksheep', emoji: '🐑', label: 'แกะดำฟุตบอล', desc: 'ใบ้คำสั้นๆ แล้วจับให้ได้ว่าใครไม่เหมือนคนอื่น', players: '3-12 คน', tint: ACCENT },
  { value: 'quiz', emoji: '⚽', label: 'ทายคำถามฟุตบอล', desc: 'ตอบเร็วและถูก ได้แต้มเยอะกว่า', players: '3-12 คน', tint: INFO },
  { value: 'whoami', emoji: '🕵️', label: 'ใครคือใคร', desc: 'ทุกคนเห็นตัวตนคุณ ยกเว้นตัวคุณเอง', players: '3-12 คน', tint: PLUM },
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
    <button type="button" className="selectable-card" aria-pressed={selected} onClick={onSelect}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div
          style={{
            flex: '0 0 auto',
            width: 46,
            height: 46,
            borderRadius: 12,
            display: 'grid',
            placeItems: 'center',
            fontSize: 24,
            background: `${mode.tint}1a`,
          }}
        >
          {mode.emoji}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontWeight: 600, color: INK }}>{mode.label}</span>
            <span style={{ fontSize: 12, color: INK_SUBTLE }}>{mode.players}</span>
          </div>
          <div style={{ fontSize: 13, color: INK_MUTED, marginTop: 2 }}>{mode.desc}</div>
        </div>
        {selected && <CheckOutlined style={{ color: ACCENT, fontSize: 16 }} />}
      </div>
    </button>
  );
}

// การ์ดโปรไฟล์ของคนที่ล็อกอินอยู่
// เดิมเป็นข้อความบรรทัดเดียว "👋 ชื่อ [tag เหรียญ]" ปนกับปุ่มในแถวเดียวกัน อ่านยากและไม่มีลำดับความสำคัญ
// ใหม่: อวาตาร์จริง (<PlayerAvatar> ตัวเดียวกับที่ใช้ในเกม จึงเห็นรูป+กรอบตรงกับที่คนอื่นเห็นเป๊ะ)
// · ชื่อ + อีเมลเป็นบล็อกเดียว · ยอดเหรียญเป็นตัวเลขใหญ่แยกออกมาให้เห็นทันที
// · ปุ่มลงไปอยู่แถวล่างเต็มความกว้าง กดง่ายบนมือถือ ไม่เบียดกับชื่อที่ยาว
function ProfileCard({ user, adCoins, onWatchAd }) {
  const { logout } = useGameActions();
  const [customizing, setCustomizing] = useState(false);

  return (
    <Card className="panel" size="small" styles={{ body: { padding: 14 } }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <button
          type="button"
          onClick={() => setCustomizing(true)}
          title="ปรับแต่งโปรไฟล์"
          style={{ padding: 0, border: 'none', background: 'none', cursor: 'pointer', lineHeight: 0 }}
        >
          <PlayerAvatar name={user.displayName} avatar={user.avatar} size={44} />
        </button>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontWeight: 600,
              color: INK,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {user.displayName}
          </div>
          {user.email && (
            <div
              style={{
                fontSize: 12,
                color: INK_SUBTLE,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {user.email}
            </div>
          )}
        </div>

        <div style={{ flex: '0 0 auto', textAlign: 'right' }}>
          <div style={{ fontSize: 20, fontWeight: 700, color: HIGHLIGHT, lineHeight: 1.1 }}>{user.coins}</div>
          <div style={{ fontSize: 11, color: INK_SUBTLE }}>เหรียญ</div>
        </div>
      </div>

      {/* ต้อง wrap: สามปุ่มนี้เรียงเป็นแถวเดียวไม่พอบนจอมือถือ (ที่ 390px ปุ่มสุดท้ายล้นออกนอกจอ
          ~75px และหน้าเลื่อนแนวนอนได้ — วัดจริงที่ viewport 386px เมื่อ 2026-09-10)
          flex-basis 130px ทำให้ยุบเป็นสองแถวเองเมื่อที่ไม่พอ และกลับมาเรียงแถวเดียวบนจอกว้าง
          minWidth: 0 จำเป็นกับ flex item ที่มีข้อความยาว ไม่งั้นมันไม่ยอมหดต่ำกว่าความกว้างของข้อความ */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        {adCoins !== null && (
          <div style={{ flex: '1 1 130px', minWidth: 0 }}>
            <Button block icon={<PlayCircleOutlined />} onClick={onWatchAd}>
              ดูโฆษณา +{adCoins}
            </Button>
          </div>
        )}
        <div style={{ flex: '1 1 130px', minWidth: 0 }}>
          <Button block icon={<SmileOutlined />} onClick={() => setCustomizing(true)}>
            ปรับแต่งโปรไฟล์
          </Button>
        </div>
        <div style={{ flex: '1 1 130px', minWidth: 0 }}>
          <Button block icon={<LogoutOutlined />} onClick={logout}>
            ออกจากระบบ
          </Button>
        </div>
      </div>

      <ProfileCustomizeModal open={customizing} onClose={() => setCustomizing(false)} />
    </Card>
  );
}

// แถวชื่อ guest + ปุ่มสุ่มใหม่ ใช้ซ้ำทั้งตอนสร้างห้องและตอนเข้าร่วมห้อง
function GuestNicknameRow({ label, nickname, onShuffle }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        background: SURFACE_ALT,
        borderRadius: 12,
        padding: '10px 12px',
      }}
    >
      <Text style={{ color: INK_MUTED, fontSize: 13 }}>
        {label} <Text strong style={{ color: INK }}>{nickname}</Text>
      </Text>
      <Button size="small" onClick={onShuffle}>
        สุ่มใหม่
      </Button>
    </div>
  );
}

// ตัวเลือกโหมด + จำนวนรอบใบ้ ใช้ร่วมกันทั้งทางของสมาชิกและทางของ guest
function RoomOptions({ gameMode, setGameMode, clueRounds, setClueRounds }) {
  return (
    <>
      <Text style={{ color: INK_MUTED, fontSize: 13 }}>เลือกเกม</Text>
      <div style={{ display: 'grid', gap: 8 }}>
        {GAME_MODES.map((m) => (
          <GameModeCard
            key={m.value}
            mode={m}
            selected={gameMode === m.value}
            onSelect={() => setGameMode(m.value)}
          />
        ))}
      </div>

      {gameMode === 'blacksheep' && (
        <>
          <Text style={{ color: INK_MUTED, fontSize: 13 }}>จำนวนรอบใบ้ (ก่อนเปิดโหวต)</Text>
          <Segmented
            block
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
    </>
  );
}

export default function HomeScreen() {
  const { createRoom, joinRoom, setCoins, setGuestRoomPass } = useGameActions();
  const { user, authChecked, guestRoomPass, pid } = useGameState();
  const [tab, setTab] = useState('create');
  const [gameMode, setGameMode] = useState('blacksheep');
  const [clueRounds, setClueRounds] = useState(3);
  const [createNickname, setCreateNickname] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinNickname, setJoinNickname] = useState('');
  const [guestNickname, setGuestNickname] = useState(generateGuestNickname);
  const [adConfig, setAdConfig] = useState(null);
  const [adPurpose, setAdPurpose] = useState(null); // null | 'coins' | 'guest-room'

  // เติมชื่อเล่นให้อัตโนมัติด้วย publicName ไม่ใช่ displayName — displayName คือชื่อ-นามสกุลจริง
  // จาก Google และชื่อเล่นตัวนี้ถูก broadcast ให้ทุกคนในห้องเห็น การเติมชื่อจริงให้โดยอัตโนมัติ
  // = สมาชิกเปิดเผยชื่อจริงให้คนแปลกหน้าทั้งห้องโดยไม่ได้ตั้งใจ (คลาสเดียวกับ security.md #7)
  useEffect(() => {
    if (user) setCreateNickname((prev) => prev || user.publicName);
  }, [user]);

  useEffect(() => {
    fetchAdConfig()
      .then(setAdConfig)
      .catch(() => setAdConfig(null));
  }, []);

  // provider = null แปลว่าปิดระบบโฆษณาไว้ ต้องซ่อนทุกปุ่มที่พาไปทางตัน
  const adsAvailable = Boolean(adConfig?.provider);

  const requestTicket = useCallback(
    () => (adPurpose === 'coins' ? requestAdTicket() : requestGuestRoomTicket(pid)),
    [adPurpose, pid]
  );

  const claimTicket = useCallback(
    (ticket) => (adPurpose === 'coins' ? claimAdReward(ticket) : claimGuestRoomPass(pid, ticket)),
    [adPurpose, pid]
  );

  const handleAdSuccess = (result) => {
    if (adPurpose === 'coins') {
      setCoins(result.balance);
      message.success(`ได้รับ ${result.coins} เหรียญ (คงเหลือ ${result.balance})`);
    } else {
      setGuestRoomPass(result.pass);
      message.success('ได้สิทธิ์สร้างห้องแล้ว กดสร้างห้องได้เลย');
    }
    setAdPurpose(null);
  };

  const handleCreate = () => {
    const nickname = createNickname.trim();
    if (!nickname) return;
    createRoom(nickname, gameMode, gameMode === 'blacksheep' ? clueRounds : undefined);
  };

  // guest ไม่พิมพ์ชื่อเอง — ใช้ชื่อที่ระบบสุ่มให้ (กติกาเดียวกับตอนเข้าร่วมห้อง)
  const handleGuestCreate = () => {
    createRoom(guestNickname, gameMode, gameMode === 'blacksheep' ? clueRounds : undefined);
  };

  const handleJoin = () => {
    const code = joinCode.trim().toUpperCase();
    const nickname = user ? joinNickname.trim() : guestNickname;
    if (!code || !nickname) return;
    joinRoom(code, nickname);
  };

  return (
    <Space direction="vertical" size={14} style={{ width: '100%' }}>
      {/* หัวเรื่องใหญ่ "ใครคือแกะดำ?" ถูกตัดออก — ชื่อแอปอยู่บน header อยู่แล้ว มันพูดถึงโหมดเดียว
          ทั้งที่มีสามโหมด และมันดันการ์ดเลือกเกมซึ่งเป็นสิ่งเดียวที่คนเข้ามาเพื่อกด ให้ตกใต้ fold บนมือถือ */}
      <Paragraph style={{ color: INK_MUTED, margin: 0, fontSize: 13 }}>
        เกมปาร์ตี้เล่นกับเพื่อน 3-12 คน สร้างห้องแล้วแชร์รหัสให้เพื่อนเข้ามา
      </Paragraph>

      {/* แสดงเฉพาะตอนล็อกอินอยู่ — ปุ่ม Google สำหรับคนที่ยังไม่ล็อกอินอยู่ในแท็บ "สร้างห้อง" อยู่แล้ว
          (ไม่ซ้ำปุ่มที่นี่ ไม่งั้น google.accounts.id.initialize() จะถูกเรียกซ้อนกันสองจุด) */}
      {authChecked && user && (
        <ProfileCard
          user={user}
          adCoins={adsAvailable ? adConfig.coins : null}
          onWatchAd={() => setAdPurpose('coins')}
        />
      )}

      <Card className="panel tone-accent">
        <Segmented
          block
          size="large"
          value={tab}
          onChange={setTab}
          options={[
            { label: 'สร้างห้อง', value: 'create', icon: <PlusCircleOutlined /> },
            { label: 'เข้าร่วมห้อง', value: 'join', icon: <LoginOutlined /> },
          ]}
          style={{ marginBottom: 18 }}
        />

        {tab === 'create' ? (
          !authChecked ? (
            // รอเช็ค /api/auth/me ให้จบก่อน — กันจอกระพริบ "ต้องเข้าสู่ระบบก่อน" ให้คนที่ล็อกอินค้างอยู่แล้วเห็นแวบนึงทุกครั้ง
            <div style={{ padding: '24px 0' }} />
          ) : !user ? (
            <Space direction="vertical" style={{ width: '100%' }} size={12}>
              <RoomOptions
                gameMode={gameMode}
                setGameMode={setGameMode}
                clueRounds={clueRounds}
                setClueRounds={setClueRounds}
              />

              <GuestNicknameRow
                label="สร้างในชื่อ"
                nickname={guestNickname}
                onShuffle={() => setGuestNickname(generateGuestNickname())}
              />

              {!adsAvailable ? (
                <Text style={{ color: INK_MUTED, textAlign: 'center', fontSize: 13 }}>
                  ตอนนี้ต้องเข้าสู่ระบบด้วย Google ก่อนถึงจะสร้างห้องได้ (เข้าร่วมห้องคนอื่นได้ฟรีโดยไม่ต้องล็อกอิน)
                </Text>
              ) : guestRoomPass ? (
                <Button type="primary" size="large" block onClick={handleGuestCreate}>
                  สร้างห้องใหม่ (ใช้สิทธิ์จากโฆษณา)
                </Button>
              ) : (
                <Button size="large" block icon={<PlayCircleOutlined />} onClick={() => setAdPurpose('guest-room')}>
                  ดูโฆษณา 1 คลิป เพื่อสร้างห้องฟรี
                </Button>
              )}

              <Space direction="vertical" size={8} style={{ width: '100%', alignItems: 'center', paddingTop: 4 }}>
                <Text style={{ color: INK_SUBTLE, fontSize: 12, textAlign: 'center' }}>
                  หรือเข้าสู่ระบบด้วย Google เพื่อใช้เหรียญสร้างห้อง เก็บสถิติ และขึ้นกระดานผู้นำ
                </Text>
                <GoogleSignInButton />
              </Space>
            </Space>
          ) : (
            <Space direction="vertical" style={{ width: '100%' }} size={12}>
              <RoomOptions
                gameMode={gameMode}
                setGameMode={setGameMode}
                clueRounds={clueRounds}
                setClueRounds={setClueRounds}
              />

              <Input
                size="large"
                placeholder="ชื่อเล่นของคุณ"
                maxLength={20}
                value={createNickname}
                onChange={(e) => setCreateNickname(e.target.value)}
                onPressEnter={handleCreate}
              />
              <Button type="primary" size="large" block onClick={handleCreate}>
                สร้างห้องใหม่
              </Button>
            </Space>
          )
        ) : (
          <Space direction="vertical" style={{ width: '100%' }} size={12}>
            <Input
              size="large"
              placeholder="รหัสห้อง 5 ตัวอักษร"
              maxLength={5}
              style={{ textTransform: 'uppercase', letterSpacing: 3, fontWeight: 700 }}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
            />
            {user ? (
              <Input
                size="large"
                placeholder="ชื่อเล่นของคุณ"
                maxLength={20}
                value={joinNickname}
                onChange={(e) => setJoinNickname(e.target.value)}
                onPressEnter={handleJoin}
              />
            ) : (
              <GuestNicknameRow
                label="เข้าร่วมในชื่อ"
                nickname={guestNickname}
                onShuffle={() => setGuestNickname(generateGuestNickname())}
              />
            )}
            <Button type="primary" size="large" block onClick={handleJoin}>
              เข้าร่วมห้อง
            </Button>
          </Space>
        )}
      </Card>

      <RewardedAdModal
        open={adPurpose !== null}
        purpose={adPurpose}
        onCancel={() => setAdPurpose(null)}
        onSuccess={handleAdSuccess}
        requestTicket={requestTicket}
        claimReward={claimTicket}
      />
    </Space>
  );
}
