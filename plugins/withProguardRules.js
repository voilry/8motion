/**
 * withProguardRules — keep JNI/reflection entry points used by the native
 * modules. Applied during prebuild; the generated android/ directory stays
 * untracked and this block is idempotent.
 */
const fs = require('node:fs/promises');
const path = require('node:path');
const { withDangerousMod } = require('@expo/config-plugins');

const START = '# 8motion native modules — begin';
const END = '# 8motion native modules — end';
const RULES = `${START}
-keep class com.eightmotion.systemeyes.** { *; }
-keepclassmembers class com.eightmotion.systemeyes.** { *; }
-keep class ai.onnxruntime.** { *; }
-keepclassmembers class ai.onnxruntime.** { *; }
-keep class dev.matinzd.healthconnect.** { *; }
-keepclassmembers class dev.matinzd.healthconnect.** { *; }
${END}`;

module.exports = function withProguardRules(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const projectRoot = cfg.modRequest.projectRoot;
      const file = path.join(projectRoot, 'android', 'app', 'proguard-rules.pro');
      let current = '';
      try {
        current = await fs.readFile(file, 'utf8');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      const block = /# 8motion native modules — begin[\s\S]*?# 8motion native modules — end/;
      const next = block.test(current)
        ? current.replace(block, RULES)
        : `${current.trimEnd()}${current.trim() ? '\n\n' : ''}${RULES}\n`;
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, next);
      return cfg;
    },
  ]);
};
