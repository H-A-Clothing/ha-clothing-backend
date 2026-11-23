import express from 'express';
import cors from 'cors';
import customersRoutes from './modules/customers/customers.routes.js';
import selfServiceRoutes from './modules/self-service/self-service.routes.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';

const app = express();

app.use(cors());
app.use(express.json());

app.get('/api/v1/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Each member mounts their own module routes here.
app.use('/api/v1', customersRoutes); // Member 3
app.use('/api/v1', selfServiceRoutes); // Member 3

app.use(notFoundHandler);
app.use(errorHandler);

export default app;