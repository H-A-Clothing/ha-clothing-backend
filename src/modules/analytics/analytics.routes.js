// Admin analytics routes (Member 8).
import express from "express";
import * as analyticsController from "./analytics.controller.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireAdmin } from "../../middleware/role.middleware.js";

const router = express.Router();

router.use(authenticate);

router.get("/dashboard", requireAdmin, analyticsController.getDashboard);
router.get("/export.csv", requireAdmin, analyticsController.exportSalesCsv);

export default router;
