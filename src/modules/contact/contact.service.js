import { AppError } from "../../utils/errors.js";
import { contactRepository } from "./contact.repository.js";
import { validateContactPayload, validateStatusUpdate } from "./contact.validation.js";

export function createContactService(repo = contactRepository) {
  return {
    async submitInquiry(payload) {
      const clean = validateContactPayload(payload);
      const inquiry = await repo.insertInquiry(clean);
      return { inquiry };
    },

    async getInquiries(filters = {}) {
      const limit = Math.min(Math.max(Number(filters.limit) || 50, 1), 100);
      const offset = Math.max(Number(filters.offset) || 0, 0);
      return repo.listInquiries({
        status: filters.status,
        limit,
        offset,
      });
    },

    async changeInquiryStatus(id, body) {
      const numericId = Number(id);
      if (!Number.isInteger(numericId) || numericId <= 0) {
        throw AppError.badRequest("Invalid inquiry ID.");
      }
      const status = validateStatusUpdate(body);
      const updated = await repo.updateInquiryStatus(numericId, status);
      if (!updated) {
        throw AppError.notFound("Contact inquiry not found.");
      }
      return { inquiry: updated };
    },
  };
}

export const contactService = createContactService();
