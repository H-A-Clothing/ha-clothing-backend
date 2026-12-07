// Promotion URL paths. Admin routes are mounted at /api/v1/admin, coupon check at /api/v1/coupons.
import { Router } from "express";
import * as controller from "./promotions.controller.js";

const router = Router();

// TODO: once Members 3/8 merge the auth middleware, protect everything on this router with
// router.use(authenticate, requireRole("admin", "manager"));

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