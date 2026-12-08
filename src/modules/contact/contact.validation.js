import { AppError } from "../../utils/errors.js";

const ALLOWED_TOPICS = [
  "Order & Delivery",
  "Size & Fit Advice",
  "Returns & Exchanges",
  "Payments & Billing",
  "General Inquiry",
];

const ALLOWED_STATUSES = ["new", "in_progress", "resolved"];

export function validateContactPayload(body = {}) {
  const fullName = String(body.fullName ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const topic = String(body.topic ?? "General Inquiry").trim();
  const orderNumber = body.orderNumber ? String(body.orderNumber).trim() : null;
  const message = String(body.message ?? "").trim();

  if (fullName.length < 2 || fullName.length > 120) {
    throw AppError.badRequest("Please enter your full name (2–120 characters).");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw AppError.badRequest("Please enter a valid email address.");
  }
  if (!ALLOWED_TOPICS.includes(topic)) {
    throw AppError.badRequest("Selected inquiry topic is invalid.");
  }
  if (orderNumber && orderNumber.length > 60) {
    throw AppError.badRequest("Order number must be 60 characters or fewer.");
  }
  if (message.length < 10 || message.length > 3000) {
    throw AppError.badRequest("Please include a message between 10 and 3000 characters.");
  }

  return {
    fullName,
    email,
    topic,
    orderNumber,
    message,
  };
}

export function validateStatusUpdate(body = {}) {
  const status = String(body.status ?? "").trim();
  if (!ALLOWED_STATUSES.includes(status)) {
    throw AppError.badRequest(`Status must be one of: ${ALLOWED_STATUSES.join(", ")}.`);
  }
  return status;
}

export function validateReplyPayload(body = {}) {
  const replyMessage = String(body.replyMessage ?? "").trim();
  if (replyMessage.length < 5 || replyMessage.length > 3000) {
    throw AppError.badRequest("Reply message must be between 5 and 3000 characters.");
  }
  return replyMessage;
}
