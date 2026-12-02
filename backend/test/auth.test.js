import { createUserWithToken } from '../testing/auth.js';
import { useTestDatabase } from '../testing/db.js';
import MenuItem from '#models/menu-item.model.js';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '#src/app.js';

useTestDatabase();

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

describe('POST /api/menu with a token', () => {
  const newItem = { name: 'Test Latte', price: 4.5, category: 'Hot' };

  test('returns 403 for a normal user and creates nothing', async () => {
    const { token } = await createUserWithToken('user');
    const res = await request(app)
      .post('/api/menu')
      .set('Authorization', `Bearer ${token}`)
      .send(newItem);
    assert.equal(res.status, 403);
    assert.equal(await MenuItem.countDocuments(), 0);
  });

  test('returns 201 for an admin and creates the item', async () => {
    const { token } = await createUserWithToken('admin');
    const res = await request(app)
      .post('/api/menu')
      .set('Authorization', `Bearer ${token}`)
      .send(newItem);
    assert.equal(res.status, 201);
    assert.equal(await MenuItem.countDocuments(), 1);
  });
});
