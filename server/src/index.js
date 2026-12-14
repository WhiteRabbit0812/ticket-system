import { mkdir } from 'node:fs/promises';
import { app } from './app.js';
import { config } from './config.js';

await mkdir(config.uploadDir, { recursive: true });

const server = app.listen(config.port, config.host, () => {
  const { address, port } = server.address();
  console.log(`Server listening on http://${address.includes(':') ? `[${address}]` : address}:${port}`);
  console.log(`Database: ${config.db.database}, uploads: ${config.uploadDir}`);
  if (config.serveClient) console.log(`Serving the web app from ${config.clientDist}`);
});
