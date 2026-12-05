import { GUEST_NAME_PATTERN, PUBLIC_NAME_MAX, PUBLIC_NAME_MIN, PUBLIC_NAME_PATTERN, publicNameLength, publicNameProblem } from '../src/auth/publicName';

declare const __dirname: string;

describe('public name rules (PN-1…PN-5 · PN-11)', () => {
  it('matches the server contract file value for value (client and server must agree)', () => {
    const { join } = jest.requireActual<{ join(...p: string[]): string }>('path');
    const server = jest.requireActual<{
      PUBLIC_NAME_MIN: number;
      PUBLIC_NAME_MAX: number;
      PUBLIC_NAME_PATTERN: RegExp;
      GUEST_NAME_PATTERN: RegExp;
    }>(join(__dirname, '..', '..', 'server', 'src', 'shared', 'publicName.js'));
    expect(PUBLIC_NAME_MIN).toBe(server.PUBLIC_NAME_MIN);
    expect(PUBLIC_NAME_MAX).toBe(server.PUBLIC_NAME_MAX);
    // Babel เขียน escape ในรีเจกซ์ใหม่ → เทียบพฤติกรรมด้วยสตริงทดสอบ (รวมขอบช่วงไทย) แทนการเทียบ source
    const probes = ['สมชาย', 'น้ำ', 'abc', 'ab_9', 'ab c', 'ab-c', 'ab', 'a'.repeat(21), '෿ab', '๿ab', '຀ab', 'Guest12', 'guest', 'guest1x', 'ก1_'];
    for (const p of probes) {
      expect(PUBLIC_NAME_PATTERN.test(p)).toBe(server.PUBLIC_NAME_PATTERN.test(p));
      expect(GUEST_NAME_PATTERN.test(p)).toBe(server.GUEST_NAME_PATTERN.test(p));
    }
  });

  it('counts code points like the server: "น้ำ" is 3', () => {
    expect(publicNameLength('น้ำ')).toBe(3);
    expect(publicNameProblem('น้ำ')).toBeNull();
    expect(publicNameProblem('ab')).toMatch(/3–20/);
    expect(publicNameProblem('a'.repeat(21))).toMatch(/3–20/);
    expect(publicNameProblem('a'.repeat(20))).toBeNull();
  });

  it('rejects spaces, symbols and the guest<number> shape; trims the outside', () => {
    expect(publicNameProblem('ab c')).toMatch(/ช่องว่าง/);
    expect(publicNameProblem('ab-c')).toMatch(/ตัวอักษร/);
    expect(publicNameProblem('Guest123')).toMatch(/guest/);
    expect(publicNameProblem('  สมชาย  ')).toBeNull();
    expect(publicNameProblem('ok_name9')).toBeNull();
  });
});
