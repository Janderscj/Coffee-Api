import { describe, test, before, after, beforeEach } from 'node:test';
import MenuItem from '#models/menu-Item.model.js';
import { createUserWithToken } from '../testing/auth.js';
import User from '#models/user.model.js';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '#src/app.js';

before(async () => {
  const uri = process.env.MONGO_URI;
  if (!uri.includes('test')) {
    throw new Error('Database URI must include "test"');
  }
  await mongoose.connect(uri);
});

after(async () => {
  await mongoose.disconnect();
});

beforeEach(async () => {
  await MenuItem.deleteMany({});
  await User.deleteMany({});
});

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
