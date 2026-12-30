from pathlib import Path

import numpy as np

MODEL_FOLDER = Path(__file__).resolve().parents[2] / "models" / "multilingual-e5-small"
DIMENSIONS = 384
MAX_TOKENS = 512


class Encoder:
    def __init__(self, folder=MODEL_FOLDER):
        import onnxruntime
        from tokenizers import Tokenizer

        if not (folder / "onnx" / "model_quantized.onnx").exists():
            raise FileNotFoundError("Λείπει το μοντέλο. Τρέξε πρώτα: npm run model")
        options = onnxruntime.SessionOptions()
        options.intra_op_num_threads = 1
        self.tokenizer = Tokenizer.from_file(str(folder / "tokenizer.json"))
        self.tokenizer.no_padding()
        self.tokenizer.enable_truncation(MAX_TOKENS)
        self.session = onnxruntime.InferenceSession(
            str(folder / "onnx" / "model_quantized.onnx"), options, providers=["CPUExecutionProvider"]
        )
        self.inputs = {node.name for node in self.session.get_inputs()}

    def _encode(self, text):
        ids = np.array([self.tokenizer.encode(text).ids], dtype=np.int64)
        feed = {"input_ids": ids, "attention_mask": np.ones_like(ids), "token_type_ids": np.zeros_like(ids)}
        hidden = self.session.run(None, {name: feed[name] for name in self.inputs})[0]
        vector = hidden[0].mean(axis=0)
        return vector / np.linalg.norm(vector)

    def passage(self, text):
        return self._encode(f"passage: {text}")

    def query(self, text):
        return self._encode(f"query: {text}")
