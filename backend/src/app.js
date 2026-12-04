import express from 'express';
import cookieParser from 'cookie-parser';
import logger from '#config/logger.js';
import helmet from 'helmet';
import cors from 'cors';
import { corsOptions } from '#config/cors.js';
import morgan from 'morgan';
import menuRoutes from '#routes/menu.routes.js';
import userRoutes from '#routes/user.routes.js';
import errorHandler from '#middleware/error.handler.js';
import { apiLimiter, authLimiter } from './middleware/rateLimit.js';
import { healthCheck } from '#controllers/health.controller.js';
import { register, metricsMiddleware } from '#utils/metrics.js';

// Initialize Express app
const app = express();

// Number of reverse proxies in front of the API: 1 = nginx (local), 2 = Caddy + nginx (production)
// Express uses it to find the real client IP in X-Forwarded-For, which the rate limiters count by.
const proxyHops = Number.parseInt(process.env.TRUST_PROXY_HOPS ?? '1', 10);
app.set('trust proxy', Number.isInteger(proxyHops) && proxyHops >= 0 ? proxyHops : 1);

app.use(helmet());
app.use(cors(corsOptions));
app.set('json spaces', 2);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(
  morgan('combined', {
    skip: req => req.url === '/health' || req.url === '/metrics',
    stream: {
      write: message => logger.info(message.trim()),
    },
  })
);
app.use(cookieParser());

app.get('/metrics', async (req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

// Health check endpoint
app.get('/health', healthCheck);

// Metrics middleware
app.use(metricsMiddleware);

// API routes
app.use('/api/menu', apiLimiter, menuRoutes);
app.use('/api/users', authLimiter, userRoutes);

// Error handling middleware
app.use(errorHandler);

export default app;
