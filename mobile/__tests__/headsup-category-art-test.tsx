import { render } from '@testing-library/react-native';

import { createApiClient } from '../src/api/client';
import { parseCategories, SHIRT_STYLES, type HeadsCategory } from '../src/game/headsup';
import CategoryArt, { artColors } from '../src/screens/headsup/CategoryArt';
import { ART_LIGHT, AVATAR_INK, contrastRatio, dark, inkOn, mixHex } from '../src/theme';

const base: HeadsCategory = {
  code: 'new1', nameTh: 'หมวดใหม่', subtitle: '', owned: true, kitColor: '#2f4ea8', trimColor: '#f2f2f2', shirtNo: 18, shirt: 'plain', imagePath: null,
};

describe('category artwork (Heads Up tiles)', () => {
  it('draws every shirt style, and with missing colours / number', async () => {
    const cases: HeadsCategory[] = [
      ...SHIRT_STYLES.map((shirt) => ({ ...base, shirt })),
      { ...base, kitColor: null, trimColor: null, shirtNo: null },
    ];
    for (const category of cases) {
      const r = await render(<CategoryArt category={category} />);
      expect(r.toJSON()).toBeTruthy();
      await r.unmount();
    }
  });

  it('the shirt styles differ from each other', async () => {
    const drawn = new Set<string>();
    for (const shirt of SHIRT_STYLES) {
      const r = await render(<CategoryArt category={{ ...base, shirt }} />);
      drawn.add(JSON.stringify(r.toJSON()).replace(/headsup-shirt-[a-z0-9-]+/g, ''));
      await r.unmount();
    }
    expect(drawn.size).toBe(SHIRT_STYLES.length);
  });

  it('the shirt carries the category number, and none when there is no number', async () => {
    const r = await render(<CategoryArt category={base} />);
    expect(JSON.stringify(r.toJSON())).toContain('"content":"18"');
    await r.unmount();
    const none = await render(<CategoryArt category={{ ...base, shirtNo: null }} />);
    expect(JSON.stringify(none.toJSON())).not.toContain('"content"');
  });

  it('the name is readable on every tile background (large bold text ≥ 3:1), also over the light stripe', () => {
    for (const kitColor of ['#c8333b', '#7fb8dc', '#d6a44a', '#2f4ea8', '#eceef2', '#6b3fa0', '#a8141d', '#a50044', '#1f1f1f', '#2a9d8f', '#808080', null]) {
      const { bg } = artColors({ kitColor, trimColor: '#c9a227' }, dark);
      const ink = inkOn(bg);
      expect([ART_LIGHT, AVATAR_INK]).toContain(ink);
      expect(contrastRatio(ink, bg)).toBeGreaterThanOrEqual(4.4);
      expect(contrastRatio(ink, mixHex(bg, ART_LIGHT, 0.22))).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('shirt style and picture path from the server', () => {
  const parse = (extra: object) => parseCategories({ categories: [{ code: 'mu', nameTh: 'x', ...extra }] })[0];

  it('keeps known values, falls back on unknown ones', () => {
    expect(parse({ shirt: 'hoops', imagePath: '/api/headsup/images/mu?v=12' })).toMatchObject({ shirt: 'hoops', imagePath: '/api/headsup/images/mu?v=12' });
    expect(parse({ shirt: 'constructor', imagePath: 5 })).toMatchObject({ shirt: 'plain', imagePath: null });
  });

  it('never takes a picture from outside our own image path (the request carries the Bearer token)', () => {
    for (const imagePath of ['https://evil.test/a.png', '//evil.test/a', '@evil.test/api/headsup/images/mu', '/api/headsup/images/../../auth/me', '/api/headsup/images/mu?x=1']) {
      expect(parse({ imagePath }).imagePath).toBeNull();
    }
  });

  it('imageSource: our base URL + Bearer · no token, no path or an outside path = null', () => {
    const withToken = createApiClient({ baseUrl: 'http://api.test/', getToken: () => 'changeme-token' });
    expect(withToken.imageSource('/api/headsup/images/mu?v=1')).toEqual({ uri: 'http://api.test/api/headsup/images/mu?v=1', headers: { Authorization: 'Bearer changeme-token' } });
    expect(withToken.imageSource(null)).toBeNull();
    expect(withToken.imageSource('https://evil.test/api/x')).toBeNull();
    expect(createApiClient({ baseUrl: 'http://api.test', getToken: () => null }).imageSource('/api/x')).toBeNull();
  });
});
