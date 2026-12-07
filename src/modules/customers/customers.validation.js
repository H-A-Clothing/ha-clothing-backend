const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[0-9+\-\s()]{7,20}$/;

function str(body, field, errors, { required = true, min = 1, max = 100 } = {}) {
  const raw = body[field];
  if (raw === undefined || raw === null || raw === '') {
    if (required) errors.push({ field, message: `${field} is required` });
    return undefined;
  }
  if (typeof raw !== 'string') {
    errors.push({ field, message: `${field} must be a string` });
    return undefined;
  }
  const value = raw.trim();
  if (value.length < min || value.length > max) {
    errors.push({ field, message: `${field} must be ${min}-${max} characters` });
    return undefined;
  }
  return value;
}

function emailField(body, errors) {
  const value = str(body, 'email', errors, { max: 255 });
  if (value === undefined) return undefined;
  if (!EMAIL_RE.test(value)) {
    errors.push({ field: 'email', message: 'email is not valid' });
    return undefined;
  }
  return value.toLowerCase();
}

function phoneField(body, errors, required = false) {
  const value = str(body, 'phone', errors, { required, min: 7, max: 20 });
  if (value !== undefined && !PHONE_RE.test(value)) {
    errors.push({ field: 'phone', message: 'phone is not valid' });
    return undefined;
  }
  return value;
}

function passwordField(body, field, errors) {
  const raw = body[field];
  if (typeof raw !== 'string' || raw === '') {
    errors.push({ field, message: `${field} is required` });
    return undefined;
  }
  if (raw.length < 8 || raw.length > 72) {
    errors.push({ field, message: `${field} must be 8-72 characters` });
    return undefined;
  }
  if (!/[A-Za-z]/.test(raw) || !/[0-9]/.test(raw)) {
    errors.push({ field, message: `${field} must contain a letter and a number` });
    return undefined;
  }
  return raw;
}

function stripUndefined(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

export function validateRegister(body) {
  const errors = [];
  const value = stripUndefined({
    first_name: str(body, 'first_name', errors),
    last_name: str(body, 'last_name', errors),
    email: emailField(body, errors),
    phone: phoneField(body, errors),
    password: passwordField(body, 'password', errors),
  });
  return { value, errors };
}

export function validateLogin(body) {
  const errors = [];
  const email = str(body, 'email', errors, { max: 255 });
  if (typeof body.password !== 'string' || body.password === '') {
    errors.push({ field: 'password', message: 'password is required' });
  }
  return { value: { email: email?.toLowerCase(), password: body.password }, errors };
}

export function validateForgotPassword(body) {
  const errors = [];
  const email = emailField(body, errors);
  return { value: { email }, errors };
}

export function validateResetPassword(body) {
  const errors = [];
  const token = str(body, 'token', errors, { min: 10, max: 200 });
  const password = passwordField(body, 'password', errors);
  return { value: { token, password }, errors };
}

export function validateUpdateProfile(body) {
  const errors = [];
  const value = stripUndefined({
    first_name: str(body, 'first_name', errors, { required: false }),
    last_name: str(body, 'last_name', errors, { required: false }),
    phone: phoneField(body, errors),
  });
  if (errors.length === 0 && Object.keys(value).length === 0) {
    errors.push({ field: 'body', message: 'At least one field is required' });
  }
  return { value, errors };
}

function buildAddressValidator(partial) {
  return (body) => {
    const errors = [];
    const required = !partial;
    const value = stripUndefined({
      recipient_name: str(body, 'recipient_name', errors, { required }),
      phone: str(body, 'phone', errors, { required, min: 7, max: 20 }),
      line1: str(body, 'line1', errors, { required, max: 200 }),
      line2: str(body, 'line2', errors, { required: false, max: 200 }),
      city: str(body, 'city', errors, { required }),
      district: str(body, 'district', errors, { required: false }),
      postal_code: str(body, 'postal_code', errors, { required: false, max: 20 }),
      label: str(body, 'label', errors, { required: false, max: 50 }),
      country: str(body, 'country', errors, { required: false, max: 100 }),
    });
    if (body.is_default !== undefined) {
      if (typeof body.is_default === 'boolean') {
        value.is_default = body.is_default;
      } else {
        errors.push({ field: 'is_default', message: 'is_default must be true or false' });
      }
    }
    if (partial && errors.length === 0 && Object.keys(value).length === 0) {
      errors.push({ field: 'body', message: 'At least one field is required' });
    }
    return { value, errors };
  };
}

export const validateCreateAddress = buildAddressValidator(false);
export const validateUpdateAddress = buildAddressValidator(true);

export function validateIdParam(params) {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return { value: params, errors: [{ field: 'id', message: 'id must be a positive integer' }] };
  }
  return { value: { id }, errors: [] };
}