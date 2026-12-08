export const VALID_SECTIONS = ["store", "delivery", "payment", "policies"];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateSectionName(section) {
  if (!VALID_SECTIONS.includes(section)) {
    const err = new Error(
      `Invalid settings section "${section}". Must be one of: ${VALID_SECTIONS.join(", ")}.`
    );
    err.status = 400;
    throw err;
  }
}

export function validateSectionPayload(section, payload) {
  validateSectionName(section);

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    const err = new Error("Settings payload must be a valid JSON object.");
    err.status = 400;
    throw err;
  }

  if (section === "store") {
    if (!String(payload.storeName || "").trim()) {
      throw badRequest("Store name is required.");
    }
    if (!EMAIL_REGEX.test(String(payload.supportEmail || "").trim())) {
      throw badRequest("A valid support email address is required.");
    }
    if (!String(payload.address || "").trim()) {
      throw badRequest("Store address is required.");
    }
    return {
      storeName: String(payload.storeName).trim(),
      tagline: String(payload.tagline || "").trim(),
      supportEmail: String(payload.supportEmail).trim(),
      phone: String(payload.phone || "").trim(),
      whatsapp: String(payload.whatsapp || "").trim(),
      address: String(payload.address).trim(),
      city: String(payload.city || "Kurunegala").trim(),
      currency: String(payload.currency || "LKR").trim().toUpperCase(),
      businessHours: String(payload.businessHours || "").trim(),
    };
  }

  if (section === "delivery") {
    const standardFee = Number(payload.standardFee);
    const expressFee = Number(payload.expressFee);
    const freeShippingThreshold = Number(payload.freeShippingThreshold);

    if (Number.isNaN(standardFee) || standardFee < 0) {
      throw badRequest("Standard delivery fee must be 0 or greater.");
    }
    if (Number.isNaN(expressFee) || expressFee < 0) {
      throw badRequest("Express delivery fee must be 0 or greater.");
    }
    if (Number.isNaN(freeShippingThreshold) || freeShippingThreshold < 0) {
      throw badRequest("Free shipping threshold must be 0 or greater.");
    }

    return {
      standardFee,
      expressFee,
      freeShippingThreshold,
      estimatedStandardDays: String(payload.estimatedStandardDays || "2-4 Business Days").trim(),
      estimatedExpressDays: String(payload.estimatedExpressDays || "1-2 Business Days").trim(),
      islandwideDelivery: Boolean(payload.islandwideDelivery),
      deliveryNotes: String(payload.deliveryNotes || "").trim(),
    };
  }

  if (section === "payment") {
    const codMaxOrderAmount = Number(payload.codMaxOrderAmount ?? 0);
    const taxRatePercent = Number(payload.taxRatePercent ?? 0);

    if (Number.isNaN(codMaxOrderAmount) || codMaxOrderAmount < 0) {
      throw badRequest("COD maximum order amount must be 0 or greater.");
    }
    if (Number.isNaN(taxRatePercent) || taxRatePercent < 0 || taxRatePercent > 100) {
      throw badRequest("Tax rate percentage must be between 0 and 100.");
    }

    return {
      payhereEnabled: Boolean(payload.payhereEnabled),
      stripeEnabled: Boolean(payload.stripeEnabled),
      codEnabled: Boolean(payload.codEnabled),
      codMaxOrderAmount,
      bankTransferEnabled: Boolean(payload.bankTransferEnabled),
      bankDetails: String(payload.bankDetails || "").trim(),
      taxRatePercent,
    };
  }

  // section === "policies"
  const returnWindowDays = Number(payload.returnWindowDays ?? 14);
  if (!Number.isInteger(returnWindowDays) || returnWindowDays < 0 || returnWindowDays > 365) {
    throw badRequest("Return window days must be an integer between 0 and 365.");
  }

  return {
    returnWindowDays,
    returnPolicy: String(payload.returnPolicy || "").trim(),
    shippingPolicy: String(payload.shippingPolicy || "").trim(),
    privacyPolicy: String(payload.privacyPolicy || "").trim(),
    termsOfService: String(payload.termsOfService || "").trim(),
  };
}

export function validateAuditQuery(query = {}) {
  const limit = Math.min(Math.max(Number(query.limit) || 25, 1), 100);
  const offset = Math.max(Number(query.offset) || 0, 0);
  const module = query.module ? String(query.module).trim().toLowerCase() : "";
  const search = query.search ? String(query.search).trim() : "";

  return { limit, offset, module, search };
}

function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}