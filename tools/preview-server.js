import http from 'node:http';
import {WebSocket, WebSocketServer} from 'ws';

function previewIdentity(request) {
  return request.headers.cookie?.match(/(?:^|;\s*)campus_preview=([a-f0-9-]{36})(?:;|$)/)?.[1];
}

function workerRequest(request, url, id, body) {
  const headers = new Headers();
  for (const key of ['origin', 'content-type', 'upgrade', 'cookie']) {
    if (request.headers[key]) headers.set(key, request.headers[key]);
  }
  // Retain matches created by earlier versions of the local preview.
  if (id) {
    headers.set('oai-authenticated-user-id', id);
    headers.set('oai-authenticated-user-full-name', 'Player ' + id.slice(0,4));
  }
  return new Request(url, {method:request.method, headers, body});
}

function rejectUpgrade(socket, status) {
  socket.end(`HTTP/1.1 ${status} ${http.STATUS_CODES[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

export function createPreviewServer({worker, connectMatchSocket, DB}) {
  const env = {DB};
  const sockets = new WebSocketServer({noServer:true, maxPayload:32_000, perMessageDeflate:false});
  const server = http.createServer(async (request, response) => {
    try {
      const id = previewIdentity(request);
      const url = new URL(request.url, 'http://' + request.headers.host);
      let body;
      if (request.method === 'POST') {
        const parts = [];
        for await (const chunk of request) parts.push(chunk);
        body = Buffer.concat(parts);
      }
      const result = await worker.fetch(workerRequest(request, url, id, body), env);
      response.writeHead(result.status, Object.fromEntries(result.headers));
      response.end(Buffer.from(await result.arrayBuffer()));
    } catch (error) {
      console.error(error);
      if (!response.headersSent) response.writeHead(500);
      response.end();
    }
  });
  server.on('upgrade', (request, networkSocket, head) => {
    let host, url;
    try {
      host = new URL('http://' + request.headers.host);
      url = new URL(request.url, host);
    } catch {
      rejectUpgrade(networkSocket, 400);
      return;
    }
    if (request.headers.origin !== host.origin || url.origin !== host.origin) {
      rejectUpgrade(networkSocket, 403);
      return;
    }
    const sunlit = url.pathname === '/api/sunlit/socket';
    if (!sunlit && url.pathname !== '/api/live/socket') {
      rejectUpgrade(networkSocket, 404);
      return;
    }
    const id = previewIdentity(request);
    sockets.handleUpgrade(request, networkSocket, head, socket => {
      socket.on('error', () => {});
      const fail = error => {
        console.error(error);
        if (socket.readyState === WebSocket.OPEN) socket.close(1011, 'Match unavailable');
      };
      try {
        Promise.resolve(connectMatchSocket(workerRequest(request, url, id), env, socket, sunlit)).catch(fail);
      } catch (error) {
        fail(error);
      }
    });
  });
  server.on('close', () => {
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
  });
  return server;
}
