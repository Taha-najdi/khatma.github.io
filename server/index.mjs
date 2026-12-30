import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from './app.mjs';

// Load optional local configuration from <cwd>/.env (e.g. Google OAuth credentials).
// Variables already present in the process environment take precedence.
const envFile = resolve(process.cwd(), '.env');
if (existsSync(envFile) && typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile(envFile);
  } catch {
    console.warn(`[khatma] could not read ${envFile}; continuing with process environment`);
  }
}

const port = Number(process.env.PORT) || 8787;
const isProd = process.env.NODE_ENV === 'production';
const { app, dataDir } = createApp({ serveStatic: isProd });

const server = app.listen(port, () => {
  console.log(`[khatma] local API + database ready on http://localhost:${port} (data: ${dataDir})`);
  if (isProd) console.log(`[khatma] serving production build on http://localhost:${port}`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[khatma] port ${port} is already in use. Set PORT to another port.`);
    process.exit(1);
  }
  throw err;
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  });
}
