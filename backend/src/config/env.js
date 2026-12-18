import crypto from 'node:crypto';

// Generate an ephemeral fallback secret only for local non-production execution when JWT_SECRET is unset
const EPHEMERAL_DEV_SECRET = crypto.randomBytes(32).toString('hex');

export function getConfig() {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
  const jwtSecret = process.env.JWT_SECRET || (isProd ? '' : EPHEMERAL_DEV_SECRET);

  if (isProd && !jwtSecret) {
    throw new Error('JWT_SECRET environment variable must be configured in production');
  }

  return {
    awsRegion: process.env.AWS_REGION || 'ap-south-1',
    tableName: process.env.DYNAMODB_TABLE || 'WarmLinkTable',
    useInMemoryDb: process.env.USE_IN_MEMORY_DB === 'true',
    jwtSecret,
    jwtExpiresInSeconds: Number(process.env.JWT_EXPIRES_IN_SECONDS || 86400),
    corsOrigin: process.env.CORS_ORIGIN || '*',
    authMode: process.env.AUTH_MODE || 'jwt',
    cognitoIssuer: process.env.COGNITO_ISSUER || '',
    logLevel: process.env.LOG_LEVEL || 'info',
  };
}
