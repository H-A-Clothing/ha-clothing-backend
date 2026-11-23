import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validation.middleware.js';
import * as controller from './self-service.controller.js';
import {
  validateIdParam, validatePagination, validateCancel, validateReturn, validateReview,
} from './self-service.validation.js';

const router = Router();

// My Orders / Order Details
router.get(
  '/customers/me/orders',
  authenticate,
  validate(validatePagination, 'query'),
  controller.listOrders,
);
router.get(
  '/customers/me/orders/:id',
  authenticate,
  validate(validateIdParam, 'params'),
  controller.getOrder,
);

// Cancellations
router.post(
  '/customers/me/orders/:id/cancel',
  authenticate,
  validate(validateIdParam, 'params'),
  validate(validateCancel),
  controller.requestCancellation,
);
router.get('/customers/me/cancellations', authenticate, controller.listCancellations);

// Returns and exchanges
router.post(
  '/customers/me/orders/:id/returns',
  authenticate,
  validate(validateIdParam, 'params'),
  validate(validateReturn),
  controller.requestReturn,
);
router.get('/customers/me/returns', authenticate, controller.listReturns);

// Refund status
router.get('/customers/me/refunds', authenticate, controller.listRefunds);

// Reviews
router.get('/customers/me/reviews', authenticate, controller.listReviews);
router.post('/customers/me/reviews', authenticate, validate(validateReview), controller.createReview);

export default router;
