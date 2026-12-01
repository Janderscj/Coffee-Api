import { test } from 'node:test';
import assert from 'node:assert';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';

test.before(async () => {
  const uri = process.env.MONGO_URI;
  if (!uri.includes('test')) {
    throw new Error('Database URI must include "test"');
  }
  await mongoose.connect(uri);
});

test.after(async () => {
  await mongoose.disconnect();
});

test('GET /api/menu returns 200', async () => {
  const res = await request(app).get('/api/menu');
  assert.equal(res.status, 200);
});
