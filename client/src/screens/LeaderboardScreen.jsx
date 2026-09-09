import { useEffect, useState } from 'react';
import { Card, Table, Button, Typography, Spin, message } from 'antd';
import { useGameActions } from '../GameContext';
import { INK } from '../theme';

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
  // ชื่อที่แสดงมาจากบัญชี (users.display_name) ไม่ใช่ชื่อเล่นที่พิมพ์ตอนเข้าห้องอีกต่อไป
  // เปลี่ยนชื่อเล่นกี่ครั้งสถิติก็ยังรวมอยู่ที่บัญชีเดียว
  { title: 'ผู้เล่น', dataIndex: 'displayName', key: 'displayName' },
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
          rowKey="displayName"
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
