import {
  optionalNote,
  requireCode,
  requireDescriptive,
  requireType,
  requireVersion,
} from './rules.js';

describe('catalog rules (BR-12, BR-16)', () => {
  it('trims the code and accepts 3 – 30 letters, digits, hyphens or underscores', () => {
    expect(requireCode('  EQ-010 ')).toBe('EQ-010');
    expect(requireCode('a'.repeat(30))).toHaveLength(30);
    for (const bad of ['ab', 'a'.repeat(31), 'EQ 010', 'EQ/1', 7]) {
      expect(() => requireCode(bad)).toThrow();
    }
  });

  it('accepts only Equipment or Room', () => {
    expect(requireType('ROOM')).toBe('ROOM');
    expect(() => requireType('BOOK')).toThrow();
  });

  it('requires a whole capacity from 1 for a room and none for equipment', () => {
    const base = { name: ' Lab ', location: ' Block A ' };
    expect(requireDescriptive({ ...base, capacity: 30 }, 'ROOM')).toEqual({
      name: 'Lab',
      location: 'Block A',
      description: '',
      capacity: 30,
    });
    expect(() =>
      requireDescriptive({ ...base, capacity: 0 }, 'ROOM'),
    ).toThrow();
    expect(() =>
      requireDescriptive({ ...base, capacity: 2.5 }, 'ROOM'),
    ).toThrow();
    expect(() => requireDescriptive(base, 'ROOM')).toThrow();
    expect(requireDescriptive(base, 'EQUIPMENT').capacity).toBeNull();
    expect(() =>
      requireDescriptive({ ...base, capacity: 3 }, 'EQUIPMENT'),
    ).toThrow();
  });

  it('limits name to 100, location to 200 and description to 2000 characters', () => {
    const ok = { name: 'n', location: 'l' };
    expect(() =>
      requireDescriptive({ ...ok, name: 'x'.repeat(101) }, 'EQUIPMENT'),
    ).toThrow();
    expect(() =>
      requireDescriptive({ ...ok, location: '  ' }, 'EQUIPMENT'),
    ).toThrow();
    expect(() =>
      requireDescriptive({ ...ok, description: 'x'.repeat(2001) }, 'EQUIPMENT'),
    ).toThrow();
  });

  it('treats a blank note as none and caps a note at 500 characters', () => {
    expect(optionalNote('   ')).toBeUndefined();
    expect(optionalNote(' fixed ')).toBe('fixed');
    expect(() => optionalNote('x'.repeat(501))).toThrow();
  });

  it('requires a whole expected version from 1', () => {
    expect(requireVersion(3)).toBe(3);
    expect(() => requireVersion('3')).toThrow();
    expect(() => requireVersion(0)).toThrow();
  });
});
