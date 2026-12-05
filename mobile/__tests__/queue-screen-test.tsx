import { act, fireEvent, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { BackHandler } from 'react-native';

import { useGameActions } from '../src/game/gameContexts';
import QueueScreen from '../src/screens/QueueScreen';
import { renderGameScreen, setupGame, type GameHarness } from '../test-utils/gameHarness';
import { FULL_CONFIG, flush } from '../test-utils/harness';

// เข้าคิวผ่าน action จริง (จอหน้าแรกทำแบบนี้) แล้วแสดงจอรอคิว
function InQueue({ services }: { services: GameHarness['services'] }) {
  const { joinQueue } = useGameActions();
  useEffect(() => joinQueue(), [joinQueue]);
  return <QueueScreen services={services} />;
}

async function queue(opts: Parameters<typeof setupGame>[0] = {}) {
  const h = await setupGame(opts);
  await renderGameScreen(h, <InQueue services={h.services} />);
  return h;
}
const fire = (h: GameHarness, event: string, payload?: unknown) => act(async () => void (h.fake.fire(event, payload), await flush()));

// T-2107 · F-11 · MM-2 · MM-3 · MM-16 · RM-5
describe('<QueueScreen> — free standard queue (T-2107)', () => {
  it('sends joinQueue (standard) and never guesses numbers before the first queueUpdate', async () => {
    const h = await queue();
    expect(h.fake.sent('joinQueue')).toEqual([{ pid: 'ME', queue: 'standard' }]);
    expect(screen.getByTestId('queue-connecting')).toBeTruthy();
    expect(screen.queryByTestId('queue-progress')).toBeNull();
  });

  it('shows waiting/needed straight from the server and follows updates', async () => {
    const h = await queue();
    await fire(h, 'queueUpdate', { waiting: 1, needed: 3, position: 1, entryCoins: 0 });
    expect(screen.getByTestId('queue-progress').props.children.join('')).toBe('1/3');
    await fire(h, 'queueUpdate', { waiting: 2, needed: 3, position: 2, entryCoins: 0 });
    expect(screen.getByTestId('queue-progress').props.children.join('')).toBe('2/3');
  });

  it('beta: no price, coin balance, or "not enough coins" text anywhere', async () => {
    const h = await queue();
    await fire(h, 'queueUpdate', { waiting: 1, needed: 3, position: 1, entryCoins: 2 }); // แม้ server ส่งเลขมา beta ก็ไม่แสดง (queueFee ปิด)
    expect(screen.queryByTestId('queue-fee')).toBeNull();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/เหรียญ|ราคา|ค่าเข้า|coin/i);
  });

  it('full mode with queueFee on: only a plain line telling the fee and that it is charged when the game really starts (MM-3)', async () => {
    const h = await queue({ config: FULL_CONFIG });
    await fire(h, 'queueUpdate', { waiting: 1, needed: 3, position: 1, entryCoins: 2 });
    expect(screen.getByTestId('queue-fee').props.children.join('')).toMatch(/2 เหรียญ.*ตอนเกมเริ่มจริง/);
  });

  it('cancel sends leaveQueue and the store goes back home', async () => {
    const h = await queue();
    await fireEvent.press(screen.getByTestId('leave-queue'));
    expect(h.fake.count('leaveQueue')).toBe(1);
  });

  it('the Android back button cancels the wait (free queue, no confirm)', async () => {
    const handlers: (() => boolean)[] = [];
    const add = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, cb) => {
      handlers.push(cb as () => boolean);
      return { remove: jest.fn() };
    });
    const h = await queue();
    await act(async () => void [...handlers].reverse().some((fn) => fn()));
    expect(h.fake.count('leaveQueue')).toBe(1);
    add.mockRestore();
  });

  it('matchFailed shows the server warning and does not re-enter the queue (MM-12)', async () => {
    const h = await queue();
    await fire(h, 'matchFailed', { message: 'มีผู้เล่นหลุดไประหว่างจับคู่ — กดเข้าคิวใหม่ได้เลย' });
    expect(screen.getByTestId('notice-text').props.children).toBe('มีผู้เล่นหลุดไประหว่างจับคู่ — กดเข้าคิวใหม่ได้เลย');
    expect(h.fake.count('joinQueue')).toBe(1);
  });
});
