export interface ScreenLockProof {
  salt: string;
  digest: string;
}
const toHex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
const fromHex = (hex: string) =>
  Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

async function derive(password: string, salt: string) {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  return toHex(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: fromHex(salt),
        iterations: 210_000,
        hash: "SHA-256",
      },
      material,
      256,
    ),
  );
}
export async function createLock(password: string): Promise<ScreenLockProof> {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)).buffer);
  return { salt, digest: await derive(password, salt) };
}
export async function unlocks(proof: ScreenLockProof, password: string) {
  return (
    /^[a-f0-9]{32}$/.test(proof.salt) &&
    /^[a-f0-9]{64}$/.test(proof.digest) &&
    (await derive(password, proof.salt)) === proof.digest
  );
}
export const lockKey = (account: number) => `tail-react:lock:${account}`;
