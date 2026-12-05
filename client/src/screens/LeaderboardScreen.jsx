import { useEffect, useState } from 'react';
import { Spin, message } from 'antd';
import { useGameActions, useGameState } from '../gameContexts';
import PlayerAvatar from '../components/PlayerAvatar';
import { BottomNav } from '../components/mobile';
import { HIGHLIGHT, INK_MUTED } from '../theme';

const MEDAL_COLORS = [HIGHLIGHT, INK_MUTED, '#b07a52'];

export default function LeaderboardScreen() {
  const { goHome } = useGameActions();
  const { user } = useGameState();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState([]);

  useEffect(() => {
    fetch('/api/leaderboard')
      .then((res) => res.json())
      .then((data) => setRows(data.leaderboard || []))
      .catch(() => message.error('โหลดตารางคะแนนไม่สำเร็จ'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="m-screen">
      <header className="m-header">
        <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700 }}>ตารางคะแนนฤดูกาลนี้</h1>
      </header>

      <div className="m-body" style={{ paddingTop: 10 }}>
        {loading ? (
          <Spin style={{ display: 'block', margin: '32px auto' }} />
        ) : rows.length === 0 ? (
          <span style={{ fontSize: 14, color: INK_MUTED, textAlign: 'center', padding: 24 }}>ยังไม่มีผู้เล่นในฤดูกาลนี้</span>
        ) : (
          <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {rows.map((row, i) => {
              const rank = row.rank ?? i + 1;
              // ชื่อที่แสดงคือ `public_name` ที่ผู้ใช้ตั้งเอง **ไม่ใช่ชื่อจริงจาก Google** — หน้านี้เปิดสาธารณะ
              // (guest ดูได้โดยไม่ต้องล็อกอิน) จึงห้ามเอา display_name มาโชว์ · สถิติผูกกับ user_id ไม่ใช่ชื่อ
              // กรอบที่ได้จากอันดับฤดูกาลก่อนโชว์ที่นี่ด้วย — เป็นที่เดียวที่คนอื่นเห็นว่าใครได้กรอบรางวัลมา
              const isMe = user && row.publicName === user.publicName;
              return (
                <li
                  key={row.publicName}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', borderRadius: 16,
                    background: isMe ? 'var(--surface-alt)' : 'var(--surface)',
                  }}
                >
                  <span
                    style={{
                      width: 28, height: 28, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center',
                      fontSize: 13, fontWeight: 700, background: MEDAL_COLORS[rank - 1] ?? 'var(--surface-alt)',
                      color: rank <= 3 ? '#17181c' : 'var(--ink)',
                    }}
                  >
                    {rank}
                  </span>
                  <PlayerAvatar
                    name={row.publicName}
                    avatar={{ kind: row.avatarKind, ref: row.avatarRef, frameCode: row.frameCode }}
                    size={36}
                  />
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {row.publicName}
                    </span>
                    <span style={{ fontSize: 12, color: INK_MUTED }}>
                      เล่น {row.gamesPlayed} · แกะดำ {row.timesAsBlacksheep} (ชนะ {row.blacksheepWins})
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                    <span style={{ fontSize: 16, fontWeight: 600 }}>{row.gamesWon}</span>
                    <span style={{ fontSize: 11, color: INK_MUTED }}>ชนะ</span>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <BottomNav active="rank" onHome={goHome} onRank={() => {}} onShop={goHome} onProfile={goHome} />
    </div>
  );
}
