import { Algorithm, hash, verify } from "@node-rs/argon2";

// Argon2id with OWASP-recommended minimum parameters (m=19MiB, t=2, p=1).
// No plaintext password is ever stored or logged.
const ARGON_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export async function hashPassword(plain: string): Promise<string> {
  return hash(plain, { ...ARGON_OPTIONS, algorithm: Algorithm.Argon2id });
}

export async function verifyPassword(digest: string, plain: string): Promise<boolean> {
  try {
    return await verify(digest, plain, { ...ARGON_OPTIONS, algorithm: Algorithm.Argon2id });
  } catch {
    return false;
  }
}
