import "server-only";
import crypto from "crypto";

const PASSCODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function normalizeIdentifier(raw: string): string {
  return raw.trim().toUpperCase();
}

export function buildParticipantAuthEmail(normalizedIdentifier: string): string {
  const lower = normalizedIdentifier.toLowerCase();
  const isCleanLocalPart = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(lower);

  if (isCleanLocalPart && lower.length <= 48) {
    return `${lower}@qok-players.example.com`;
  }

  const encoded = Buffer.from(lower, "utf8").toString("hex").slice(0, 48);
  return `p-${encoded}@qok-players.example.com`;
}

export function generateTemporaryPasscode(length = 8): string {
  let result = "";
  for (let i = 0; i < length; i += 1) {
    result += PASSCODE_ALPHABET[crypto.randomInt(0, PASSCODE_ALPHABET.length)];
  }
  return result;
}

export function pickRandomAnonymousPlayerId(usedIds: Set<string>): string {
  const available: string[] = [];
  for (let num = 100; num <= 999; num += 1) {
    const candidate = `PLY-${num}`;
    if (!usedIds.has(candidate)) {
      available.push(candidate);
    }
  }

  if (available.length > 0) {
    const chosen = available[crypto.randomInt(0, available.length)];
    usedIds.add(chosen);
    return chosen;
  }

  // Fallback for >900 total historic players
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const suffix = crypto.randomBytes(2).toString("hex").toUpperCase();
    const candidate = `PLY-${suffix}`;
    if (!usedIds.has(candidate)) {
      usedIds.add(candidate);
      return candidate;
    }
  }

  throw new Error("Unable to allocate a unique anonymous player ID.");
}

export function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const temp = items[i];
    items[i] = items[j];
    items[j] = temp;
  }
  return items;
}