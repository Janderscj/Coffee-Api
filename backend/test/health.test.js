import { test } from 'node:test';
import assert from 'node:assert';
import request from 'supertest';
import app from '../src/app.js';

test('GET /health responds with a status of ok, degraded or down', async () => {
  const res = await request(app).get('/health');
  assert.ok(['ok', 'degraded', 'down'].includes(res.body.status));
});
