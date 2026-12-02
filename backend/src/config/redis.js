import { createClient } from 'redis';
import logger from '#config/logger.js';

const redis = createClient({
  url: process.env.REDIS_URL,
  disableOfflineQueue: true, // fail fast while disconnected instead of queuing commands
  socket: {
    connectTimeout: 2000,
    // Retry forever with capped exponential backoff: 100ms, 200ms, 400ms ... up to 5s
    reconnectStrategy: retries => Math.min(100 * 2 ** retries, 5000),
  },
});

redis.on('error', err => logger.error('Redis error:', err.message));
redis.on('reconnecting', () => logger.warn('Redis reconnecting...'));
redis.on('ready', () => logger.info('Redis ready'));
redis.on('end', () => logger.warn('Redis connection closed'));

// Connect in the background so the API starts even if Redis is down.
// Until the client is ready, the cache is skipped and requests go to MongoDB (X-Cache: BYPASS).
redis.connect().catch(err => logger.error('Redis initial connect failed:', err.message));

export default redis;
