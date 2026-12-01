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

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  runMigrations();
  seedDatabase();

  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173', credentials: true }));
  app.use(express.json({ limit: '2mb' }));
  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false
    })
  );

  app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'MP Grievance Intelligence AI V2', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/taxonomy', taxonomyRoutes);
  app.use('/api/complaints', complaintRoutes);
  app.use('/api/intelligence', intelligenceRoutes);
  app.use('/api/cms', cmsRoutes);

  app.use((err, _req, res, _next) => {
    console.error('Server error:', err.message);
    res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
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
