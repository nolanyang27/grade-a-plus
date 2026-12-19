import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { env } from "@/lib/env";

const key = () => createHash("sha256").update(`student-ref:${env().SUPABASE_SECRET_KEY}`).digest();

/** A student's id, encrypted. Buttons carry this, so user ids never reach a browser and can't be made up there. */
export function sealId(id: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  return Buffer.concat([iv, cipher.update(id, "utf8"), cipher.final(), cipher.getAuthTag()]).toString(
    "base64url",
  );
}

export function openId(ref: unknown): string | null {
  if (typeof ref !== "string" || ref.length > 200) return null;
  try {
    const raw = Buffer.from(ref, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(raw.subarray(-16));
    const id = Buffer.concat([decipher.update(raw.subarray(12, -16)), decipher.final()]).toString("utf8");
    return z.uuid().safeParse(id).data ?? null;
  } catch {
    return null;
  }
}
