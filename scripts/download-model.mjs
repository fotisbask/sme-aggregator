import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const MODEL = "Xenova/multilingual-e5-small";
const REVISION = "761b726dd34fb83930e26aab4e9ac3899aa1fa78";
const BASE_URL = `https://huggingface.co/${MODEL}/resolve/${REVISION}`;
const FILES = ["config.json", "tokenizer_config.json", "tokenizer.json", "onnx/model_quantized.onnx"];
const folder = fileURLToPath(new URL("../services/pipeline/models/multilingual-e5-small/", import.meta.url));

const megabytes = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;

async function download(file) {
  const target = `${folder}${file}`;
  if (existsSync(target)) return console.log(`${file}: υπάρχει ήδη (${megabytes(statSync(target).size)})`);

  const response = await fetch(`${BASE_URL}/${file}`);
  if (!response.ok) throw new Error(`${file}: ο server απάντησε ${response.status}`);
  const total = Number(response.headers.get("content-length"));
  let received = 0;
  let shown = 0;
  const progress = new Transform({
    transform(chunk, _, done) {
      received += chunk.length;
      if (received - shown > 20e6) {
        shown = received;
        console.log(`${file}: ${megabytes(received)}${total ? ` από ${megabytes(total)}` : ""}`);
      }
      done(null, chunk);
    },
  });

  const partial = `${target}.part`;
  mkdirSync(dirname(target), { recursive: true });
  try {
    await pipeline(Readable.fromWeb(response.body), progress, createWriteStream(partial));
    renameSync(partial, target);
  } finally {
    rmSync(partial, { force: true });
  }
  console.log(`${file}: έτοιμο (${megabytes(received)})`);
}

process.on("uncaughtException", () => {
  console.error("Κόπηκε η σύνδεση. Ξανατρέξε την εντολή, όσα κατέβηκαν ολόκληρα δεν θα ξανακατέβουν.");
  process.exit(1);
});

try {
  for (const file of FILES) await download(file);
  console.log("Το μοντέλο κατέβηκε.");
} catch (error) {
  console.error(`Δεν κατέβηκε: ${error.message}${error.cause ? ` (${error.cause.message})` : ""}`);
  process.exitCode = 1;
}
