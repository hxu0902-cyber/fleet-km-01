// Fleet KM-01: minimal VLESS + WebSocket server (Node.js)
const http = require('http');
const net = require('net');
const { WebSocketServer } = require('ws');

const UUID = '6d77400e-d574-4e4b-9e3b-eacef1222444';
const UUID_BYTES = Buffer.from(UUID.replace(/-/g, ''), 'hex');
const PORT = process.env.PORT || 8080;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Fleet KM-01 online');
});

const wss = new WebSocketServer({
  server,
  handleProtocols: (protocols, req) => {
    if (protocols && protocols.length) {
      req._early = protocols[0];
      return protocols[0];
    }
    return false;
  },
});

wss.on('connection', (ws, req) => {
  let socket = null;
  let firstDone = false;

  const closeAll = () => {
    try { ws.close(); } catch (e) {}
    if (socket) { try { socket.destroy(); } catch (e) {} socket = null; }
  };

  const handleFirst = (chunk) => {
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    if (b.length < 24) throw new Error('short packet');
    if (!b.subarray(1, 17).equals(UUID_BYTES)) throw new Error('bad uuid');
    let idx = 17;
    const optLen = b[idx]; idx += 1 + optLen;
    const cmd = b[idx]; idx += 1;
    if (cmd !== 1) throw new Error('only tcp');
    const port = b.readUInt16BE(idx); idx += 2;
    const atype = b[idx]; idx += 1;
    let host;
    if (atype === 1) { host = Array.from(b.subarray(idx, idx + 4)).join('.'); idx += 4; }
    else if (atype === 2) { const len = b[idx]; idx += 1; host = b.subarray(idx, idx + len).toString('utf8'); idx += len; }
    else if (atype === 3) {
      const parts = [];
      for (let i = 0; i < 8; i++) parts.push(b.readUInt16BE(idx + i * 2).toString(16));
      host = parts.join(':'); idx += 16;
    } else throw new Error('bad atype');

    socket = net.connect({ host, port });
    socket.on('error', closeAll);
    socket.on('close', closeAll);
    ws.send(Buffer.from([b[0], 0]));
    const rest = b.subarray(idx);
    if (rest.length) socket.write(rest);
    socket.on('data', (data) => { try { ws.send(data); } catch (e) { closeAll(); } });
  };

  if (req._early) {
    firstDone = true;
    try {
      const raw = Buffer.from(req._early.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
      handleFirst(raw);
    } catch (e) { closeAll(); }
  }

  ws.on('message', (data) => {
    try {
      if (!firstDone) { firstDone = true; handleFirst(data); }
      else if (socket) { socket.write(Buffer.isBuffer(data) ? data : Buffer.from(data)); }
    } catch (e) { closeAll(); }
  });
  ws.on('close', closeAll);
  ws.on('error', closeAll);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('Fleet KM-01 listening on ' + PORT);
});
