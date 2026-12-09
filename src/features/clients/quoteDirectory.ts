import { documentDir, join } from "@tauri-apps/api/path";
import { mkdir } from "@tauri-apps/plugin-fs";

export function sanitizeFileNamePart(value: string, maxLength = 72): string {
  const cleaned = value.trim().replace(/[\\/:*?"<>|\x00-\x1f\x7f]+/g, "-");
  const bounded = cleaned.slice(0, maxLength).replace(/[\uD800-\uDBFF]$/, "");
  return bounded.replace(/[. ]+$/, "") || "cotizacion";
}

export async function clientQuoteFolderName(clientName: string): Promise<string> {
  // The trimmed name is the same case-sensitive key used by the clients table.
  const key = clientName.trim();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  const suffix = Array.from(new Uint8Array(digest, 0, 12), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const label = sanitizeFileNamePart(key, 48);
  const reserved = /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])\s*(\.|$)/i.test(label);
  return `${reserved ? "_" : ""}${label} - ${suffix}`;
}

export async function clientQuoteDirectory(clientName: string): Promise<string> {
  return join(await documentDir(), "Cotizaciones", await clientQuoteFolderName(clientName));
}

export async function ensureClientQuoteDirectory(clientName: string): Promise<void> {
  await mkdir(await clientQuoteDirectory(clientName), { recursive: true });
}
