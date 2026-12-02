import User from '../src/models/user.model.js';
import { signToken } from '../src/services/token.service.js';

export const createUserWithToken = async (role = 'user') => {
  const user = await User.create({
    name: `Test ${role}`,
    email: `${role}-${Date.now()}@example.com`,
    password: 'not-a-real-password',
    role,
  });
  const token = signToken({ id: user._id.toString() });
  return { user, token };
};
