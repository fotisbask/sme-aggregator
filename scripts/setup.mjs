import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { generate } from "selfsigned";

const path = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));
const read = (name) => (existsSync(path(name)) ? readFileSync(path(name), "utf8") : "");

const current = read(".env");
const known = parseEnv(current);
const added = Object.entries(parseEnv(read(".env.example")))
  .filter(([name]) => !known[name])
  .map(([name, value]) => `${name}=${value === "generate" ? randomBytes(32).toString("base64url") : value}`);

if (added.length > 0) {
  const separator = current && !current.endsWith("\n") ? "\n" : "";
  writeFileSync(path(".env"), `${current}${separator}${added.join("\n")}\n`, { mode: 0o600 });
  console.log(`.env: προστέθηκαν ${added.map((line) => line.split("=")[0]).join(", ")}`);
} else {
  console.log(".env: πλήρες, δεν άλλαξε κάτι");
}

const cert = path(".certs/localhost.pem");
const key = path(".certs/localhost-key.pem");
const names = ["localhost", "127.0.0.1", "::1"];

function hasMkcert() {
  try {
    execFileSync("mkcert", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

if (existsSync(cert) && existsSync(key) && !process.argv.includes("--renew-cert")) {
  console.log("HTTPS: υπάρχει ήδη πιστοποιητικό");
} else {
  mkdirSync(path(".certs"), { recursive: true });
  if (hasMkcert()) {
    execFileSync("mkcert", ["-cert-file", cert, "-key-file", key, ...names], { stdio: "inherit" });
    console.log("HTTPS: πιστοποιητικό από το mkcert");
  } else {
    const notAfterDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    const pems = await generate([{ name: "commonName", value: "localhost" }], {
      keyType: "ec",
      algorithm: "sha256",
      notAfterDate,
      extensions: [
        { name: "basicConstraints", cA: false, critical: true },
        {
          name: "subjectAltName",
          altNames: [
            { type: 2, value: "localhost" },
            { type: 7, ip: "127.0.0.1" },
            { type: 7, ip: "::1" },
          ],
        },
      ],
    });
    writeFileSync(cert, pems.cert);
    writeFileSync(key, pems.private, { mode: 0o600 });
    console.log("HTTPS: αυτο-υπογεγραμμένο πιστοποιητικό, ο browser θα δείξει προειδοποίηση");
  }
}
