import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../db/queries.ts';

const INITIAL_ADMIN_EMAIL = (
  process.env['INITIAL_ADMIN_EMAIL'] || 'filing.radical@gmail.com'
)
  .trim()
  .toLowerCase();

const SESSION_SECRET =
  process.env['SESSION_SECRET'] || crypto.randomBytes(32).toString('hex');

const ADMIN_TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

const CLIENT_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface AdminPrincipal {
  method: 'pin' | 'firebase';
  uid: string;
  email: string;
  dbUserId: number | null;
}

export interface ClientPrincipal {
  uid: string;
  email: string;
  fullName: string;
}

export interface AdminRequest extends Request {
  admin?: AdminPrincipal;
  client?: ClientPrincipal;
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPinHash(pin: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(pin, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function safeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function signAdminSessionToken(payload: {
  method: 'pin' | 'firebase';
  email: string;
  uid: string;
}): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + ADMIN_TOKEN_TTL_MS;
  const encoded = Buffer.from(
    JSON.stringify({
      m: payload.method,
      e: payload.email,
      u: payload.uid,
      exp: expiresAt,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return { token: `adms_${encoded}.${sig}`, expiresAt };
}

function verifyAdminSessionToken(token: string): AdminPrincipal | null {
  if (!token.startsWith('adms_')) return null;
  const raw = token.slice('adms_'.length);
  const dot = raw.indexOf('.');
  if (dot <= 0) return null;
  const encoded = raw.slice(0, dot);
  const providedSig = raw.slice(dot + 1);
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBufA = Buffer.from(providedSig);
  const sigBufB = Buffer.from(expectedSig);
  if (sigBufA.length !== sigBufB.length) return null;
  if (!crypto.timingSafeEqual(sigBufA, sigBufB)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as { m?: string; e?: string; u?: string; exp?: number };
    if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return {
      method: parsed.m === 'firebase' ? 'firebase' : 'pin',
      email: typeof parsed.e === 'string' ? parsed.e : 'recruiter',
      uid: typeof parsed.u === 'string' ? parsed.u : 'pin-admin',
      dbUserId: null,
    };
  } catch {
    return null;
  }
}

export function getInitialAdminEmail(): string {
  return INITIAL_ADMIN_EMAIL;
}

export function getConfiguredEnvPin(): string {
  return (process.env['ADMIN_PIN'] || '').trim();
}

export const requireAdmin = async (
  req: AdminRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Admin sign-in required.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing admin token.' });
    return;
  }

  // 1. Check signed server session token (from Recruiter PIN unlock)
  const sessionPrincipal = verifyAdminSessionToken(token);
  if (sessionPrincipal) {
    req.admin = sessionPrincipal;
    next();
    return;
  }

  // 2. Check Firebase ID token (Google Sign-In)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').trim().toLowerCase();
    const userRecord = await getOrCreateUser(
      decoded.uid,
      email,
      INITIAL_ADMIN_EMAIL
    );
    if (userRecord.role !== 'admin') {
      res
        .status(403)
        .json({ error: 'Your account does not have recruiter admin access.' });
      return;
    }
    req.admin = {
      method: 'firebase',
      uid: decoded.uid,
      email,
      dbUserId: userRecord.id,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired admin session.' });
  }
};

export function signClientSessionToken(payload: {
  uid: string;
  email: string;
  fullName: string;
}): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + CLIENT_TOKEN_TTL_MS;
  const encoded = Buffer.from(
    JSON.stringify({
      r: 'client',
      u: payload.uid,
      e: payload.email,
      n: payload.fullName,
      exp: expiresAt,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return { token: `clnt_${encoded}.${sig}`, expiresAt };
}

function verifyClientSessionToken(token: string): ClientPrincipal | null {
  if (!token.startsWith('clnt_')) return null;
  const raw = token.slice('clnt_'.length);
  const dot = raw.indexOf('.');
  if (dot <= 0) return null;
  const encoded = raw.slice(0, dot);
  const providedSig = raw.slice(dot + 1);
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBufA = Buffer.from(providedSig);
  const sigBufB = Buffer.from(expectedSig);
  if (sigBufA.length !== sigBufB.length) return null;
  if (!crypto.timingSafeEqual(sigBufA, sigBufB)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as { r?: string; u?: string; e?: string; n?: string; exp?: number };
    if (
      parsed.r !== 'client' ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp ||
      typeof parsed.u !== 'string' ||
      !parsed.u
    ) {
      return null;
    }
    return {
      uid: parsed.u,
      email: typeof parsed.e === 'string' ? parsed.e : '',
      fullName: typeof parsed.n === 'string' ? parsed.n : 'Client',
    };
  } catch {
    return null;
  }
}

export const requireClient = (
  req: AdminRequest,
  res: Response,
  next: NextFunction
): void => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Please log in to your jobseeker account.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const clientPrincipal = verifyClientSessionToken(token);
  if (!clientPrincipal) {
    res.status(401).json({ error: 'Session expired. Please log in again.' });
    return;
  }
  req.client = clientPrincipal;
  next();
};

export const requireClientOrAdmin = async (
  req: AdminRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Please register or log in before searching for jobs.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Please register or log in before searching for jobs.' });
    return;
  }

  // 1. Admin session token
  const adminPrincipal = verifyAdminSessionToken(token);
  if (adminPrincipal) {
    req.admin = adminPrincipal;
    next();
    return;
  }

  // 2. Portal Client session token
  const clientPrincipal = verifyClientSessionToken(token);
  if (clientPrincipal) {
    req.client = clientPrincipal;
    next();
    return;
  }

  // 3. Firebase ID token (Admin Google Sign-In)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').trim().toLowerCase();
    const userRecord = await getOrCreateUser(
      decoded.uid,
      email,
      INITIAL_ADMIN_EMAIL
    );
    if (userRecord.role === 'admin') {
      req.admin = {
        method: 'firebase',
        uid: decoded.uid,
        email,
        dbUserId: userRecord.id,
      };
      next();
      return;
    }
  } catch {
    // Fall through to 401
  }

  res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
};

