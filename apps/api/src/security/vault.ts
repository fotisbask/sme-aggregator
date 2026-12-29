import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";

const IV_BYTES = 12;
const TAG_BYTES = 16;
const ARGON2ID = 2;

export type Vault = ReturnType<typeof createVault>;

export function createVault(secret: string | undefined) {
  const master = Buffer.from(secret ?? "", "base64url");
  if (master.length < 32) {
    throw new Error("Λείπει το APP_SECRET από το .env. Τρέξε: npm run setup");
  }
  const derive = (purpose: string) => Buffer.from(hkdfSync("sha256", master, "sme-aggregator", purpose, 32));
  const encryptionKey = derive("email-encryption");
  const indexKey = derive("email-index");
  const pepper = derive("password-pepper");
  const argon = { algorithm: ARGON2ID, memoryCost: 19456, timeCost: 2, parallelism: 1, secret: pepper };

  return {
    encrypt(text: string, context: string) {
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv("aes-256-gcm", encryptionKey, iv).setAAD(Buffer.from(context));
      const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), data]);
    },
    decrypt(box: Buffer, context: string) {
      const decipher = createDecipheriv("aes-256-gcm", encryptionKey, box.subarray(0, IV_BYTES))
        .setAAD(Buffer.from(context))
        .setAuthTag(box.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
      return decipher.update(box.subarray(IV_BYTES + TAG_BYTES), undefined, "utf8") + decipher.final("utf8");
    },
    emailIndex: (email: string) => createHmac("sha256", indexKey).update(email.trim().toLowerCase()).digest(),
    hashPassword: (password: string) => hash(password, argon),
    verifyPassword: (stored: string, password: string) => verify(stored, password, argon),
  };
}

export const createToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest();
