import { NotFoundError } from "../../utils/errors.js";
import * as repo from "./order-ops.repository.js";

export async function listOrders({ page, limit, status }) {
  const offset = (page - 1) * limit;
  const [total, rows] = await Promise.all([
    repo.countOrders(status),
    repo.listOrders({ status, limit, offset }),
  ]);

  return {
    orders: rows.map((order) => ({
      id: String(order.id),
      number: order.order_number,
      customerEmail: order.customer_email,
      placedAt: order.placed_at,
      status: order.status,
      total: order.total,
      currency: order.currency,
    })),
    pagination: { page, limit, total },
  };
}

export async function getOrder(id) {
  const order = await repo.findOrderById(id);
  if (!order) throw new NotFoundError("Order not found");

  const items = await repo.listOrderItems(id);
  const address = [
    order.shipping_line1,
    order.shipping_line2,
    order.shipping_city,
    order.shipping_district,
    order.shipping_postal_code,
    order.shipping_country,
  ]
    .filter(Boolean)
    .join(", ");

  return {
    order: {
      id: String(order.id),
      number: order.order_number,
      customerEmail: order.customer_email,
      placedAt: order.placed_at,
      status: order.status,
      items: items.map((item) => ({
        id: String(item.id),
        product: item.product_name,
        sku: item.sku,
        size: item.size,
        colour: item.color,
        quantity: item.quantity,
        unitPrice: item.unit_price,
        total: item.line_total,
      })),
      subtotal: order.subtotal,
      discount: order.discount_amount,
      deliveryFee: order.shipping_fee,
      taxAmount: order.tax_amount,
      total: order.total,
      currency: order.currency,
      delivery: {
        Recipient: order.shipping_name,
        Method: order.delivery_method,
        Phone: order.shipping_phone,
        Address: address,
        Email: order.customer_email,
      },
    },
  };
}
