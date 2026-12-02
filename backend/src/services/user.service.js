import { signToken } from './token.service.js';
import { comparePassword, hashPassword } from './auth.service.js';
import User from '#models/user.model.js';
import logger from '#config/logger.js';

// Authenticates a user by email and password. Returns user data with JWT token.
export const authenticateUser = async ({ email, password }) => {
  if (!email || !password) {
    const error = new Error('Email and password are required');
    error.statusCode = 400;
    throw error;
  }

  const user = await User.findOne({ email });
  if (!user) {
    const error = new Error('Invalid email or password');
    error.statusCode = 401;
    throw error;
  }

  const isPasswordValid = await comparePassword(password, user.password);
  if (!isPasswordValid) {
    const error = new Error('Invalid email or password');
    error.statusCode = 401;
    throw error;
  }

  const token = signToken({ id: user._id });

  logger.info(`User ${email} authenticated successfully`);
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    token,
  };
};

// Registers a new user with hashed password. Returns user data with JWT token.
export const registerUser = async ({ name, email, password }) => {
  if (!name || !email || !password) {
    const error = new Error('Name, email, and password are required');
    error.statusCode = 400;
    throw error;
  }

  const existingUser = await User.findOne({ email });
  if (existingUser) {
    const error = new Error('User with this email already exists');
    error.statusCode = 409;
    throw error;
  }

  const hashedPassword = await hashPassword(password);
  const newUser = await User.create({ name, email, password: hashedPassword });

  const token = signToken({ id: newUser._id });

  logger.info(`User ${newUser._id} registered successfully`);
  return {
    _id: newUser._id,
    name: newUser.name,
    email: newUser.email,
    role: newUser.role,
    token,
  };
};

// Retrieves a user by ID without the password field
export const getUserById = async id => {
  const user = await User.findById(id).select('-password');
  if (!user) {
    const error = new Error('User not found');
    error.statusCode = 404;
    throw error;
  }
  logger.info(`Retrieved user: ${user._id}`);
  return user;
};
