# Bundled embedding model

- Original model: `sentence-transformers/all-MiniLM-L6-v2`
- ONNX export: `Xenova/all-MiniLM-L6-v2`
- Pinned revision: `751bff37182d3f1213fa05d7196b954e230abad9`
- Weights: `onnx/model_int8.onnx` (22,972,370 bytes)
- Vocabulary: `vocab.txt` (30,522 entries, 231,508 bytes)
- License: Apache License 2.0; see `LICENSE.txt`
- Output: 384-dimensional token states; the app mean-pools non-pad tokens and L2-normalizes the result.

The files are bundled in the application and copied to private app storage on first use. `manifest.json` pins their byte lengths and SHA-256 hashes. No model files are downloaded at runtime.

Sources:

- https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2
- https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9

Host verification used ONNX Runtime 1.24.3 and Hugging Face `tokenizers` 0.22.2. This does not constitute Android or release-APK verification.
