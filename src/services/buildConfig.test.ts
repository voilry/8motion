import fs from 'node:fs';
import path from 'node:path';

import config from '../../app.config';

const ROOT = path.resolve(__dirname, '../..');

function androidBuildProperties(): Record<string, unknown> {
  const entry = config.plugins?.find(
    (plugin) => Array.isArray(plugin) && plugin[0] === 'expo-build-properties',
  );
  if (!Array.isArray(entry)) throw new Error('expo-build-properties plugin missing');
  const options = entry[1] as { android?: Record<string, unknown> };
  return options.android ?? {};
}

describe('Android release configuration', () => {
  it('ships only the arm64-v8a ABI to avoid duplicate native libraries', () => {
    expect(androidBuildProperties().buildArchs).toEqual(['arm64-v8a']);
  });

  it('removes onnxruntime legacy unimodule marker so RN autolinking registers its package', () => {
    // Expo autolinking otherwise claims onnxruntime-react-native as an empty
    // legacy unimodule while RN autolinking skips it, leaving NativeModules.Onnxruntime
    // undefined at startup. patch-package deletes the marker on postinstall.
    const marker = path.join(
      ROOT,
      'node_modules/onnxruntime-react-native/unimodule.json',
    );
    expect(fs.existsSync(marker)).toBe(false);
  });
});
