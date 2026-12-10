// Promotion URL paths. Admin routes are mounted at /api/v1/admin, coupon check at /api/v1/coupons.
import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireRole } from "../../middleware/role.middleware.js";
import * as controller from "./promotions.controller.js";

const router = Router();

router.use(authenticate, requireRole("admin"));

router.get("/promotions", controller.listPromotions);
router.post("/promotions", controller.createPromotion);
router.get("/promotions/:id", controller.getPromotion);
router.patch("/promotions/:id", controller.updatePromotion);
router.get("/promotions/:id/performance", controller.getPromotionPerformance);
router.post("/promotions/:id/codes", controller.createCode);

router.get("/discount-codes", controller.listCodes);
router.patch("/discount-codes/:codeId", controller.updateCode);

export default router;

// Public: the cart and checkout pages call this. It reveals no codes, only the result for one code.
export const couponRoutes = Router();
couponRoutes.post("/validate", controller.validateCoupon);