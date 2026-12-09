import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { httpError } from '../utils/httpError.js';

const SALT_ROUNDS = 10;

function signToken(user) {
  return jwt.sign({ id: user._id, role: user.role }, env.jwtSecret, { expiresIn: '7d' });
}

// The user fields that are safe to send to the browser.
export function toPublicUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    rating: user.rating,
    walletPaise: user.walletPaise,
  };
}

export async function register({ name, email, phone, password, role }) {
  if (await User.exists({ email })) {
    throw httpError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
  }
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const user = await User.create({ name, email, phone, passwordHash, role });
  return { token: signToken(user), user: toPublicUser(user) };
}

export async function login({ email, password }) {
  const identifier = email.trim().toLowerCase();
  const query =
    identifier === 'admin' ? { username: 'admin', role: 'ADMIN' } : { email: identifier };
  const user = await User.findOne(query).select('+passwordHash');
  const passwordOk = user && (await bcrypt.compare(password, user.passwordHash));
  // Same message for unknown email and wrong password, so nobody can probe which emails exist.
  if (!passwordOk) throw httpError(401, 'INVALID_CREDENTIALS', 'Wrong email or password');
  if (!user.isActive) throw httpError(403, 'ACCOUNT_DISABLED', 'This account has been disabled');
  return { token: signToken(user), user: toPublicUser(user) };
}

export async function getMe(userId) {
  const user = await User.findById(userId);
  if (!user) throw httpError(404, 'USER_NOT_FOUND', 'User not found');
  return toPublicUser(user);
}

// Used by both the REST middleware and the socket handshake.
// Re-checks the database so a disabled user is locked out immediately.
export async function authenticateToken(token) {
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw httpError(401, 'INVALID_TOKEN', 'Session expired, please log in again');
  }
  const user = await User.findById(payload.id).select('role isActive');
  if (!user || !user.isActive) throw httpError(401, 'INVALID_TOKEN', 'Account not available');
  return { id: user._id.toString(), role: user.role };
}
