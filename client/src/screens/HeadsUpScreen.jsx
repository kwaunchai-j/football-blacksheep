import { useCallback, useState } from 'react';
import { message } from 'antd';
import { useGameActions } from '../gameContexts';
import { fetchHeadsDeck, requestMotionAccess, DECK_SIZE } from '../headsup';
import HeadsSetup from '../components/HeadsSetup';
import HeadsPlay from '../components/HeadsPlay';
import HeadsSummary from '../components/HeadsSummary';

// เกม "ทายนักเตะบนหัว" — เล่นบนเครื่องเดียว ไม่มีห้อง/socket จึงถือสถานะเกมไว้ในคอมโพเนนต์นี้เอง ไม่ผ่าน GameContext
// phase: setup → play → summary (เล่นอีกรอบ = ขอเด็คใหม่ด้วยหมวด/เวลาเดิมแล้วกลับ play)
export default function HeadsUpScreen() {
  const { goHome } = useGameActions();
  const [phase, setPhase] = useState('setup');
  const [seconds, setSeconds] = useState(60);
  const [picked, setPicked] = useState([]);
  const [deck, setDeck] = useState([]);
  const [motion, setMotion] = useState(false);
  const [results, setResults] = useState([]);
  const [playId, setPlayId] = useState(0); // เปลี่ยนทุกรอบเพื่อให้ <HeadsPlay> เริ่มใหม่หมด (นับถอยหลัง/คะแนน)
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const begin = useCallback(
    async (categories, askMotion) => {
      setLoading(true);
      setError('');
      try {
        // ขอสิทธิ์เซ็นเซอร์ก่อนอย่างอื่น: iOS ยอมให้ขอได้เฉพาะภายในการแตะของผู้ใช้ — ถ้า await เครือข่ายก่อน สิทธิ์จะถูกปฏิเสธ
        const motionOk = askMotion ? await requestMotionAccess() : motion;
        const { players } = await fetchHeadsDeck(categories, DECK_SIZE);
        if (players.length === 0) throw new Error('หมวดที่เลือกยังไม่มีนักเตะ');
        setMotion(motionOk);
        setDeck(players);
        setPicked(categories);
        setPlayId((n) => n + 1);
        setPhase('play');
      } catch (err) {
        if (phase === 'setup') message.error(err.message);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [motion, phase]
  );

  const handleFinish = useCallback((res) => {
    setResults(res);
    setPhase('summary');
  }, []);

  if (phase === 'play') {
    return <HeadsPlay key={playId} deck={deck} seconds={seconds} motion={motion} onFinish={handleFinish} />;
  }
  if (phase === 'summary') {
    return (
      <HeadsSummary
        results={results}
        seconds={seconds}
        loading={loading}
        error={error}
        onAgain={() => begin(picked, false)}
        onChangeSetup={() => setPhase('setup')}
        onHome={goHome}
      />
    );
  }
  return <HeadsSetup seconds={seconds} setSeconds={setSeconds} onStart={(cats) => begin(cats, true)} onBack={goHome} starting={loading} />;
}
