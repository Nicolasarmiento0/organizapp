import { scrypt } from 'node:crypto';

/**
 * Utilidades de Autenticación con Web Crypto API nativa de Cloudflare Workers
 * (arquitectura Bearer Token estilo FinanzApp) con soporte retrocompatible
 * para contraseñas heredadas en formato scrypt de Better Auth.
 */

export interface CloudflareBindings {
  DB: D1Database;
  MEDIA_BUCKET?: R2Bucket;
  ASSETS?: Fetcher;
  APP_URL?: string;
  ACTION_TOKEN_SECRET?: string;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
}

export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 días

const PBKDF2_ITERATIONS = 100_000;
const LEGACY_SCRYPT_CONFIG = {
  N: 16384,
  r: 16,
  p: 1,
  dkLen: 64,
};

function bufferToHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBuffer(hex: string): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(hex.length / 2);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

function isValidHex(value: string): boolean {
  return value.length > 0 && value.length % 2 === 0 && /^[0-9a-f]+$/i.test(value);
}

async function timingSafeStringEqual(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const subtleWithTimingSafe = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (
      first: ArrayBufferView | ArrayBuffer,
      second: ArrayBufferView | ArrayBuffer
    ) => boolean;
  };
  if (typeof subtleWithTimingSafe.timingSafeEqual === 'function') {
    return subtleWithTimingSafe.timingSafeEqual(hashA, hashB);
  }
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.byteLength; i += 1) {
    diff |= bytesA[i]! ^ bytesB[i]!;
  }
  return diff === 0;
}

export async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `${bufferToHex(salt)}:${bufferToHex(derivedBits)}`;
}

async function verifyPbkdf2Password(
  password: string,
  saltHex: string,
  hashHex: string
): Promise<boolean> {
  if (!isValidHex(saltHex) || !isValidHex(hashHex)) {
    return false;
  }

  const encoder = new TextEncoder();
  const salt = hexToBuffer(saltHex);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return timingSafeStringEqual(bufferToHex(derivedBits), hashHex.toLowerCase());
}

function deriveLegacyScryptKey(password: string, saltHex: string): Promise<string> {
  return new Promise((resolve, reject) => {
    scrypt(
      password.normalize('NFKC'),
      saltHex,
      LEGACY_SCRYPT_CONFIG.dkLen,
      {
        N: LEGACY_SCRYPT_CONFIG.N,
        r: LEGACY_SCRYPT_CONFIG.r,
        p: LEGACY_SCRYPT_CONFIG.p,
        maxmem: 128 * LEGACY_SCRYPT_CONFIG.N * LEGACY_SCRYPT_CONFIG.r * 2,
      },
      (err, derivedKey) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(derivedKey.toString('hex'));
      }
    );
  });
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<{ valid: boolean; needsRehash: boolean }> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) {
    return { valid: false, needsRehash: false };
  }

  const [saltHex, hashHex] = parts;
  if (!saltHex || !hashHex) {
    return { valid: false, needsRehash: false };
  }

  // Formato nativo Web Crypto PBKDF2-SHA256 (32 bytes = 64 hex chars)
  if (hashHex.length === 64) {
    const valid = await verifyPbkdf2Password(password, saltHex, hashHex);
    return { valid, needsRehash: false };
  }

  // Formato heredado Better Auth scrypt (64 bytes = 128 hex chars)
  if (hashHex.length === 128 && isValidHex(hashHex)) {
    const derivedHex = await deriveLegacyScryptKey(password, saltHex);
    const valid = await timingSafeStringEqual(derivedHex, hashHex.toLowerCase());
    return { valid, needsRehash: valid };
  }

  return { valid: false, needsRehash: false };
}

export function generateSessionToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(32)));
  return bufferToHex(bytes);
}

export async function hashToken(token: string): Promise<string> {
  const encoder = new TextEncoder();
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(token));
  return bufferToHex(digest);
}

export function resolveActionTokenSecret(env: CloudflareBindings): string {
  return (
    env.ACTION_TOKEN_SECRET?.trim() ||
    env.BETTER_AUTH_SECRET?.trim() ||
    env.VAPID_PRIVATE_KEY?.trim() ||
    'organiza-reminder-action-fallback'
  );
}

export function resolveAppUrl(env: CloudflareBindings): string {
  return (
    env.VAPID_SUBJECT?.trim() ||
    env.APP_URL?.trim() ||
    env.BETTER_AUTH_URL?.trim() ||
    'https://organizapp.nsarmiento.workers.dev'
  );
}
