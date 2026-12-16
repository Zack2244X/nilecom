import { createHash, randomBytes, randomUUID } from "node:crypto";

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export function randomToken(bytes = 48): string {
  return randomBytes(bytes).toString("base64url");
}

export function uuid(): string {
  return randomUUID();
}

export function randomDigits(count: number): string {
  let out = "";
  while (out.length < count) {
    out += randomBytes(16).toString("ascii").replace(/[^0-9]/g, "");
  }
  return out.slice(0, count);
}

export function rechargeSerial(): string {
  return `RC-${new Date().getUTCFullYear()}-${Date.now().toString(36).toUpperCase()}-${randomDigits(4)}`;
}

export function paymentReference(): string {
  return `NP-${Date.now().toString(36).toUpperCase()}-${randomDigits(6)}`;
}

export function usageEventRef(): string {
  return `EVT-${Date.now().toString(36).toUpperCase()}-${randomDigits(6)}`;
}
