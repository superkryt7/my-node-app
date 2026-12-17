'use strict';

function toPublicUser(user) {
  if (!user) return null;
  const copy = { ...user };
  delete copy.passwordHash;
  delete copy.refreshTokens;
  delete copy.deleted_at;
  delete copy.deleted_by;
  if (copy._id !== undefined) copy._id = String(copy._id);
  return copy;
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

module.exports = {
  toPublicUser,
  normalizeEmail,
};
