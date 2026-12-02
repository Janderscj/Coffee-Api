import { describe, before, after, beforeEach, test } from 'node:test';
import MenuItem from '../src/models/menu-Item.model.js';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';

// Confirm test database
before(async () => {
  const uri = process.env.MONGO_URI;
  if (!uri.includes('test')) {
    throw new Error('Database URI must include "test"');
  }
  await mongoose.connect(uri);
});

// Disconnect after test
after(async () => {
  await mongoose.disconnect();
});

// Clear db before each test
beforeEach(async () => {
  await MenuItem.deleteMany({});
});

describe('GET /api/menu', () => {
  test('returns an empty list when there are no items', async () => {
    const res = await request(app).get('/api/menu');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, []);
  });

  test('returns an available item', async () => {
    await MenuItem.create({
      name: 'Test Latte',
      price: 4.5,
      category: 'Hot',
      available: true,
    });

    const res = await request(app).get('/api/menu');
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 1);
    assert.equal(res.body[0].name, 'Test Latte');
  });

  test(' hides unavailable items', async () => {
    await MenuItem.create([
      { name: 'Test Latte', price: 4.5, category: 'Hot', available: true },
      { name: 'Sold Out Mocha', price: 5, category: 'Hot', available: false },
    ]);
    const res = await request(app).get('/api/menu');
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 1);
    assert.equal(res.body[0].name, 'Test Latte');
  });
});

describe('GET /api/menu/browse', () => {
  test('returns only available items in the requested category', async () => {
    await MenuItem.create([
      { name: 'Test Latte', price: 4.5, category: 'Hot', available: true },
      { name: 'Sold Out Mocha', price: 5, category: 'Hot', available: false },
      { name: 'Test Cold Brew', price: 4, category: 'Iced', available: true },
    ]);
    const res = await request(app).get('/api/menu/browse?category=Hot');
    assert.equal(res.status, 200);
    assert.equal(res.body.items.length, 1);
    assert.equal(res.body.items[0].name, 'Test Latte');
    assert.equal(res.body.hasMore, false);
  });

  test('returns at most limit items and sets hasMore', async () => {
    await MenuItem.create([
      { name: 'Test Latte', price: 4.5, category: 'Hot', available: true },
      { name: 'Sold Out Mocha', price: 5, category: 'Hot', available: true },
      { name: 'Test Hot Brew', price: 4, category: 'Hot', available: true },
    ]);
    const res = await request(app).get('/api/menu/browse?category=Hot&limit=2');
    assert.equal(res.status, 200);
    assert.equal(res.body.items.length, 2);
    assert.equal(res.body.hasMore, true);
  });
  test('page 2 returns the remaining items', async () => {
    await MenuItem.create([
      { name: 'Test Latte', price: 4.5, category: 'Hot', available: true },
      { name: 'Test Mocha', price: 5, category: 'Hot', available: true },
      { name: 'Test Hot Brew', price: 4, category: 'Hot', available: true },
    ]);
    const res = await request(app).get('/api/menu/browse?category=Hot&limit=2&page=2');
    assert.equal(res.status, 200);
    assert.equal(res.body.items.length, 1);
    assert.equal(res.body.hasMore, false);
  });
  test('ignores the unsupported q parameter', async () => {
    await MenuItem.create([
      { name: 'Test Latte', price: 4.5, category: 'Hot', available: true },
      { name: 'Test Mocha', price: 5, category: 'Hot', available: true },
      { name: 'Test Hot Brew', price: 4, category: 'Hot', available: true },
    ]);
    const res = await request(app).get('/api/menu/browse?q=latte');
    assert.equal(res.status, 200);
    assert.equal(res.body.items.length, 3);
  });
});
