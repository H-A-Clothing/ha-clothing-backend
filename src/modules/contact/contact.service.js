import { AppError } from "../../utils/errors.js";
import { sendMail } from "../../utils/mailer.js";
import { contactRepository } from "./contact.repository.js";
import {
  validateContactPayload,
  validateReplyPayload,
  validateStatusUpdate,
} from "./contact.validation.js";

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

export function createContactService(repo = contactRepository, mailer = { sendMail }) {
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

    async replyToInquiry(id, body) {
      const numericId = Number(id);
      if (!Number.isInteger(numericId) || numericId <= 0) {
        throw AppError.badRequest("Invalid inquiry ID.");
      }
      const replyMessage = validateReplyPayload(body);

      const existing = await repo.findById(numericId);
      if (!existing) {
        throw AppError.notFound("Contact inquiry not found.");
      }

      const subject = `Re: [${existing.referenceCode}] ${existing.topic} — H&A Clothing`;
      const text = [
        `Hi ${existing.fullName},`,
        "",
        "Thank you for reaching out to H&A Clothing Client Care.",
        "",
        replyMessage,
        "",
        "---",
        `Reference ID: ${existing.referenceCode}`,
        `Your original message: "${existing.message}"`,
        "",
        "Warm regards,",
        "H&A Clothing Client Care Team",
        "No. 42, Colombo Road, Kurunegala",
      ].join("\n");

      const html = `
      <div style="background:#f6f4fb;padding:28px 16px;font-family:Arial,Helvetica,sans-serif;color:#17171c;">
        <div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e3ddf3;padding:32px;">
          <p style="margin:0 0 2px;font-family:Georgia,'Times New Roman',serif;font-size:24px;letter-spacing:1px;">H&amp;A</p>
          <p style="margin:0 0 20px;font-size:10px;letter-spacing:4px;color:#6c6a78;">CLOTHING · CLIENT CARE</p>
          <p style="margin:0 0 14px;font-size:14px;">Hi ${escapeHtml(existing.fullName)},</p>
          <div style="margin:0 0 20px;font-size:14px;line-height:1.7;white-space:pre-line;">${escapeHtml(replyMessage)}</div>
          <div style="background:#faf9fc;border-left:3px solid #6d4aff;padding:12px 14px;margin-bottom:20px;font-size:12.5px;color:#5c5866;">
            <strong>Reference ID:</strong> ${escapeHtml(existing.referenceCode)}<br/>
            <strong>Your message:</strong> ${escapeHtml(existing.message)}
          </div>
          <p style="margin:0;font-size:12.5px;color:#6c6a78;">
            Warm regards,<br/>
            <strong style="color:#17171c;">H&amp;A Clothing Client Care Team</strong><br/>
            No. 42, Colombo Road, Kurunegala
          </p>
        </div>
      </div>`;

      await mailer.sendMail({
        to: existing.email,
        subject,
        text,
        html,
      });

      const updated = await repo.saveInquiryReply(numericId, replyMessage);
      return { inquiry: updated };
    },
  };
}

export const contactService = createContactService();
