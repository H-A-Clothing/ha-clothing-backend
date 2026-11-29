import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validation.middleware.js';
import * as controller from './customers.controller.js';
import {
  validateRegister, validateLogin, validateForgotPassword, validateResetPassword,
  validateUpdateProfile, validateCreateAddress, validateUpdateAddress, validateIdParam,
} from './customers.validation.js';

const router = Router();

// Public auth routes
router.post('/auth/register', validate(validateRegister), controller.register);
router.post('/auth/login', validate(validateLogin), controller.login);
router.post('/auth/forgot-password', validate(validateForgotPassword), controller.forgotPassword);
router.post('/auth/reset-password', validate(validateResetPassword), controller.resetPassword);

// Signed-in customer: profile
router.get('/customers/me', authenticate, controller.getMe);
router.patch('/customers/me', authenticate, validate(validateUpdateProfile), controller.updateMe);

// Signed-in customer: addresses
router.get('/customers/me/addresses', authenticate, controller.listAddresses);
router.post(
  '/customers/me/addresses',
  authenticate,
  validate(validateCreateAddress),
  controller.createAddress,
);
router.patch(
  '/customers/me/addresses/:id',
  authenticate,
  validate(validateIdParam, 'params'),
  validate(validateUpdateAddress),
  controller.updateAddress,
);
router.delete(
  '/customers/me/addresses/:id',
  authenticate,
  validate(validateIdParam, 'params'),
  controller.deleteAddress,
);

export default router;
