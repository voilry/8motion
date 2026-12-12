const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Bundle the ONNX model and tokenizer vocab as assets (T9.1).
config.resolver.assetExts.push('onnx', 'txt');

module.exports = config;
