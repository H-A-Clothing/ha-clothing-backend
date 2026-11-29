import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validation.middleware.js';
import * as controller from './self-service.controller.js';
import {
  validateIdParam, validatePagination, validateCancel, validateReview,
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

// Reviews
router.get('/customers/me/reviews', authenticate, controller.listReviews);
router.get('/customers/me/reviews/pending', authenticate, controller.listReviewable);
router.post('/customers/me/reviews', authenticate, validate(validateReview), controller.createReview);

export default router;
