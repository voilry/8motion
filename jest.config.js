module.exports = {
  projects: [
    {
      displayName: 'engine',
      testMatch: [
        '<rootDir>/src/engine/**/*.test.ts',
        '<rootDir>/src/theme/**/*.test.ts',
        '<rootDir>/src/ui/core/**/*.test.ts',
      ],
      testEnvironment: 'node',
      transform: { '^.+\\.tsx?$': 'babel-jest' },
      moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
    },
    {
      displayName: 'app',
      preset: 'jest-expo',
      // Resolves reanimated/worklets to their non-native JS implementations in Jest.
      resolver: require.resolve('react-native-reanimated/jest/resolver'),
      testMatch: ['<rootDir>/src/**/*.test.tsx', '<rootDir>/app/**/*.test.tsx'],
      moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
    },
  ],
};
