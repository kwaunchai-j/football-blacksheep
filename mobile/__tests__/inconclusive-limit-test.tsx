import { act, screen } from '@testing-library/react-native';

import { INCONCLUSIVE_MESSAGE, inconclusiveNotice } from '../src/game/gameStore';
import ResultScreen from '../src/screens/ResultScreen';
import { PLAYERS, gameStartedPayload, roomPayload, roundResultPayload } from '../test-utils/fakeSocket';
import { renderGameScreen, setupGame } from '../test-utils/gameHarness';
import { flush } from '../test-utils/harness';

// โหวตไม่ได้ข้อสรุปครบ 3 ครั้งในรอบเดียว = แกะดำชนะ (requirement F-17 GR-6)
describe('inconclusive vote limit (GR-6)', () => {
  it('says how many votes are left; without the fields the old message stays', () => {
    expect(inconclusiveNotice({ inconclusiveCount: 1, inconclusiveLimit: 3 })).toBe(`${INCONCLUSIVE_MESSAGE} · โหวตได้อีก 2 ครั้ง ถ้าไม่ได้ข้อสรุปครบ 3 ครั้ง แกะดำชนะ`);
    expect(inconclusiveNotice({})).toBe(INCONCLUSIVE_MESSAGE);
    expect(inconclusiveNotice({ inconclusiveCount: 3, inconclusiveLimit: 3 })).toBe(INCONCLUSIVE_MESSAGE);
  });

  it.each([
    ['inconclusive_limit', 'โหวตไม่ได้ข้อสรุปครบ 3 ครั้ง'],
    [undefined, 'ไม่มีใครจับได้'],
  ])('result screen with reason %s explains: %s', async (reason, line) => {
    const h = await setupGame();
    await renderGameScreen(h, <ResultScreen services={h.services} />);
    await act(async () => {
      h.fake.fire('roomCreated', roomPayload({ players: [PLAYERS.me, PLAYERS.a, PLAYERS.b] }));
      h.fake.fire('gameStarted', gameStartedPayload());
      h.fake.fire('roundResult', { ...roundResultPayload(), outcome: 'blacksheep_win_survived', eliminatedNickname: null, reason });
      await flush();
    });
    expect(screen.getByText('แกะดำชนะ!')).toBeTruthy();
    expect(screen.getByText(line)).toBeTruthy();
  });
});
