'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { App } = require('../framework/app');
const { HttpError } = require('../framework/http-error');
const { Router } = require('../framework/router');

async function startApp(app) {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

async function request(base, method, urlPath, body) {
  const options = { method, headers: {} };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const res = await fetch(base + urlPath, options);
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = text;
  }
  return { status: res.status, data, text, headers: res.headers };
}

test('routes GET with params, query and 404', async () => {
  const app = new App();
  app.get('/hello/:name', (req, res) => {
    res.json({
      name: req.params.name,
      greeting: req.query.greeting || 'hi',
      method: req.method,
      path: req.path
    });
  });

  const env = await startApp(app);
  try {
    const res = await request(env.base, 'GET', '/hello/World?greeting=hey');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /application\/json/);
    assert.deepEqual(res.data, { name: 'World', greeting: 'hey', method: 'GET', path: '/hello/World' });

    const decoded = await request(env.base, 'GET', '/hello/%D0%9C%D0%B8%D1%80');
    assert.equal(decoded.status, 200);
    assert.equal(decoded.data.name, 'Мир');
    assert.equal(decoded.data.greeting, 'hi');

    const missing = await request(env.base, 'GET', '/missing');
    assert.equal(missing.status, 404);
    assert.deepEqual(missing.data, { error: 'Not Found' });
  } finally {
    await env.close();
  }
});

test('router matches static and parameter routes directly', () => {
  const handler = async () => {};
  const router = new Router();
  router.add('get', '/items/:id', handler);
  router.add('GET', '/health', handler);

  const match = router.match('GET', '/items/42');
  assert.equal(match.handler, handler);
  assert.deepEqual(match.params, { id: '42' });
  assert.equal(router.match('POST', '/items/42'), null);
  assert.equal(router.match('GET', '/items/42/extra'), null);
  const withSlash = router.match('GET', '/health/');
  const withoutSlash = router.match('GET', '/health');
  assert.ok(withSlash);
  assert.ok(withoutSlash);
  assert.equal(withSlash.handler, handler);
  assert.deepEqual(withSlash.params, {});

  assert.throws(() => router.match('GET', '/items/%E0%A4%A'), /Invalid URL encoding/);
  assert.throws(() => router.add('GET', 'no-slash', handler), TypeError);
});

test('parses JSON body for POST and rejects invalid bodies', async () => {
  const app = new App();
  app.post('/echo', (req, res) => {
    res.status(201).json({ method: req.method, body: req.body });
  });

  const env = await startApp(app);
  try {
    const ok = await request(env.base, 'POST', '/echo', { a: 1, nested: { b: true } });
    assert.equal(ok.status, 201);
    assert.deepEqual(ok.data, { method: 'POST', body: { a: 1, nested: { b: true } } });

    const invalidJson = await request(env.base, 'POST', '/echo', '{broken');
    assert.equal(invalidJson.status, 400);
    assert.deepEqual(invalidJson.data, { error: 'Invalid JSON' });

    const stringBody = await request(env.base, 'POST', '/echo', '"hello"');
    assert.equal(stringBody.status, 400);
    assert.deepEqual(stringBody.data, { error: 'Request body must be a JSON object' });

    const arrayBody = await request(env.base, 'POST', '/echo', '[1, 2, 3]');
    assert.equal(arrayBody.status, 400);
    assert.deepEqual(arrayBody.data, { error: 'Request body must be a JSON object' });

    const emptyObject = await request(env.base, 'POST', '/echo', {});
    assert.equal(emptyObject.status, 201);
    assert.deepEqual(emptyObject.data, { method: 'POST', body: {} });
  } finally {
    await env.close();
  }
});

test('middleware runs in order and can stop the chain', async () => {
  const app = new App();
  const events = [];

  app.use(async (req, res, next) => {
    events.push('first:before');
    await next();
    events.push('first:after');
  });

  app.use(async (req, res, next) => {
    if (req.path === '/blocked') {
      res.status(403).json({ error: 'Blocked' });
      return;
    }
    events.push('second');
    await next();
  });

  app.get('/order', (req, res) => {
    events.push('handler');
    res.send('ok');
  });

  const env = await startApp(app);
  try {
    const res = await request(env.base, 'GET', '/order');
    assert.equal(res.status, 200);
    assert.equal(res.text, 'ok');
    assert.match(res.headers.get('content-type'), /^text\/plain/);
    assert.deepEqual(events, ['first:before', 'second', 'handler', 'first:after']);

    events.length = 0;
    const blocked = await request(env.base, 'GET', '/blocked');
    assert.equal(blocked.status, 403);
    assert.deepEqual(blocked.data, { error: 'Blocked' });
    assert.deepEqual(events, ['first:before', 'first:after']);
  } finally {
    await env.close();
  }
});

test('error middleware handles thrown errors and HttpError', async () => {
  const app = new App();
  const errors = [];

  app.use((err, req, res, next) => {
    errors.push(err.message);
    if (req.path === '/recover') {
      res.status(400).json({ error: 'Recovered' });
      return;
    }
    next(err);
  });

  app.get('/recover', () => {
    throw new HttpError(400, 'bad');
  });
  app.get('/teapot', () => {
    throw new HttpError(418, "I'm a teapot");
  });
  app.get('/boom', () => {
    throw new Error('boom');
  });

  const env = await startApp(app);
  const originalError = console.error;
  console.error = () => {};
  try {
    const recovered = await request(env.base, 'GET', '/recover');
    assert.equal(recovered.status, 400);
    assert.deepEqual(recovered.data, { error: 'Recovered' });

    const teapot = await request(env.base, 'GET', '/teapot');
    assert.equal(teapot.status, 418);
    assert.deepEqual(teapot.data, { error: "I'm a teapot" });

    const boom = await request(env.base, 'GET', '/boom');
    assert.equal(boom.status, 500);
    assert.deepEqual(boom.data, { error: 'Internal Server Error' });

    assert.deepEqual(errors, ['bad', "I'm a teapot", 'boom']);
  } finally {
    console.error = originalError;
    await env.close();
  }
});

test('async handlers and response helpers', async () => {
  const app = new App();

  app.get('/async', async (req, res) => {
    await new Promise((resolve) => setTimeout(resolve, 10));
    res.json({ ok: true });
  });
  app.get('/text', (req, res) => {
    res.set('X-Test', 'yes').status(202).send('plain');
  });
  app.get('/object', (req, res) => {
    res.send({ a: 1 });
  });
  app.get('/empty', (req, res) => {
    res.status(204).end();
  });
  app.get('/no-response', () => {});

  const env = await startApp(app);
  try {
    const asyncRes = await request(env.base, 'GET', '/async');
    assert.equal(asyncRes.status, 200);
    assert.deepEqual(asyncRes.data, { ok: true });

    const textRes = await request(env.base, 'GET', '/text');
    assert.equal(textRes.status, 202);
    assert.equal(textRes.headers.get('x-test'), 'yes');
    assert.match(textRes.headers.get('content-type'), /^text\/plain/);
    assert.equal(textRes.text, 'plain');

    const objectRes = await request(env.base, 'GET', '/object');
    assert.equal(objectRes.status, 200);
    assert.match(objectRes.headers.get('content-type'), /application\/json/);
    assert.deepEqual(objectRes.data, { a: 1 });

    const emptyRes = await request(env.base, 'GET', '/empty');
    assert.equal(emptyRes.status, 204);
    assert.equal(emptyRes.text, '');

    const noResponse = await request(env.base, 'GET', '/no-response');
    assert.equal(noResponse.status, 204);
    assert.equal(noResponse.text, '');
  } finally {
    await env.close();
  }
});
