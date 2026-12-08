import { Router } from "express";
import * as authMiddleware from "../../middleware/auth.middleware.js";
import { requireRole } from "../../middleware/role.middleware.js";
import { contactController } from "./contact.controller.js";

const authenticate =
  authMiddleware.authenticate ??
  authMiddleware.requireAuth ??
  authMiddleware.protect ??
  authMiddleware.default;

const router = Router();

// Public storefront endpoint
router.post("/", contactController.createInquiry);

// Admin endpoints
if (typeof authenticate === "function") {
  router.get("/", authenticate, requireRole("admin"), contactController.listInquiries);
  router.patch("/:id", authenticate, requireRole("admin"), contactController.updateStatus);
  router.post("/:id/reply", authenticate, requireRole("admin"), contactController.replyInquiry);
}

export default router;
