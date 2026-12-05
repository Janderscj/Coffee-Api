import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { useTestDatabase } from '../testing/db.js';

// Production runs behind two proxies: Caddy -> nginx -> Express
// Set the hop count before the aoo is loaded, because app.js reads it at startup
process.env.TRUST_PROXY_HOPS = '2';
const { default: app } = await import('#src/app.js');

useTestDatabase();

const CADDY_IP = '172.18.0.2';
const remaining = res => Number(res.headers['x-ratelimit-remaining']);
const fromClient = ip => request(app).get('/api/menu').set('X-Forwarded-For', `${ip}, ${CADDY_IP}`);

describe('client IP behind Caddy and nginx (TRUST_PROXY_HOPS=2)', () => {
  test('different clients get separate rate limit counters', async () => {
    const a = await fromClient('203.0.113.1');
    const b = await fromClient('203.0.113.2');
    assert.equal(remaining(b), remaining(a));
  });

  test('the same client shares one counter', async () => {
    const first = await fromClient('203.0.113.3');
    const second = await fromClient('203.0.113.3');
    assert.equal(remaining(second), remaining(first) - 1);
  });
});
