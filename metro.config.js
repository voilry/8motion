const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Bundle the ONNX model, tokenizer vocab and System tones as assets.
config.resolver.assetExts.push('onnx', 'txt', 'wav');

module.exports = config;
