import { useEffect, useState } from 'react';
import { Card, Table, Button, Typography, Spin, message } from 'antd';
import { useGameActions } from '../GameContext';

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
  { title: 'ชื่อเล่น', dataIndex: 'nickname', key: 'nickname' },
  { title: 'เล่นแล้ว', dataIndex: 'games_played', key: 'games_played', align: 'center' },
  { title: 'ชนะ', dataIndex: 'games_won', key: 'games_won', align: 'center' },
  { title: 'เป็นแกะดำ', dataIndex: 'times_as_blacksheep', key: 'times_as_blacksheep', align: 'center' },
  { title: 'แกะดำชนะ', dataIndex: 'blacksheep_wins', key: 'blacksheep_wins', align: 'center' },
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
    <Card className="glow-card accent-gold">
      <Title level={3} style={{ color: '#fff' }}>
        🏆 ตารางคะแนนสะสม
      </Title>
      {loading ? (
        <Spin style={{ display: 'block', margin: '32px auto' }} />
      ) : (
        <Table
          columns={COLUMNS}
          dataSource={rows}
          rowKey="nickname"
          pagination={false}
          size="small"
          scroll={{ x: true }}
        />
      )}
      <Button type="primary" block size="large" style={{ marginTop: 16, color: '#04140a' }} onClick={goHome}>
        กลับหน้าแรก
      </Button>
    </Card>
  );
}
