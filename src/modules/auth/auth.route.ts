import { Router } from 'express';
import { auth, validateRequest, authLimiter } from '../../middlewares/index.js';
import { loginSchema, registerSchema } from './auth.validation.js';
import { AuthController } from './auth.controller.js';

const router = Router();

// Public auth endpoints protected by rate limiting
router.post('/register', authLimiter, validateRequest(registerSchema), AuthController.register);
router.post('/login', authLimiter, validateRequest(loginSchema), AuthController.login);
router.post('/refresh-token', AuthController.refreshToken);

// Logout endpoints
router.post('/logout', AuthController.logout); // Logout current device (safe even with expired token)
router.post('/logout-all', auth('OWNER', 'STAFF'), AuthController.logoutAll); // Revoke all devices

// Device & Session Management
router.get('/sessions', auth('OWNER', 'STAFF'), AuthController.getSessions);
router.delete('/sessions/:sessionId', auth('OWNER', 'STAFF'), AuthController.revokeSession);

// User profile
router.get('/me', auth('OWNER', 'STAFF'), AuthController.getMe);

export const AuthRoutes = router;
