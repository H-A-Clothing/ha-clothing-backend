import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { withTransaction } from '../../config/database.js';
import {
  BadRequestError, ConflictError, ForbiddenError, NotFoundError, UnauthorizedError,
} from '../../utils/errors.js';
import * as repo from './customers.repository.js';
import { sendPasswordResetEmail } from '../../utils/mailer.js';

const BCRYPT_ROUNDS = 10;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

function toPublicUser(user) {
  return {
    id: user.id,
    first_name: user.first_name,
    last_name: user.last_name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    created_at: user.created_at,
  };
}

function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

// ---------- auth ----------

export async function register(data) {
  const existing = await repo.findUserByEmail(data.email);
  if (existing) {
    throw new ConflictError('An account with this email already exists');
  }

  const roleId = await repo.findRoleIdByName('customer');
  if (!roleId) {
    throw new Error('customer role is missing. Run: npm run seed');
  }

  const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
  const id = await repo.createUser({
    first_name: data.first_name,
    last_name: data.last_name,
    email: data.email,
    phone: data.phone,
    password_hash: passwordHash,
    role_id: roleId,
  });

  const user = await repo.findUserById(id);
  return { user: toPublicUser(user), token: signToken(user) };
}

export async function login({ email, password }) {
  const user = await repo.findUserByEmail(email);
  const ok = user ? await bcrypt.compare(password, user.password_hash) : false;
  if (!user || !ok) {
    throw new UnauthorizedError('Invalid email or password');
  }
  if (!user.is_active) {
    throw new ForbiddenError('This account is deactivated');
  }
  return { user: toPublicUser(user), token: signToken(user) };
}

export async function forgotPassword(email) {
  const user = await repo.findUserByEmail(email);

  if (user && user.is_active) {
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

    await withTransaction(async (client) => {
      await repo.invalidateResetTokens(user.id, client);
      await repo.createResetToken(user.id, sha256(token), expiresAt, client);
    });

    // Not awaited: the response time must not reveal whether the email exists.
    sendPasswordResetEmail({
      to: user.email,
      firstName: user.first_name,
      token,
    }).catch((err) => {
      console.error('Failed to send password reset email:', err.message);
    });
  }

  // Same response whether or not the email exists.
  return { message: 'If an account exists for this email, a reset link has been sent.' };
}

export async function resetPassword({ token, password }) {
  const record = await repo.findValidResetToken(sha256(token));
  if (!record) {
    throw new BadRequestError('Invalid or expired reset token');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  await withTransaction(async (client) => {
    await repo.updatePasswordHash(record.user_id, passwordHash, client);
    await repo.markResetTokenUsed(record.id, client);
  });

  return { message: 'Password has been reset. You can now log in.' };
}

// ---------- profile ----------

export async function getProfile(userId) {
  const user = await repo.findUserById(userId);
  if (!user) throw new NotFoundError('User not found');
  return toPublicUser(user);
}

export async function updateProfile(userId, data) {
  await repo.updateUser(userId, data);
  return getProfile(userId);
}

// ---------- addresses ----------
// Every query is scoped to userId, so customers only ever touch their own addresses.

export function listAddresses(userId) {
  return repo.listAddresses(userId);
}

export function createAddress(userId, data) {
  return withTransaction(async (client) => {
    const count = await repo.countAddresses(userId, client);
    const makeDefault = data.is_default === true || count === 0;
    if (makeDefault) await repo.clearDefaultAddress(userId, client);
    return repo.createAddress(userId, { ...data, is_default: makeDefault }, client);
  });
}

export function updateAddress(userId, id, data) {
  return withTransaction(async (client) => {
    const existing = await repo.findAddress(id, userId, client);
    if (!existing) throw new NotFoundError('Address not found');

    const changes = { ...data };
    if (changes.is_default === true) {
      await repo.clearDefaultAddress(userId, client);
    }
    // To change the default, set another address as default instead.
    if (changes.is_default === false && existing.is_default) {
      delete changes.is_default;
    }
    return repo.updateAddress(id, userId, changes, client);
  });
}

export function deleteAddress(userId, id) {
  return withTransaction(async (client) => {
    const existing = await repo.findAddress(id, userId, client);
    if (!existing) throw new NotFoundError('Address not found');

    await repo.deleteAddress(id, userId, client);
    if (existing.is_default) {
      await repo.promoteLatestAddress(userId, client);
    }
  });
}