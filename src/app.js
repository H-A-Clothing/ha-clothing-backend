// Express application setup and route mounting.
import cors from "cors";
import express from "express";
import { env } from "./config/env.js";
import { checkConnection } from "./config/database.js";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware.js";
import catalogueRoutes from "./modules/catalogue/catalogue.routes.js";
import productsRoutes from "./modules/products/products.routes.js";
import promotionsRoutes, { couponRoutes } from "./modules/promotions/promotions.routes.js";
import financeRoutes from "./modules/finance/finance.routes.js";
import customersRoutes from "./modules/customers/customers.routes.js";
import selfServiceRoutes from "./modules/self-service/self-service.routes.js";
import { UPLOAD_ROOT } from "./config/storage.js";
import productImagesRoutes from "./modules/product-images/product-images.routes.js";

export const app = express();

app.use(cors({ origin: env.corsOrigin }));
app.use(express.json());
app.use("/uploads", express.static(UPLOAD_ROOT)); // product photos (see config/storage.js)

const api = express.Router();

api.get("/health", async (req, res) => {
  try {
    const db = await checkConnection();
    res.json({ status: "ok", database: "up", databaseName: db.database, time: db.time });
  } catch (error) {
    res.status(503).json({ status: "degraded", database: "down", message: error.message });
  }
});

// Each member mounts their module router here once it exports one.
api.use("/catalogue", catalogueRoutes); // M1
api.use("/admin", productsRoutes); // M4
api.use("/admin", promotionsRoutes); // M4
api.use("/coupons", couponRoutes); // M4
api.use("/admin", productImagesRoutes); // M4
api.use("/expenses", financeRoutes); // M7
api.use("/finance", financeRoutes); // M7
api.use(customersRoutes); // M3: /auth/* and /customers/me/*
api.use(selfServiceRoutes); // M3: orders, cancellations, reviews

app.use("/api/v1", api);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;