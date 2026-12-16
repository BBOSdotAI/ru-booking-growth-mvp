import { normalizeRepId } from './db.js';

const clients = new Set();

export function subscribeSse(req, res, repId = 'main') {
  const cleanRep = normalizeRepId(repId);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });

  const client = { res, repId: cleanRep };
  clients.add(client);

  res.write(`data: ${JSON.stringify({ type: 'connected', repId: cleanRep, ts: Date.now() })}\n\n`);

  const keepalive = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(keepalive);
      clients.delete(client);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(keepalive);
    clients.delete(client);
  });
}

export function broadcastEvent(repId = 'main', payload = {}) {
  const cleanRep = normalizeRepId(repId);
  const frame = `data: ${JSON.stringify({ ...payload, repId: cleanRep, ts: Date.now() })}\n\n`;
  for (const client of [...clients]) {
    if (client.repId === cleanRep || client.repId === 'all') {
      try {
        client.res.write(frame);
      } catch {
        clients.delete(client);
      }
    }
  }
}
