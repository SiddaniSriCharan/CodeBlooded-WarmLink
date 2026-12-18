import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { getConfig } from '../config/env.js';
import { createInMemoryDocClient } from './inMemoryDocClient.js';

let cachedDocClient = null;
let cachedMode = null;

export function getDocClient() {
  const { awsRegion, useInMemoryDb } = getConfig();
  const mode = useInMemoryDb ? 'memory' : `aws:${awsRegion}`;

  if (cachedDocClient && cachedMode === mode) {
    return cachedDocClient;
  }

  if (useInMemoryDb) {
    cachedDocClient = createInMemoryDocClient();
  } else {
    const lowLevelClient = new DynamoDBClient({ region: awsRegion });
    cachedDocClient = DynamoDBDocumentClient.from(lowLevelClient, {
      marshallOptions: {
        removeUndefinedValues: true,
        convertClassInstanceToMap: true,
      },
    });
  }

  cachedMode = mode;
  return cachedDocClient;
}

export function resetInMemoryDb() {
  if (cachedDocClient && typeof cachedDocClient.reset === 'function') {
    cachedDocClient.reset();
  }
}
