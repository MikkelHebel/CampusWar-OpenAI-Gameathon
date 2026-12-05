import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import http from 'node:http';
import WebSocket from 'ws';
import {createPreviewServer} from '../tools/preview-server.js';
import {streamConnection} from './transport.js';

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
      return Response.json({id:request.headers.get('oai-authenticated-user-id')});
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
  const signIn = await request(server, '/signin-with-chatgpt?return_to=%2F%3Fworld%3Dclassic');
  assert.equal(signIn.status, 303);
  assert.equal(signIn.headers.location, '/?world=classic');
  assert.match(signIn.headers['set-cookie'][0], /HttpOnly; SameSite=Lax; Path=\//);
  const cookie = signIn.headers['set-cookie'][0].split(';')[0];
  const response = await request(server, '/api/live', {'Cookie':cookie, 'oai-authenticated-user-id':'spoofed'});
  const {id} = JSON.parse(response.body);
  assert.equal(cookie, 'campus_preview=' + id);
  assert.equal(requests[0].env.DB, DB);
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
      assert.equal(latest.request.headers.get('oai-authenticated-user-id'), id);
      assert.equal(latest.env.DB, DB);
      client.send('move');
      const [echo] = await once(client, 'message');
      assert.equal(echo.toString(), 'move');
    } finally {
      client.terminate();
    }
  }
});

test('preview rejects foreign origins and unauthenticated upgrades before opening a worker socket', async () => {
  const {connections, server} = setup();
  const signIn = await request(server, '/signin-with-chatgpt');
  const cookie = signIn.headers['set-cookie'][0].split(';')[0];
  for (const [path, options, status] of [
    ['/api/live/socket', {origin:'https://example.invalid', headers:{Cookie:cookie}}, 403],
    ['/api/live/socket', {headers:{Cookie:cookie}}, 403],
    ['/api/sunlit/socket', {origin}, 401],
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
