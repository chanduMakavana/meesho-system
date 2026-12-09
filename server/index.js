import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PORT = Number(process.env.PORT || 3456);

const app = express();
app.use(express.static(DIST_DIR));

app.use('/assets', (_req, res) => {
  res.status(404).type('text/plain').send('Asset not found.');
});

app.get('*', async (_req, res) => {
  try {
    await fs.access(path.join(DIST_DIR, 'index.html'));
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  } catch {
    res.status(404).send('App not built yet. Run "npm run build" first.');
  }
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Meesho Multi-Seller System running on http://localhost:${PORT}`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use.`);
    process.exit(1);
  }
  throw err;
});
