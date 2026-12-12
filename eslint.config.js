const { defineConfig, globalIgnores } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  ...expoConfig,
  globalIgnores(['android/', 'ios/', '.expo/', 'node_modules/', 'dist/', 'coverage/']),
  {
    files: ['src/engine/**/*.ts'],
    rules: {
      // Engine code is pure TypeScript: no React, no React Native, no Expo.
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react/*', 'react-native', 'react-native/*', 'expo', 'expo-*', '@expo/*'],
              message: 'src/engine must stay pure TypeScript. Inject dependencies instead.',
            },
          ],
        },
      ],
    },
  },
]);
