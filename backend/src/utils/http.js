import { getConfig } from '../config/env.js';
import { AppError, ValidationError } from './errors.js';

export function buildCorsHeaders(originOverride) {
  const { corsOrigin } = getConfig();
  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': originOverride || corsOrigin,
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Amz-Date,X-Api-Key',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  };
}

export function jsonResponse(statusCode, payload, originOverride) {
  return {
    statusCode,
    headers: buildCorsHeaders(originOverride),
    body: JSON.stringify(payload),
  };
}

export function parseJsonBody(event) {
  if (!event || event.body == null || event.body === '') {
    return {};
  }
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body;

  if (typeof raw === 'object') {
    return raw;
  }

  try {
    const parsed = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ValidationError('Request body must be a JSON object');
    }
    return parsed;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new ValidationError('Malformed JSON in request body');
  }
}

export function getHeader(event, name) {
  const headers = event?.headers || {};
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      return v;
    }
  }
  return undefined;
}

export function logSafe(level, message, meta = {}) {
  const { logLevel } = getConfig();
  if (logLevel === 'silent') return;
  if (logLevel === 'error' && level !== 'error') return;

  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...meta,
  };
  if (level === 'error') {
    console.error(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}

export function mapErrorToResponse(err, requestId) {
  if (err instanceof AppError) {
    return jsonResponse(err.statusCode, {
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
      requestId,
    });
  }

  if (
    err?.name === 'ConditionalCheckFailedException' ||
    err?.name === 'TransactionCanceledException'
  ) {
    return jsonResponse(409, {
      success: false,
      error: {
        code: 'CONFLICT',
        message: 'Resource state changed concurrently; operation could not be completed',
      },
      requestId,
    });
  }

  logSafe('error', 'Unhandled backend error', {
    requestId,
    errorName: err?.name || 'Error',
    errorMessage: err?.message || 'Unknown error',
  });

  return jsonResponse(500, {
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected internal error occurred',
    },
    requestId,
  });
}

export function withHandler(fn) {
  return async (event) => {
    const method = event?.requestContext?.http?.method || event?.httpMethod || 'GET';
    const path = event?.rawPath || event?.path || '/';
    const requestId = event?.requestContext?.requestId || 'local';

    if (method === 'OPTIONS') {
      return jsonResponse(204, {});
    }

    try {
      logSafe('info', 'Incoming request', { requestId, method, path });
      return await fn(event, { method, path, requestId });
    } catch (err) {
      return mapErrorToResponse(err, requestId);
    }
  };
}
