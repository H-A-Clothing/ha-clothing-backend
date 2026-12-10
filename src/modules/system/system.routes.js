import { Router } from "express";
import * as authMiddleware from "../../middleware/auth.middleware.js";
import * as roleMiddleware from "../../middleware/role.middleware.js";
import { systemController } from "./system.controller.js";

const router = Router();

const authenticate =
  authMiddleware.requireAuth ||
  authMiddleware.authenticate ||
  authMiddleware.protect ||
  ((req, _res, next) => next());

const requireAdmin =
  roleMiddleware.requireAdmin ||
  ((req, res, next) => {
    if (!req.user || req.user.role !== "admin") {
      return res.status(403).json({ message: "Admin access required" });
    }
    return next();
  });

router.use(authenticate, requireAdmin);

router.get("/settings", systemController.getSettings);
router.put("/settings/:section", systemController.updateSettingsSection);

router.get("/audit-logs", systemController.getAuditLogs);
router.post("/audit-logs", systemController.createAuditLog);

export default router;