import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { getUserById } from './db/users';
import { requireSecret } from './secrets';

export function generateToken(user) {
  const payload = {
    userId: user.id,
    email: user.email,
    firstName: user.first_name,
    lastName: user.last_name,
    role: user.role || 'user'
  };
  return jwt.sign(payload, requireSecret('JWT_SECRET'), { expiresIn: '7d' });
}

export function verifyToken(token) {
  // Outside the try: a missing secret is a server error, not an expired session.
  const secret = requireSecret('JWT_SECRET');
  try {
    return jwt.verify(token, secret, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
}

export async function hashPassword(password) {
  return bcrypt.hash(password, 12);
}

export async function comparePassword(password, hashedPassword) {
  return bcrypt.compare(password, hashedPassword);
}

export async function getUserFromToken(token) {
  const decoded = verifyToken(token);
  if (!decoded) return null;
  const user = await getUserById(decoded.userId);
  return user && user.is_active ? user : null;
}

export async function authenticateUser(request) {
  const authHeader = request.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;
  return getUserFromToken(authHeader.substring(7));
}

export function isAdmin(user) {
  return user && (user.role === 'admin' || user.role === 'superadmin');
}

export function isVendor(user) {
  return user && (user.role === 'vendor' || isAdmin(user));
}

export function isSuperAdmin(user) {
  return user && user.role === 'superadmin';
}

export async function authenticateAdmin(request) {
  const user = await authenticateUser(request);
  return isAdmin(user) ? user : null;
}

export async function authenticateVendor(request) {
  const user = await authenticateUser(request);
  return isVendor(user) ? user : null;
}
