import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMigrations } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import authRoutes from './routes/auth.js';
import taxonomyRoutes from './routes/taxonomy.js';
import complaintRoutes from './routes/complaints.js';
import intelligenceRoutes from './routes/intelligence.js';
import cmsRoutes from './routes/cms.js';
import securityRoutes from './routes/security.js';
import {
  csrfProtectionMiddleware,
  securityHeadersMiddleware,
  wafAndAbuseMiddleware
} from './middleware/securityWaf.js';
import { requireApiKeyScope } from './middleware/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  runMigrations();
  seedDatabase();

  const app = express();
  app.disable('x-powered-by');

  const allowedOrigins = (process.env.ALLOWED_ORIGINS || process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    helmet({
      contentSecurityPolicy: false, // Configured explicitly in securityHeadersMiddleware
      crossOriginResourcePolicy: { policy: 'same-site' }
    })
  );
  app.use(securityHeadersMiddleware);

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
        return cb(new Error('Origin not allowed by CORS policy'));
      },
      credentials: true
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 400,
      standardHeaders: true,
      legacyHeaders: false
    })
  );

  app.use('/api', (req, res, next) => {
    const start = process.hrtime.bigint();
    const origEnd = res.end;
    res.end = function (...args) {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      if (!res.headersSent) {
        res.setHeader('X-Response-Time', `${ms.toFixed(2)}ms`);
      }
      return origEnd.apply(this, args);
    };
    next();
  });

  app.use('/api', csrfProtectionMiddleware(allowedOrigins), wafAndAbuseMiddleware);

  // Only public promotional banners are served statically; private citizen attachments stay isolated
  app.use('/uploads/banners', express.static(path.join(__dirname, 'uploads', 'banners'), { maxAge: '7d' }));

  const mountApi = (prefix) => {
    app.get(`${prefix}/health`, (_req, res) => {
      const mem = process.memoryUsage();
      res.json({
        status: 'ok',
        version: 'v1',
        service: 'MP Grievance Intelligence AI V2',
        uptimeSeconds: Math.round(process.uptime()),
        memoryMB: {
          rss: Math.round(mem.rss / 1048576),
          heapUsed: Math.round(mem.heapUsed / 1048576)
        },
        timestamp: new Date().toISOString()
      });
    });

    app.use(`${prefix}/auth`, authRoutes);
    app.use(`${prefix}/taxonomy`, taxonomyRoutes);
    app.use(`${prefix}/complaints`, complaintRoutes);
    app.use(`${prefix}/intelligence`, intelligenceRoutes);
    app.use(`${prefix}/cms`, cmsRoutes);
    app.use(`${prefix}/security`, securityRoutes);

    // Scoped external partner read endpoint protected by rotatable API Keys
    app.get(`${prefix}/partner/summary`, requireApiKeyScope('read:analytics'), (_req, res) => {
      res.json({ status: 'authorized', scope: 'read:analytics', timestamp: new Date().toISOString() });
    });
  };

  mountApi('/api/v1');
  mountApi('/api');

  app.use((err, _req, res, _next) => {
    const status = err.status || (err.message?.includes('CORS') ? 403 : 500);
    if (status >= 500) console.error('Server error:', err.message);
    res.status(status).json({
      error: process.env.NODE_ENV === 'production' && status >= 500 ? 'Internal server error' : err.message || 'Internal server error'
    });
  });

  return app;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const PORT = process.env.PORT || 5000;
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`MP Grievance Intelligence AI V2 Server running on http://localhost:${PORT}`);
  });
}
