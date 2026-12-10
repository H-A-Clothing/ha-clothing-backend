import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireAdmin } from "../../middleware/role.middleware.js";
import { systemController } from "./system.controller.js";

const router = Router();

router.use(authenticate, requireAdmin);

router.get("/settings", systemController.getSettings);
router.put("/settings/:section", systemController.updateSettingsSection);

router.get("/audit-logs", systemController.getAuditLogs);
router.post("/audit-logs", systemController.createAuditLog);

export default router;