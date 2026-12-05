import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import http from 'node:http';
import WebSocket from 'ws';
import {createPreviewServer} from '../tools/preview-server.js';
import {streamConnection} from './transport.js';
import worker from '../dist/server/index.js';

const host = 'localhost:4173';
const origin = 'http://' + host;

function setup() {
  const DB = {kind:'isolated'};
  const connections = [];
  const requests = [];
  const server = createPreviewServer({
    DB,
    worker: {async fetch(request, env) {
      requests.push({request, env});
      if (new URL(request.url).pathname === '/') return worker.fetch(request, env);
      return Response.json({id:request.headers.get('oai-authenticated-user-id'),cookie:request.headers.get('cookie')});
    }},
    connectMatchSocket(request, env, socket, sunlit) {
      connections.push({request, env, sunlit, open:socket.readyState === WebSocket.OPEN});
      socket.addEventListener('message', event => socket.send(event.data));
      socket.send(JSON.stringify({type:'snapshot', sunlit}));
    }
  });
  return {DB, connections, requests, server};
}

function request(server, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(origin + path, {
      headers,
      createConnection:() => streamConnection(server)
    }, async response => {
      const parts = [];
      for await (const part of response) parts.push(part);
      resolve({status:response.statusCode, headers:response.headers, body:Buffer.concat(parts).toString()});
    });
    req.on('error', reject);
    req.end();
  });
}

function upgrade(server, path, options = {}) {
  return new WebSocket('ws://' + host + path, {
    createConnection:() => streamConnection(server),
    ...options
  });
}

test('preview sockets share the browser session and database with HTTP for both maps', async () => {
  const {DB, connections, requests, server} = setup();
  const page = await request(server, '/');
  assert.equal(page.status, 200);
  assert.match(page.headers['set-cookie'][0], /; Secure; HttpOnly; SameSite=Lax/);
  const cookie = page.headers['set-cookie'][0].split(';')[0];
  const response = await request(server, '/api/live', {'Cookie':cookie, 'oai-authenticated-user-id':'spoofed'});
  assert.deepEqual(JSON.parse(response.body), {id:null,cookie});
  assert.equal(requests.at(-1).env.DB, DB);
  assert.equal(response.headers['set-cookie'], undefined);

  for (const [path, sunlit] of [['/api/live/socket', false], ['/api/sunlit/socket?edition=15000', true]]) {
    const client = upgrade(server, path, {origin, headers:{Cookie:cookie, 'oai-authenticated-user-id':'spoofed'}});
    try {
      const [raw] = await once(client, 'message');
      assert.deepEqual(JSON.parse(raw), {type:'snapshot', sunlit});
      const latest = connections.at(-1);
      assert.equal(latest.open, true);
      assert.equal(latest.request.url, origin + path);
      assert.equal(latest.request.headers.get('origin'), origin);
      assert.equal(latest.request.headers.get('oai-authenticated-user-id'), null);
      assert.equal(latest.request.headers.get('cookie'), cookie);
      assert.equal(latest.env.DB, DB);
      client.send('move');
      const [echo] = await once(client, 'message');
      assert.equal(echo.toString(), 'move');
    } finally {
      client.terminate();
    }
  }
});

test('preview rejects missing or foreign origins and unknown routes before opening a worker socket', async () => {
  const {connections, server} = setup();
  const page = await request(server, '/');
  const cookie = page.headers['set-cookie'][0].split(';')[0];
  for (const [path, options, status] of [
    ['/api/live/socket', {origin:'https://example.invalid', headers:{Cookie:cookie}}, 403],
    ['/api/live/socket', {headers:{Cookie:cookie}}, 403],
    ['/api/live/other', {origin, headers:{Cookie:cookie}}, 404]
  ]) {
    const client = upgrade(server, path, options);
    try {
      const [, response] = await once(client, 'unexpected-response');
      assert.equal(response.statusCode, status);
      response.resume();
    } finally {
      client.on('error', () => {});
      client.terminate();
    }
  }
  assert.deepEqual(connections, []);
});
