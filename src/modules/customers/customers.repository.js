import { query } from '../../config/database.js';

// Pass a transaction client to run inside a transaction; otherwise the pool is used.
const db = (client) => client ?? { query };

const USER_SELECT = `
  SELECT u.id, u.first_name, u.last_name, u.email, u.phone,
         u.password_hash, u.is_active, u.created_at, r.name AS role
  FROM users u
  JOIN roles r ON r.id = u.role_id`;

const ADDRESS_COLS =
  'id, user_id, label, recipient_name, phone, line1, line2, city, district, postal_code, country, is_default, created_at, updated_at';

function buildSet(fields, allowed) {
  const keys = Object.keys(fields).filter((k) => allowed.includes(k));
  return {
    sets: keys.map((k, i) => `${k} = $${i + 1}`),
    values: keys.map((k) => fields[k]),
  };
}

// ---------- users ----------

export async function findUserByEmail(email, client) {
  const { rows } = await db(client).query(`${USER_SELECT} WHERE u.email = $1`, [email]);
  return rows[0] ?? null;
}

export async function findUserById(id, client) {
  const { rows } = await db(client).query(`${USER_SELECT} WHERE u.id = $1`, [id]);
  return rows[0] ?? null;
}

export async function findRoleIdByName(name, client) {
  const { rows } = await db(client).query('SELECT id FROM roles WHERE name = $1', [name]);
  return rows[0]?.id ?? null;
}

export async function createUser(data, client) {
  const { rows } = await db(client).query(
    `INSERT INTO users (first_name, last_name, email, phone, password_hash, role_id)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [data.first_name, data.last_name, data.email, data.phone ?? null, data.password_hash, data.role_id],
  );
  return rows[0].id;
}

export async function updateUser(id, fields, client) {
  const { sets, values } = buildSet(fields, ['first_name', 'last_name', 'phone']);
  if (sets.length === 0) return;
  await db(client).query(
    `UPDATE users SET ${sets.join(', ')}, updated_at = now() WHERE id = $${values.length + 1}`,
    [...values, id],
  );
}

export async function updatePasswordHash(userId, passwordHash, client) {
  await db(client).query(
    'UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2',
    [passwordHash, userId],
  );
}

// ---------- password reset tokens ----------

export async function invalidateResetTokens(userId, client) {
  await db(client).query(
    'UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL',
    [userId],
  );
}

export async function createResetToken(userId, tokenHash, expiresAt, client) {
  await db(client).query(
    'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [userId, tokenHash, expiresAt],
  );
}

export async function findValidResetToken(tokenHash, client) {
  const { rows } = await db(client).query(
    `SELECT id, user_id FROM password_reset_tokens
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`,
    [tokenHash],
  );
  return rows[0] ?? null;
}

export async function markResetTokenUsed(id, client) {
  await db(client).query('UPDATE password_reset_tokens SET used_at = now() WHERE id = $1', [id]);
}

// ---------- addresses ----------

export async function listAddresses(userId, client) {
  const { rows } = await db(client).query(
    `SELECT ${ADDRESS_COLS} FROM addresses
     WHERE user_id = $1
     ORDER BY is_default DESC, created_at DESC`,
    [userId],
  );
  return rows;
}

export async function findAddress(id, userId, client) {
  const { rows } = await db(client).query(
    `SELECT ${ADDRESS_COLS} FROM addresses WHERE id = $1 AND user_id = $2`,
    [id, userId],
  );
  return rows[0] ?? null;
}

export async function countAddresses(userId, client) {
  const { rows } = await db(client).query(
    'SELECT COUNT(*)::int AS count FROM addresses WHERE user_id = $1',
    [userId],
  );
  return rows[0].count;
}

export async function clearDefaultAddress(userId, client) {
  await db(client).query(
    'UPDATE addresses SET is_default = false WHERE user_id = $1 AND is_default = true',
    [userId],
  );
}

export async function createAddress(userId, data, client) {
  const { rows } = await db(client).query(
    `INSERT INTO addresses
       (user_id, label, recipient_name, phone, line1, line2, city, district, postal_code, country, is_default)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING ${ADDRESS_COLS}`,
    [
      userId, data.label ?? null, data.recipient_name, data.phone, data.line1, data.line2 ?? null,
      data.city, data.district ?? null, data.postal_code ?? null,
      data.country ?? 'Sri Lanka', data.is_default ?? false,
    ],
  );
  return rows[0];
}

export async function updateAddress(id, userId, fields, client) {
  const { sets, values } = buildSet(fields, [
    'label', 'recipient_name', 'phone', 'line1', 'line2', 'city', 'district', 'postal_code', 'country', 'is_default',
  ]);
  if (sets.length === 0) return findAddress(id, userId, client);
  const n = values.length;
  const { rows } = await db(client).query(
    `UPDATE addresses SET ${sets.join(', ')}, updated_at = now()
     WHERE id = $${n + 1} AND user_id = $${n + 2}
     RETURNING ${ADDRESS_COLS}`,
    [...values, id, userId],
  );
  return rows[0] ?? null;
}

export async function deleteAddress(id, userId, client) {
  await db(client).query('DELETE FROM addresses WHERE id = $1 AND user_id = $2', [id, userId]);
}

export async function promoteLatestAddress(userId, client) {
  await db(client).query(
    `UPDATE addresses SET is_default = true
     WHERE id = (
       SELECT id FROM addresses WHERE user_id = $1
       ORDER BY created_at DESC, id DESC LIMIT 1
     )`,
    [userId],
  );
}