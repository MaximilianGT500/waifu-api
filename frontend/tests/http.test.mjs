import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { ApiError, isAbort, isApiError, parseBody, send, serializeParams } from '../src/services/http.ts';

const limits = { timeout: 2000, uploadTimeout: 2000 };
let server;
let base;

before(async () => {
    server = createServer(async (req, res) => {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const reply = (status, body, type = 'application/json') => {
            res.writeHead(status, { 'Content-Type': type });
            res.end(body);
        };
        if (req.url.startsWith('/slow')) return setTimeout(() => reply(200, '{}'), 1500);
        if (req.url.startsWith('/empty')) return res.writeHead(204).end();
        if (req.url.startsWith('/broken')) return reply(502, '<html>', 'text/html');
        if (req.url.startsWith('/invalid')) return reply(400, JSON.stringify({ errors: { name: ['Too long'] } }));
        if (req.url.startsWith('/drop')) return req.socket.destroy();
        reply(200, JSON.stringify({ method: req.method, url: req.url, type: req.headers['content-type'], token: req.headers.authorization, body: Buffer.concat(chunks).toString() }));
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test('parameters repeat lists and leave out empty values', () => {
    assert.equal(serializeParams({ tags: ['a', 'b c'], page: 2, all: false, none: undefined, nil: null }), 'tags=a&tags=b+c&page=2&all=false');
    assert.equal(serializeParams(new URLSearchParams('a=1&a=2')), 'a=1&a=2');
    assert.equal(serializeParams({ from: new Date(0) }), 'from=1970-01-01T00%3A00%3A00.000Z');
    assert.equal(serializeParams(), '');
});

test('bodies are JSON when possible', () => {
    assert.deepEqual(parseBody('{"a":1}'), { a: 1 });
    assert.equal(parseBody('plain'), 'plain');
    assert.equal(parseBody(''), '');
});

test('requests carry method, headers and JSON', async () => {
    const { data } = await send(`${base}/echo`, 'PATCH', { data: { name: 'Mia' }, headers: { Authorization: 'Bearer x' } }, limits);
    assert.deepEqual(data, { method: 'PATCH', url: '/echo', type: 'application/json', token: 'Bearer x', body: '{"name":"Mia"}' });
    const empty = await send(`${base}/echo`, 'POST', {}, limits);
    assert.equal(empty.data.type, undefined);
    assert.equal((await send(`${base}/empty`, 'DELETE', {}, limits)).data, '');
});

test('failed requests keep status and body', async () => {
    await assert.rejects(send(`${base}/invalid`, 'GET', {}, limits), (error) => {
        assert.ok(isApiError(error));
        assert.equal(error.code, 'response');
        assert.equal(error.response.status, 400);
        assert.deepEqual(error.response.data.errors, { name: ['Too long'] });
        return true;
    });
    await assert.rejects(send(`${base}/broken`, 'GET', { responseType: 'blob' }, limits), (error) => error.response.data === '<html>');
    await assert.rejects(send(`${base}/drop`, 'GET', {}, limits), (error) => error instanceof ApiError && error.code === 'network');
});

test('timeouts and cancelled requests are told apart', async () => {
    await assert.rejects(send(`${base}/slow`, 'GET', { timeout: 50 }, limits), (error) => isApiError(error) && error.code === 'timeout');
    const controller = new AbortController();
    const pending = send(`${base}/slow`, 'GET', { signal: controller.signal }, limits);
    setTimeout(() => controller.abort(), 50);
    await assert.rejects(pending, (error) => isAbort(error) && !isApiError(error));
    await assert.rejects(send(`${base}/echo`, 'GET', { signal: AbortSignal.abort() }, limits), isAbort);
});
