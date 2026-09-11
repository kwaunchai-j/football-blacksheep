import { useEffect, useState } from 'react';
import { Card, Table, Button, Typography, Spin, message } from 'antd';
import { useGameActions } from '../GameContext';
import { INK } from '../theme';
import PlayerAvatar from '../components/PlayerAvatar';

const { Title } = Typography;
const MEDALS = ['🥇', '🥈', '🥉'];

/** @type {import('antd').TableProps<any>['columns']} */
const COLUMNS = [
  {
    title: '#',
    key: 'rank',
    width: 40,
    align: 'center',
    render: (_, __, i) => MEDALS[i] || i + 1,
  },
  // ชื่อที่แสดงคือ `public_name` ที่ผู้ใช้ตั้งเอง **ไม่ใช่ชื่อจริงจาก Google** — หน้านี้เปิดสาธารณะ
  // (guest ดูได้โดยไม่ต้องล็อกอิน) จึงห้ามเอา display_name มาโชว์ · เปลี่ยนชื่อเล่นในห้องกี่ครั้ง
  // สถิติก็ยังรวมอยู่ที่บัญชีเดียว เพราะสถิติผูกกับ user_id ไม่ใช่ชื่อ
  // กรอบที่ได้จากอันดับฤดูกาลก่อนโชว์ที่นี่ด้วย — เป็นที่เดียวที่คนอื่นเห็นว่าใครได้กรอบรางวัลมา
  {
    title: 'ผู้เล่น',
    dataIndex: 'publicName',
    key: 'publicName',
    render: (publicName, row) => (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <PlayerAvatar
          name={publicName}
          avatar={{ kind: row.avatarKind, ref: row.avatarRef, frameCode: row.frameCode }}
          size={28}
        />
        <span>{publicName}</span>
      </div>
    ),
  },
  { title: 'เล่นแล้ว', dataIndex: 'gamesPlayed', key: 'gamesPlayed', align: 'center' },
  { title: 'ชนะ', dataIndex: 'gamesWon', key: 'gamesWon', align: 'center' },
  { title: 'เป็นแกะดำ', dataIndex: 'timesAsBlacksheep', key: 'timesAsBlacksheep', align: 'center' },
  { title: 'แกะดำชนะ', dataIndex: 'blacksheepWins', key: 'blacksheepWins', align: 'center' },
];

export default function LeaderboardScreen() {
  const { goHome } = useGameActions();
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
    <Card className="panel tone-highlight">
      <Title level={3} style={{ color: INK }}>
        🏆 ตารางคะแนนฤดูกาลนี้
      </Title>
      {loading ? (
        <Spin style={{ display: 'block', margin: '32px auto' }} />
      ) : (
        <Table
          columns={COLUMNS}
          dataSource={rows}
          rowKey="publicName"
          pagination={false}
          size="small"
          scroll={{ x: true }}
        />
      )}
      <Button type="primary" block size="large" style={{ marginTop: 16 }} onClick={goHome}>
        กลับหน้าแรก
      </Button>
    </Card>
  );
}
