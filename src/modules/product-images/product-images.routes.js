// Product image URL paths (admin). Mounted at /api/v1/admin in app.js.
import { Router } from "express";
import * as controller from "./product-images.controller.js";

const router = Router();

// TODO: once Members 3/8 merge the auth middleware, protect everything here with
// router.use(authenticate, requireRole("admin", "manager"));

router.post("/products/:id/images", controller.uploadImages);
router.patch("/images/:imageId", controller.updateImage);
router.delete("/images/:imageId", controller.deleteImage);

export default router;