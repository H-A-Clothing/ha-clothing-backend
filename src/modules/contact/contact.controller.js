import { contactService } from "./contact.service.js";

export function createContactController(service = contactService) {
  return {
    async createInquiry(req, res, next) {
      try {
        const result = await service.submitInquiry(req.body);
        res.status(201).json(result);
      } catch (error) {
        next(error);
      }
    },

    async listInquiries(req, res, next) {
      try {
        const result = await service.getInquiries(req.query);
        res.json(result);
      } catch (error) {
        next(error);
      }
    },

    async updateStatus(req, res, next) {
      try {
        const result = await service.changeInquiryStatus(req.params.id, req.body);
        res.json(result);
      } catch (error) {
        next(error);
      }
    },

    async replyInquiry(req, res, next) {
      try {
        const result = await service.replyToInquiry(req.params.id, req.body);
        res.json(result);
      } catch (error) {
        next(error);
      }
    },
  };
}

export const contactController = createContactController();
