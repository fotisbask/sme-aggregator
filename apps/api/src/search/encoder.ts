import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Tokenizer } from "@huggingface/tokenizers";
import { InferenceSession, Tensor } from "onnxruntime-node";

export const MODEL_FOLDER = fileURLToPath(
  new URL("../../../../services/pipeline/models/multilingual-e5-small/", import.meta.url),
);

export type QueryEncoder = (text: string) => Promise<number[]>;

const CACHE_SIZE = 500;

export async function loadEncoder(folder = MODEL_FOLDER): Promise<QueryEncoder | null> {
  const model = `${folder}onnx/model_quantized.onnx`;
  if (!existsSync(model)) return null;

  const json = async (name: string) => JSON.parse(await readFile(`${folder}${name}`, "utf8"));
  const tokenizer = new Tokenizer(await json("tokenizer.json"), await json("tokenizer_config.json"));
  const session = await InferenceSession.create(model, { intraOpNumThreads: 1 });
  const cache = new Map<string, Promise<number[]>>();

  const encode = async (text: string) => {
    const { ids } = tokenizer.encode(`query: ${text}`);
    const tensor = (value: (id: number) => number) =>
      new Tensor("int64", BigInt64Array.from(ids, (id) => BigInt(value(id))), [1, ids.length]);
    const inputs = { input_ids: tensor((id) => id), attention_mask: tensor(() => 1), token_type_ids: tensor(() => 0) };
    const feeds = Object.fromEntries(Object.entries(inputs).filter(([name]) => session.inputNames.includes(name)));
    const output = await session.run(feeds);
    return normalizedMean(output[session.outputNames[0]!]!);
  };

  return (text) => {
    const known = cache.get(text);
    if (known) return known;
    if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
    const vector = encode(text);
    cache.set(text, vector);
    vector.catch(() => cache.delete(text));
    return vector;
  };
}

function normalizedMean({ data, dims }: Tensor) {
  const [, tokens, size] = dims as [number, number, number];
  const values = data as Float32Array;
  const sum = new Array<number>(size).fill(0);
  for (let i = 0; i < values.length; i++) sum[i % size]! += values[i]! / tokens;
  const length = Math.hypot(...sum);
  return sum.map((value) => value / length);
}
