/**
 * withProguardRules — local Expo config plugin.
 *
 * Will (T8.13): append keep rules for onnxruntime (JNI + classes reached by
 * reflection), react-native-health-connect and the system-eyes module to
 * android/app/proguard-rules.pro.
 *
 * T0.5 stub: registers successfully and changes nothing. The SDK 58 default
 * R8 setup is untouched until the native modules that need rules exist.
 */
module.exports = function withProguardRules(config) {
  return config;
};
