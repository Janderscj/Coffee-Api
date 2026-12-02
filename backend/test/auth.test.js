import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '#src/app.js';

describe('admin routes without a token', () => {
  test('POST /api/menu returns 401', async () => {
    const res = await request(app)
      .post('/api/menu')
      .send({ name: 'Sneaky Latte', price: 4, category: 'Hot' });
    assert.equal(res.status, 401);
  });

  test('GET /api/menu/all returns 401', async () => {
    const res = await request(app).get('/api/menu/all');
    assert.equal(res.status, 401);
  });
  test('PUT /api/menu/:id returns 401', async () => {
    const res = await request(app).put('/api/menu/507f1f77bcf86cd799439011').send({ price: 1 });
    assert.equal(res.status, 401);
  });

  test('DELETE /api/menu/:id returns 401', async () => {
    const res = await request(app).delete('/api/menu/507f1f77bcf86cd799439011');
    assert.equal(res.status, 401);
  });
});
