import { describe, test, before, after, afterEach, beforeEach } from 'node:test';
import MenuItem from '#models/menu-Item.model.js';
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

describe('POST /api/users (registration)', () => {
  const newUser = { name: 'Test Person', email: 'person@example.com', password: 'Password123!' };

  afterEach(() => {
    delete process.env.ALLOW_REGISTRATION;
  });

  test('is closed by default and creates nothing', async () => {
    delete process.env.ALLOW_REGISTRATION;
    const res = await request(app).post('/api/users').send(newUser);
    assert.equal(res.status, 403);
    assert.equal(await User.countDocuments(), 0);
  });

  test('creates a normal user when the flag is on', async () => {
    process.env.ALLOW_REGISTRATION = 'true';
    const res = await request(app).post('/api/users').send(newUser);
    assert.equal(res.status, 201);
    const saved = await User.findOne({ email: newUser.email }).lean();
    assert.equal(saved.role, 'user');
    assert.notEqual(saved.password, newUser.password);
  });

  test('ignores a role sent in the request body', async () => {
    process.env.ALLOW_REGISTRATION = 'true';
    await request(app)
      .post('/api/users')
      .send({ ...newUser, role: 'admin' });
    const saved = await User.findOne({ email: newUser.email }).lean();
    assert.equal(saved.role, 'user');
  });

  test('returns 409 for a duplicate email without echoing it back', async () => {
    process.env.ALLOW_REGISTRATION = 'true';
    await request(app).post('/api/users').send(newUser);
    const res = await request(app).post('/api/users').send(newUser);
    assert.equal(res.status, 409);
    assert.ok(!JSON.stringify(res.body).includes(newUser.email));
  });
});
