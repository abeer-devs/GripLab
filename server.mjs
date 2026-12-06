import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { handleUsbSerial } from './usb-serial.mjs';

const files = new Map([
  ['/', ['./web/index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['./web/styles.css', 'text/css; charset=utf-8']],
  ['/app.mjs', ['./web/app.mjs', 'text/javascript; charset=utf-8']],
  ['/study.mjs', ['./web/study.mjs', 'text/javascript; charset=utf-8']],
  ['/plots.mjs', ['./web/plots.mjs', 'text/javascript; charset=utf-8']],
  ['/assets/pencil-grip-reference.png', ['./web/assets/pencil-grip-reference.png', 'image/png']],
]);
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (url.pathname.startsWith('/api/serial/')) {
      await handleUsbSerial(request, response, url);
      return;
    }
    const file = files.get(url.pathname);
    if (!file) {
      response.writeHead(404).end('Not found');
      return;
    }
    const content = await readFile(new URL(file[0], import.meta.url));
    response.writeHead(200, { 'Content-Type': file[1], 'Cache-Control': 'no-cache' });
    response.end(content);
  } catch {
    if (response.headersSent) response.destroy();
    else response.writeHead(500).end('Could not handle this request.');
  }
});

const port = Number(process.env.GRIPLAB_PORT || 4173);
server.listen(port, '127.0.0.1', () => {
  console.log(`GripLab is running at http://127.0.0.1:${port}`);
});
