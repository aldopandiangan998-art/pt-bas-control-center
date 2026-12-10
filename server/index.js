/**
 * server/index.js
 * Standalone HTTP server entrypoint starting Express API and Asia/Jakarta auto-lock scheduler.
 */
import fs from 'fs';
import { createApp } from './app.js';
import { getDbPath } from './db.js';

if (fs.existsSync('.env') && typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile('.env');
  } catch {
    // ignore missing or malformed .env
  }
}

const PORT = Number(process.env.PORT || 5000);
const { app, scheduler } = createApp({ enableScheduler: true });

const server = app.listen(PORT, () => {
  console.log(`PT BAS Control Center API running on http://localhost:${PORT}`);
  console.log(`Database path: ${getDbPath()}`);
});

const shutdown = () => {
  scheduler?.stop();
  server.close(() => process.exit(0));
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
