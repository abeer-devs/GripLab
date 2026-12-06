const knownVendors = {
  '2341': 'Arduino', '2a03': 'Arduino', '1a86': 'USB serial (CH34x)',
  '10c4': 'USB serial (CP210x)', '0403': 'USB serial (FTDI)',
};

function sendJson(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

async function usbPorts(SerialPort) {
  const ports = await SerialPort.list();
  return ports.filter(({ path, vendorId, pnpId, manufacturer }) => {
    const identification = `${path} ${pnpId ?? ''} ${manufacturer ?? ''}`;
    return !/bluetooth|\bbth(enum|ledevice|modem)?\\|rfcomm/i.test(identification)
      && Boolean(vendorId || /\busb(?:\\|[-_])|\bvid_[a-f\d]{4}/i.test(pnpId ?? '')
        || /^\/dev\/(?:tty(?:ACM|USB)\d+|cu\.(?:usb|wchusb|slab_usb).*)/i.test(path))
      && !(path.startsWith('/dev/tty.') && ports.some((other) => other.path === path.replace('/tty.', '/cu.')));
  }).map(({ path, manufacturer, vendorId }) => ({
    path,
    label: knownVendors[vendorId?.toLowerCase()] ?? manufacturer ?? 'USB serial device',
  })).sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
}

export async function handleUsbSerial(request, response, url) {
  const host = request.headers.host ?? '';
  const expectedOrigin = `http://${host}`;
  if (!/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(host)
    || ['cross-site', 'same-site'].includes(request.headers['sec-fetch-site'])
    || (request.headers.origin && request.headers.origin !== expectedOrigin)
    || (request.method === 'POST' && request.headers.origin !== expectedOrigin)) {
    sendJson(response, 403, { error: 'Open GripLab directly on this computer to use USB serial.' });
    return;
  }

  const listing = request.method === 'GET' && url.pathname === '/api/serial/ports';
  const streaming = request.method === 'POST' && url.pathname === '/api/serial/read';
  if (!listing && !streaming) {
    sendJson(response, 404, { error: 'Unknown USB serial request.' });
    return;
  }

  let SerialPort;
  try {
    ({ SerialPort } = await import('serialport'));
  } catch {
    sendJson(response, 503, { error: 'USB support requires npm ci in the GripLab folder. Then restart the server.' });
    return;
  }

  let ports;
  try {
    ports = await usbPorts(SerialPort);
  } catch {
    sendJson(response, 500, { error: 'Could not list USB serial ports. Reconnect the board and refresh the list.' });
    return;
  }
  if (response.destroyed) return;
  if (listing) {
    sendJson(response, 200, { ports });
    return;
  }
  const path = url.searchParams.get('path');
  if (!ports.some((port) => port.path === path)) {
    sendJson(response, 404, { error: 'This USB port is no longer available. Reconnect the board and refresh the list.' });
    return;
  }

  const serial = new SerialPort({ path, baudRate: 115200, autoOpen: false, endOnClose: true });
  response.once('close', () => {
    serial.unpipe(response);
    if (serial.isOpen) serial.close(() => {});
  });
  serial.on('error', () => {
    if (!response.destroyed) response.destroy();
  });
  serial.once('close', () => {
    if (!response.destroyed) response.end();
  });
  serial.open((error) => {
    if (response.destroyed) {
      if (serial.isOpen) serial.close(() => {});
      return;
    }
    if (error) {
      sendJson(response, 409, { error: `Could not open ${path}. Close Arduino IDE's Serial Monitor or Plotter and try again.` });
      return;
    }
    response.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' });
    response.flushHeaders();
    serial.pipe(response);
  });
}
