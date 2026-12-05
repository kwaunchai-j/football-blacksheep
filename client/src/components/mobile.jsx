import { Modal } from 'antd';
import { ExclamationCircleFilled } from '@ant-design/icons';
import { useGameActions } from '../gameContexts';
import { DANGER, HIGHLIGHT, INK, INK_MUTED } from '../theme';

// ชิ้นส่วนที่ใช้ซ้ำของดีไซน์ mobile (artifact "Blacksheep Mobile UI") — สไตล์อยู่ใน index.css (.m-*)
// เก็บไว้ไฟล์เดียวเพื่อให้ทุกหน้าจอได้หน้าตาเดียวกัน ไม่ใช่ copy ไปแก้เองทีละหน้า

const MEDAL_COLORS = [HIGHLIGHT, INK_MUTED, '#b07a52'];

export function SectionTitle({ children }) {
  return <h2 className="m-section-title">{children}</h2>;
}

// ปุ่มลูกศรกลับ/ออกจากห้อง — ถามยืนยันก่อน เพราะรอบที่กำลังเล่นอยู่จะเดินต่อโดยไม่มีผู้ใช้
export function LeaveRoomButton() {
  const { leaveRoom } = useGameActions();
  const confirmLeave = () => {
    Modal.confirm({
      title: 'ออกจากห้องนี้?',
      icon: <ExclamationCircleFilled style={{ color: DANGER }} />,
      content: 'คุณจะออกจากห้องและกลับไปหน้าแรก ถ้ากำลังเล่นอยู่รอบนี้จะดำเนินต่อไปโดยไม่มีคุณ',
      okText: 'ออกจากห้อง',
      okButtonProps: { danger: true },
      cancelText: 'ยกเลิก',
      onOk: leaveRoom,
    });
  };
  return (
    <button type="button" className="m-ico-btn" aria-label="ออกจากห้อง" onClick={confirmLeave}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M15 5l-7 7 7 7" />
      </svg>
    </button>
  );
}

// ตารางคะแนนเป็นแถวเหรียญลำดับ — rows: [{ nickname, points, delta? }]
export function RankList({ rows, unit = '', highlightName = null }) {
  return (
    <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
      {rows.map((row, i) => (
        <li key={`${row.nickname}-${i}`} className={`m-rank${row.nickname === highlightName ? ' is-me' : ''}`}>
          <span
            className="m-rank-place"
            style={{ background: MEDAL_COLORS[i] ?? '#2b2e36', color: i < 3 ? '#17181c' : INK }}
          >
            {i + 1}
          </span>
          <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {row.nickname}
          </span>
          {row.delta ? <span style={{ fontSize: 13, color: '#7fae78', fontWeight: 500 }}>{row.delta}</span> : null}
          <span style={{ fontSize: 16, fontWeight: 600, minWidth: 40, textAlign: 'right' }}>
            {row.points}
            {unit && <span style={{ fontSize: 12, color: INK_MUTED, fontWeight: 400 }}> {unit}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

const NAV_ICONS = {
  home: <path d="M4 11l8-7 8 7v9H4z" strokeLinejoin="round" />,
  rank: <path d="M5 20V12M12 20V5M19 20v-5" />,
  shop: (
    <>
      <path d="M5 8h14l-1 12H6z" strokeLinejoin="round" />
      <path d="M9 8a3 3 0 0 1 6 0" />
    </>
  ),
  profile: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </>
  ),
};

// แท็บล่างของหน้าแรก/ตารางคะแนน — ปุ่มจริง ไม่ใช่ลิงก์ # (แอปไม่มี router, หน้าจอสลับด้วย state)
export function BottomNav({ active, onHome, onRank, onShop, onProfile }) {
  const items = [
    { key: 'home', label: 'หน้าแรก', onClick: onHome },
    { key: 'rank', label: 'อันดับ', onClick: onRank },
    { key: 'shop', label: 'ร้านค้า', onClick: onShop },
    { key: 'profile', label: 'โปรไฟล์', onClick: onProfile },
  ];
  return (
    <nav className="m-nav" aria-label="เมนูหลัก">
      {items.map((it) => (
        <button key={it.key} type="button" aria-current={active === it.key ? 'page' : undefined} onClick={it.onClick}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            {NAV_ICONS[it.key]}
          </svg>
          {it.label}
        </button>
      ))}
    </nav>
  );
}

export function SendIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}
