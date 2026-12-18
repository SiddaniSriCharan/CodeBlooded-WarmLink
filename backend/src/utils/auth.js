import crypto from 'node:crypto';
import { getConfig } from '../config/env.js';
import { ForbiddenError, UnauthorizedError } from './errors.js';
import { getHeader } from './http.js';

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(JSON.stringify(input), 'utf8');
  return buf.toString('base64url');
}

function base64UrlDecode(segment) {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) {
    return false;
  }
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function signJwt(payload) {
  const { jwtSecret, jwtExpiresInSeconds } = getConfig();
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = {
    ...payload,
    iat: now,
    exp: now + jwtExpiresInSeconds,
  };
  const headerSegment = base64UrlEncode({ alg: 'HS256', typ: 'JWT' });
  const payloadSegment = base64UrlEncode(fullPayload);
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signature = crypto
    .createHmac('sha256', jwtSecret)
    .update(signingInput)
    .digest('base64url');
  return `${signingInput}.${signature}`;
}

export function verifyJwt(token) {
  const { jwtSecret } = getConfig();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new UnauthorizedError('Invalid authentication token');
  }
  const [headerSegment, payloadSegment, signatureSegment] = parts;
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const expectedSig = crypto
    .createHmac('sha256', jwtSecret)
    .update(signingInput)
    .digest('base64url');

  const sigBuf = Buffer.from(signatureSegment);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    throw new UnauthorizedError('Invalid authentication token signature');
  }

  let payload;
  try {
    payload = base64UrlDecode(payloadSegment);
  } catch {
    throw new UnauthorizedError('Malformed authentication token');
  }

  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp === 'number' && payload.exp < now) {
    throw new UnauthorizedError('Authentication token has expired');
  }

  return payload;
}

export function extractAuthContext(event) {
  // Support API Gateway JWT Authorizer (Amazon Cognito) claims when present
  const authorizerClaims = event?.requestContext?.authorizer?.jwt?.claims;
  if (authorizerClaims && authorizerClaims.sub) {
    const groups = authorizerClaims['cognito:groups'];
    const roleFromGroup = Array.isArray(groups) ? groups[0] : typeof groups === 'string' ? groups : undefined;
    return {
      userId: authorizerClaims.sub,
      email: authorizerClaims.email,
      role: authorizerClaims['custom:role'] || roleFromGroup || 'Donor',
      name: authorizerClaims.name || authorizerClaims.email,
      provider: 'cognito',
    };
  }

  const authHeader = getHeader(event, 'authorization');
  if (!authHeader) {
    return null;
  }

  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) {
    throw new UnauthorizedError('Authorization header must use Bearer token format');
  }

  const payload = verifyJwt(match[1]);
  if (!payload.userId || !payload.role) {
    throw new UnauthorizedError('Token missing required identity claims');
  }

  return {
    userId: payload.userId,
    email: payload.email,
    role: payload.role,
    name: payload.name,
    provider: 'jwt',
  };
}

export function requireAuth(event) {
  const auth = extractAuthContext(event);
  if (!auth) {
    throw new UnauthorizedError('Authentication token is required');
  }
  return auth;
}

export function requireRole(event, allowedRoles) {
  const auth = requireAuth(event);
  if (!allowedRoles.includes(auth.role)) {
    throw new ForbiddenError(
      `Role '${auth.role}' is not authorized. Required role: ${allowedRoles.join(' or ')}`
    );
  }
  return auth;
}
