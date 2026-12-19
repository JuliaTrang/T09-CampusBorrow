// NestJS 12 ships ES modules, so Jest runs in ESM mode (see the test scripts).
const base = {
  testEnvironment: 'node',
  extensionsToTreatAsEsm: ['.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { useESM: true }] },
  // Source files import each other with a .js suffix; the files on disk are .ts.
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
};

export default {
  projects: [
    { ...base, displayName: 'unit', testMatch: ['<rootDir>/src/**/*.spec.ts'] },
    {
      ...base,
      displayName: 'integration',
      testMatch: ['<rootDir>/test/**/*.int-spec.ts'],
      // Loads src/server/.env locally; variables already set (CI) win.
      setupFiles: ['dotenv/config'],
    },
    {
      ...base,
      displayName: 'system',
      testMatch: ['<rootDir>/test/**/*.system-spec.ts'],
      // Loads src/server/.env locally; variables already set (CI) win.
      setupFiles: ['dotenv/config'],
    },
  ],
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/generated/**',
    '!src/**/*.spec.ts',
    '!src/main.ts',
  ],
};
