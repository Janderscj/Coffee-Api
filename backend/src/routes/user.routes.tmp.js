import express from 'express';
import {
  registerUserController,
  loginUserController,
  getMeController,
} from '../controllers/user.controller.tmp.js';
import { protect } from '../middleware/auth.middleware.js';

const router = express.Router();

// Registration is off unless ALLOW_REGISTRATION is exactly 'true' (unset or a typo keeps it closed).
const registrationGate = (req, res, next) => {
  if (process.env.ALLOW_REGISTRATION !== 'true') {
    res.status(403);
    throw new Error('Registration is not allowed');
  }
  next();
};

// User API endpoints
router.post('/', registrationGate, registerUserController);
router.post('/login', loginUserController);
router.get('/me', protect, getMeController);

export default router;
