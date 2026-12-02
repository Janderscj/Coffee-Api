import MenuItem from '#models/menu-item.model.js';
import { createUserWithToken } from '../testing/auth.js';
import { useTestDatabase } from '../testing/db.js';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '#src/app.js';

useTestDatabase();

describe('PUT /api/menu/:id as admin', () => {
  test('updates an allowed field and leaves the others alone', async () => {
    const { token } = await createUserWithToken('admin');
    const item = await MenuItem.create({ name: 'Test Latte', price: 4.5, category: 'Hot' });

    const res = await request(app)
      .put(`/api/menu/${item._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ price: 6 });

    assert.equal(res.status, 200);
    const saved = await MenuItem.findById(item._id).lean();
    assert.equal(saved.price, 6);
    assert.equal(saved.name, 'Test Latte');
  });

  test('ignores update operators and _id in the request body', async () => {
    const { token } = await createUserWithToken('admin');
    const item = await MenuItem.create({ name: 'Test Latte', price: 4.5, category: 'Hot' });
    const strangerId = new mongoose.Types.ObjectId().toString();

    const res = await request(app)
      .put(`/api/menu/${item._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ price: 6, _id: strangerId, $unset: { name: 1 } });

    assert.equal(res.status, 200);
    const saved = await MenuItem.findById(item._id).lean();
    assert.equal(saved.price, 6);
    assert.equal(saved.name, 'Test Latte');
    assert.equal(String(saved._id), String(item._id));
  });
});

describe('DELETE /api/menu/:id as admin', () => {
  test('deletes the item', async () => {
    const { token } = await createUserWithToken('admin');
    const item = await MenuItem.create({ name: 'Test Latte', price: 4.5, category: 'Hot' });

    const res = await request(app)
      .delete(`/api/menu/${item._id}`)
      .set('Authorization', `Bearer ${token}`);

    assert.equal(res.status, 200);
    assert.equal(await MenuItem.countDocuments(), 0);
  });

  test('returns 404 for an item that does not exist', async () => {
    const { token } = await createUserWithToken('admin');

    const res = await request(app)
      .delete(`/api/menu/${new mongoose.Types.ObjectId()}`)
      .set('Authorization', `Bearer ${token}`);

    assert.equal(res.status, 404);
  });

  test('returns 404 for a malformed id', async () => {
    const { token } = await createUserWithToken('admin');

    const res = await request(app)
      .delete('/api/menu/not-an-id')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(res.status, 404);
  });
});
