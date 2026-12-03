import { before, after, beforeEach } from 'node:test';
import mongoose from 'mongoose';
import MenuItem from '#models/menu-item.model.js';
import User from '#models/user.model.js';

export const useTestDatabase = () => {
  before(async () => {
    const uri = process.env.MONGO_URI;
    if (!uri || !uri.includes('test')) {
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
};
