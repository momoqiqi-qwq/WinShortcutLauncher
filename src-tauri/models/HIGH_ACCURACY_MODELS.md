# High accuracy OCR models

Both weights are PP-OCRv6 Medium from PaddlePaddle/PaddleOCR, exported by RapidAI/RapidOCR. Apache License 2.0 applies; see PaddleOCR-LICENSE.txt.

- Detector: ppocr_high_det.onnx (62,119,454 bytes)
  - Source: https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/v3.10.0/onnx/PP-OCRv6/det/PP-OCRv6_det_medium.onnx
  - SHA256: 92078b7355007ccfffcd4c8cd441a3afd4538904d06881b29a155e1e679907c2
- Recognizer: ppocr_high_rec.onnx (76,629,984 bytes)
  - Source: https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/v3.10.0/onnx/PP-OCRv6/rec/PP-OCRv6_rec_medium.onnx
  - SHA256: eef444829dbbe18d7fea59a3f6eb75647518d2b3a9568d27c92e42940204894b

Upstream architecture and preprocessing:
https://github.com/PaddlePaddle/PaddleOCR/blob/main/docs/version3.x/algorithm/PP-OCRv6/PP-OCRv6.en.md
https://huggingface.co/PaddlePaddle/PP-OCRv6_medium_det_onnx/raw/main/inference.yml
https://huggingface.co/PaddlePaddle/PP-OCRv6_medium_rec_onnx/raw/main/inference.yml

The recognizer dictionary is read from the weight metadata, not from the previous PP-OCRv3 dictionary. Images are processed on the local CPU. Model results are kept as generated; no label-specific text replacement or automatic simplified/traditional conversion is applied.
