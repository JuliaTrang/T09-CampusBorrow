import { requireAccountInput, requirePassword } from './rules.js';

const valid = {
  username: '  An_Nguyen ',
  email: ' An@Example.COM ',
  displayName: '  Nguyễn An ',
  password: ' fifteen chars ok ',
};

describe('account rules (BR-06, BR-07)', () => {
  it('trims identifiers and names, lower-cases identifiers, keeps the password exact', () => {
    expect(requireAccountInput(valid)).toEqual({
      username: 'an_nguyen',
      email: 'an@example.com',
      displayName: 'Nguyễn An',
      password: ' fifteen chars ok ',
    });
  });

  it.each([
    ['username too short', { username: 'ab' }],
    ['username with @', { username: 'an@b' }],
    ['username too long', { username: 'a'.repeat(31) }],
    ['email without domain', { email: 'an@' }],
    ['blank display name', { displayName: '   ' }],
    ['display name too long', { displayName: 'x'.repeat(101) }],
  ])('rejects %s', (_, change) => {
    expect(() => requireAccountInput({ ...valid, ...change })).toThrow();
  });

  it('counts password characters, not bytes: 15 and 64 pass, 14 and 65 fail', () => {
    expect(requirePassword('ệ'.repeat(15))).toBe('ệ'.repeat(15));
    expect(requirePassword('a'.repeat(64))).toHaveLength(64);
    expect(() => requirePassword('a'.repeat(14))).toThrow();
    expect(() => requirePassword('a'.repeat(65))).toThrow();
    expect(() => requirePassword(undefined)).toThrow();
  });
});
