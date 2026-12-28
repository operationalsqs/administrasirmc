import express from 'express';
import path from 'path';
import {createServer as createViteServer} from 'vite';
import {handleRmcApiRequest} from './server/rmcApi.ts';
import {handleRmcAiRequest} from './server/aiApi.ts';
import {subscribeRealtimeEvents} from './server/realtimeHub.ts';
import {extractSpreadsheetId} from './src/lib/sheetsApi.ts';

const PORT = 3000;

async function startServer() {
  const app = express();
  app.use(express.json({limit: '2mb'}));

  app.get('/api/rmc/events', (req, res) => {
    const rawId =
      typeof req.query.spreadsheetId === 'string'
        ? req.query.spreadsheetId
        : '';
    const sheetId = extractSpreadsheetId(rawId);
    if (!sheetId || !/^[a-zA-Z0-9-_]{10,120}$/.test(sheetId)) {
      res.status(400).json({error: 'ID Google Spreadsheet tidak valid.'});
      return;
    }
    subscribeRealtimeEvents(req, res, sheetId);
  });

  app.all('/api/rmc', (req, res) => {
    void handleRmcApiRequest(req, res);
  });

  app.all('/api/ai', (req, res) => {
    void handleRmcAiRequest(req, res);
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Administrasi RMC listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Administrasi RMC server:', err);
  process.exit(1);
});
