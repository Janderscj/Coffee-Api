import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase } from '../testing/db.js';
import User from '#models/user.model.js';
import { createOrPromoteAdmin } from '#services/user.service.js';

useTestDatabase();

describe('createOrPromoteAdmin', () => {
  const admin = { name: 'Owner', email: 'owner@example.com', password: 'long-enough-pass' };

  test('creates an admin with a hashed password', async () => {
    const out = await createOrPromoteAdmin(admin);
    assert.equal(out.result, 'created');
    const saved = await User.findOne({ email: admin.email }).lean();
    assert.equal(saved.role, 'admin');
    assert.notEqual(saved.password, admin.password);
  });

  test('promotes an existing user and keeps their password', async () => {
    await User.create({ name: 'Old', email: admin.email, password: 'existing-hash' });
    const out = await createOrPromoteAdmin(admin);
    assert.equal(out.result, 'promoted');
    const saved = await User.findOne({ email: admin.email }).lean();
    assert.equal(saved.role, 'admin');
    assert.equal(saved.password, 'existing-hash');
  });

  test('running twice changes nothing the second time', async () => {
    await createOrPromoteAdmin(admin);
    const out = await createOrPromoteAdmin(admin);
    assert.equal(out.result, 'unchanged');
    assert.equal(await User.countDocuments(), 1);
  });

  test('rejects a short password and creates nothing', async () => {
    await assert.rejects(createOrPromoteAdmin({ ...admin, password: 'short' }), /at least 12/);
    assert.equal(await User.countDocuments(), 0);
  });
});
