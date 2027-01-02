"""합성 모델이나 사용자 음성 없이 로딩 범위와 전처리를 검증한다."""

import json
import tempfile
import unittest
from importlib.util import find_spec
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np
from safetensors import safe_open
from safetensors.numpy import save_file

from server import _speaker_weights, load_encoder

CONFIG = {
    "tts_model_type": "base",
    "tts_model_size": "1b7",
    "speaker_encoder_config": {"enc_dim": 2048, "sample_rate": 24000},
}


SMALL = {
    "enc_dim": 2048,
    "enc_channels": [16, 16, 16, 16, 48],
    "enc_se_channels": 8,
    "enc_attention_channels": 8,
}


class WeightTests(unittest.TestCase):
    def setUp(self) -> None:
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.file = self.root / "model.safetensors"
        self.config = self.root / "config.json"
        self.config.write_text(json.dumps(CONFIG))

    def test_화자_텐서만_읽는다(self) -> None:
        value = np.ones((2, 3), dtype="float32")
        save_file(
            {
                "talker.weight": value,
                "speech_tokenizer.weight": value,
                "speaker_encoder.weight": value,
            },
            self.file,
        )
        with (
            safe_open(self.file, framework="numpy") as source,
            patch("server.safe_open") as opened,
        ):
            reader = opened.return_value.__enter__.return_value
            reader.offset_keys.side_effect = source.offset_keys
            reader.get_slice.side_effect = source.get_slice
            reader.get_tensor.side_effect = source.get_tensor
            weights = _speaker_weights(self.root, "numpy", {"weight": value})
            reader.get_slice.assert_called_once_with("speaker_encoder.weight")
            reader.get_tensor.assert_called_once_with("speaker_encoder.weight")
        np.testing.assert_array_equal(weights["weight"], value)

    def test_누락_추가_크기_자료형_오류를_거부하고_정상_파일로_복구한다(self) -> None:
        value = np.ones(2, dtype="float32")
        key = "speaker_encoder.weight"
        for tensors in [
            {"talker.weight": value},
            {key: value, "speaker_encoder.extra": value},
            {key: np.ones(3, dtype="float32")},
            {key: value.astype("int32")},
        ]:
            with self.subTest(keys=list(tensors)):
                save_file(tensors, self.file)
                with self.assertRaises(ValueError):
                    _speaker_weights(self.root, "numpy", {"weight": value})
        save_file({key: value}, self.file)
        self.assertEqual(set(_speaker_weights(self.root, "numpy", {"weight": value})), {"weight"})

    def test_다른_모델이나_호환되지_않는_특징_설정을_거부한다(self) -> None:
        for override in [
            {"tts_model_type": "custom_voice"},
            {"tts_model_size": "0b6"},
            {"speaker_encoder_config": None},
            {"speaker_encoder_config": {"enc_dim": 1024}},
            {"speaker_encoder_config": {"enc_dim": 2048, "sample_rate": 16000}},
            {"speaker_encoder_config": {"enc_dim": 2048, "mel_dim": 80}},
            {"speaker_encoder_config": {"enc_dim": 2048, "enc_dilations": [1, 1, 1, 1, 1]}},
        ]:
            with self.subTest(override=override):
                self.config.write_text(json.dumps(CONFIG | override))
                with self.assertRaises(ValueError):
                    load_encoder(self.root, "torch")

    @unittest.skipUnless(find_spec("torch"), "서버용 PyTorch 환경에서 실행")
    def test_작은_화자_인코더로_공식_전처리와_동일한_벡터를_만든다(self) -> None:
        import torch
        from qwen_tts.core.models import configuration_qwen3_tts as config
        from qwen_tts.core.models.modeling_qwen3_tts import (
            Qwen3TTSForConditionalGeneration,
            Qwen3TTSSpeakerEncoder,
        )
        from safetensors.torch import save_file as save_torch

        torch.set_num_threads(1)
        small = config.Qwen3TTSSpeakerEncoderConfig(**SMALL)
        reference = Qwen3TTSSpeakerEncoder(small).eval()
        state = reference.state_dict()
        weights = {"speaker_encoder." + k: v.bfloat16() for k, v in state.items()}
        save_torch(weights, self.file)
        reference.load_state_dict({k: v.bfloat16() for k, v in state.items()})
        # 화자 모듈을 전달해 공식 메서드의 입력 변환까지 비교한다.
        holder = SimpleNamespace(speaker_encoder=reference, device="cpu", dtype=torch.float32)
        audio = np.random.default_rng(144).normal(0, 0.1, 72000).astype("float32")
        expected = Qwen3TTSForConditionalGeneration.extract_speaker_embedding(holder, audio, 24000)
        with patch.object(config, "Qwen3TTSSpeakerEncoderConfig", return_value=small):
            extract = load_encoder(self.root, "torch")
        result = extract(audio)
        self.assertEqual(result.shape, (2048,))
        self.assertTrue(np.isfinite(result).all() and result.any())
        np.testing.assert_array_equal(result, expected.numpy())

    @unittest.skipUnless(find_spec("mlx_audio"), "맥용 MLX 환경에서 실행")
    def test_mlx_화자_가중치만으로_특징을_만든다(self) -> None:
        import mlx.core as mx
        from mlx.utils import tree_flatten
        from mlx_audio.tts.models.qwen3_tts import config
        from mlx_audio.tts.models.qwen3_tts.qwen3_tts import mel_spectrogram
        from mlx_audio.tts.models.qwen3_tts.speaker_encoder import Qwen3TTSSpeakerEncoder

        small = config.Qwen3TTSSpeakerEncoderConfig(**SMALL)
        reference = Qwen3TTSSpeakerEncoder(small)
        reference.set_dtype(mx.bfloat16)
        reference.eval()
        weights = {"speaker_encoder." + k: v for k, v in tree_flatten(reference.parameters())}
        mx.save_safetensors(str(self.file), weights)
        with patch.object(config, "Qwen3TTSSpeakerEncoderConfig", return_value=small):
            extract = load_encoder(self.root, "mlx")
        audio = np.random.default_rng(144).normal(0, 0.1, 72000).astype("float32")
        result = extract(audio)
        self.assertEqual(result.shape, (1, 2048))
        self.assertTrue(np.isfinite(result).all() and result.any())
        np.testing.assert_array_equal(
            result, np.asarray(reference(mel_spectrogram(mx.array(audio))).astype(mx.float32))
        )
