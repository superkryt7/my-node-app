'use strict';

const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { getConfig } = require('../config');
const User = require('../models/user');
const notificationService = require('./notificationService');
const { logger } = require('../utils/logger');
const { toCsv } = require('../utils/csv');
const { toPublicUser, normalizeEmail } = require('../utils/serializers');
const {
  AppError,
  ConflictError,
  NotFoundError,
  ForbiddenError,
  UnauthorizedError,
} = require('../utils/errors');

const EXPORT_COLUMNS = ['_id', 'name', 'email', 'group_name', 'age', 'course', 'role', 'created_at'];
const AVATAR_MIME_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const MAX_AVATAR_SIZE = 2 * 1024 * 1024;

function createUserService(options = {}) {
  const config = options.config || getConfig();
  const userModel = options.User || User;
  const notifications = options.notification || notificationService;
  const bcryptLib = options.bcrypt || bcrypt;
  const appLogger = options.logger || logger;
  const fsLib = options.fs || fs;
  const uploadsDir = options.uploadsDir || config.uploadsDir;

  function buildFilter(params = {}) {
    const filter = {};
    if (params.group_name) filter.group_name = params.group_name;
    if (params.course !== undefined && params.course !== null) filter.course = params.course;
    if (params.age_min !== undefined || params.age_max !== undefined) {
      filter.age = {};
      if (params.age_min !== undefined) filter.age.$gte = params.age_min;
      if (params.age_max !== undefined) filter.age.$lte = params.age_max;
    }
    if (params.search) filter.$text = { $search: params.search };
    return filter;
  }

  function buildSort(sortValue = 'name') {
    const raw = String(sortValue || 'name');
    if (raw.startsWith('-')) return { [raw.slice(1)]: -1, _id: 1 };
    return { [raw]: 1, _id: 1 };
  }

  function assertCanModify(user, actor) {
    if (!actor) throw new UnauthorizedError('Unauthorized');
    const isAdmin = actor.role === 'admin';
    const isOwner = String(actor.userId) === String(user._id);
    if (!isAdmin && !isOwner) {
      appLogger.warn('[AUTH] Недостаточно прав для изменения пользователя', {
        actorId: actor.userId,
        userId: String(user._id),
      });
      throw new ForbiddenError('Forbidden: admin or owner required');
    }
  }

  async function checkEmailUniqueness(email, excludeId = null) {
    const normalized = normalizeEmail(email);
    appLogger.info(`[SERVICE] Проверка уникальности email: ${normalized}`);
    const existing = await userModel.findByEmail(normalized);
    if (existing && String(existing._id) !== String(excludeId)) {
      appLogger.warn(`[SERVICE] Email уже существует: ${normalized}`);
      throw new ConflictError('Email already exists');
    }
    appLogger.info(`[SERVICE] Email свободен: ${normalized}`);
    return true;
  }

  async function createUser(data, actor = null) {
    const email = normalizeEmail(data.email);
    appLogger.info(`[SERVICE] Создание пользователя: ${email}`);
    await checkEmailUniqueness(email);
    let role = 'user';
    if (data.role) {
      if (actor && actor.role === 'admin') {
        role = data.role;
      } else if (data.role !== 'user') {
        throw new ForbiddenError('Forbidden: admin role required');
      }
    }
    let passwordHash = null;
    if (data.password) {
      passwordHash = await bcryptLib.hash(data.password, config.bcryptRounds);
      appLogger.info(`[SERVICE] Пароль захеширован bcrypt (${config.bcryptRounds} раундов)`);
    }
    let created;
    try {
      created = await userModel.create({
        name: data.name,
        email,
        group_name: data.group_name,
        age: data.age,
        course: data.course,
        role,
        passwordHash,
      });
    } catch (error) {
      if (error.code === 11000) {
        appLogger.warn(`[SERVICE] Email уже существует (duplicate key): ${email}`);
        throw new ConflictError('Email already exists');
      }
      throw error;
    }
    const publicUser = toPublicUser(created);
    await notifications.sendEmail(email, 'Создан профиль пользователя');
    notifications.notify('user.created', publicUser);
    appLogger.info(`[SERVICE] Пользователь создан: ${email} (${publicUser._id})`);
    return publicUser;
  }

  async function listUsers(params = {}) {
    const page = Number(params.page || 1);
    const limit = Number(params.limit || 10);
    const sort = params.sort || 'name';
    const filter = buildFilter(params);
    const skip = (page - 1) * limit;
    const [rows, total] = await Promise.all([
      userModel.findAll({ filter, sort: buildSort(sort), skip, limit }),
      userModel.count(filter),
    ]);
    const pages = total === 0 ? 0 : Math.ceil(total / limit);
    appLogger.info(`[SERVICE] Список пользователей: page=${page}, limit=${limit}, total=${total}`);
    return {
      data: rows.map(toPublicUser),
      pagination: { total, page, limit, pages },
    };
  }

  async function getUserById(id) {
    const user = await userModel.findById(id);
    if (!user) throw new NotFoundError('User not found');
    return toPublicUser(user);
  }

  async function updateUser(id, data, actor) {
    const existing = await userModel.findById(id);
    if (!existing) throw new NotFoundError('User not found');
    assertCanModify(existing, actor);
    appLogger.info(`[SERVICE] Обновление пользователя: ${id}`);
    const update = {};
    if (data.name !== undefined) update.name = data.name;
    if (data.email !== undefined) {
      const email = normalizeEmail(data.email);
      if (email !== existing.email) await checkEmailUniqueness(email, id);
      update.email = email;
    }
    if (data.group_name !== undefined) update.group_name = data.group_name;
    if (data.age !== undefined) update.age = data.age;
    if (data.course !== undefined) update.course = data.course;
    if (data.role !== undefined) {
      if (!actor || actor.role !== 'admin') {
        throw new ForbiddenError('Forbidden: admin role required');
      }
      update.role = data.role;
    }
    if (data.password !== undefined) {
      update.passwordHash = await bcryptLib.hash(data.password, config.bcryptRounds);
      appLogger.info(`[SERVICE] Пароль обновлён (bcrypt, ${config.bcryptRounds} раундов)`);
    }
    let updated;
    try {
      updated = await userModel.update(id, update);
    } catch (error) {
      if (error.code === 11000) {
        appLogger.warn('[SERVICE] Email уже существует (duplicate key)');
        throw new ConflictError('Email already exists');
      }
      throw error;
    }
    if (!updated) throw new NotFoundError('User not found');
    const publicUser = toPublicUser(updated);
    await notifications.sendEmail(publicUser.email, 'Профиль обновлён');
    notifications.notify('user.updated', publicUser);
    appLogger.info(`[SERVICE] Пользователь обновлён: ${id}`);
    return publicUser;
  }

  async function deleteUser(id, actor) {
    const existing = await userModel.findById(id);
    if (!existing) throw new NotFoundError('User not found');
    assertCanModify(existing, actor);
    appLogger.info(`[SERVICE] Удаление пользователя (soft delete): ${id}`);
    const deleted = await userModel.delete(id, { deletedBy: actor ? actor.userId : null });
    if (!deleted) throw new NotFoundError('User not found');
    notifications.notify('user.deleted', { _id: String(deleted._id), email: deleted.email });
    appLogger.info(`[SERVICE] Пользователь удалён: ${id}`);
    return {
      _id: String(deleted._id),
      email: deleted.email,
      deleted_at: deleted.deleted_at,
    };
  }

  async function searchUsers(query) {
    appLogger.info(`[SERVICE] Текстовый поиск пользователей: ${query}`);
    const rows = await userModel.search(query, { limit: 50 });
    const data = rows.map((row) => {
      const score = row.score;
      const user = toPublicUser(row);
      if (score !== undefined) user.score = score;
      return user;
    });
    return { found: data.length, data };
  }

  async function getStats() {
    appLogger.info('[SERVICE] Статистика пользователей (агрегация MongoDB)');
    return userModel.getStats();
  }

  async function exportUsers(format = 'csv') {
    appLogger.info(`[SERVICE] Экспорт пользователей: формат ${format}`);
    const rows = await userModel.findAll({
      filter: {},
      sort: { name: 1, _id: 1 },
      skip: 0,
      limit: 10000,
    });
    const users = rows.map(toPublicUser);
    if (format === 'json') {
      return { format: 'json', count: users.length, data: users };
    }
    return { format: 'csv', csv: toCsv(users, EXPORT_COLUMNS), count: users.length };
  }

  async function importUsers(users, actor) {
    if (!Array.isArray(users)) {
      throw new AppError('users must be an array', 400);
    }
    appLogger.info(`[SERVICE] Импорт пользователей: ${users.length} записей`);
    const errors = [];
    let imported = 0;
    for (let index = 0; index < users.length; index += 1) {
      try {
        await createUser(users[index], actor);
        imported += 1;
      } catch (error) {
        if (error instanceof ConflictError) {
          errors.push({ index, email: normalizeEmail(users[index].email), reason: error.message });
          continue;
        }
        throw error;
      }
    }
    appLogger.info(`[SERVICE] Импорт завершён: импортировано ${imported}, пропущено ${errors.length}`);
    return { total: users.length, imported, skipped: errors.length, errors };
  }

  async function setAvatar(id, file, actor) {
    const existing = await userModel.findById(id);
    if (!existing) throw new NotFoundError('User not found');
    assertCanModify(existing, actor);
    if (!file || !file.buffer) {
      throw new AppError('Avatar file is required', 400);
    }
    if (file.size !== undefined && file.size > MAX_AVATAR_SIZE) {
      throw new AppError('File too large (max 2 MB)', 400);
    }
    const extension = AVATAR_MIME_EXTENSIONS[file.mimetype];
    if (!extension) {
      throw new AppError('Only JPEG, PNG and WebP images are allowed', 400);
    }
    const avatarsDir = path.join(uploadsDir, 'avatars');
    const filename = `${String(existing._id)}-${Date.now()}.${extension}`;
    await fsLib.promises.mkdir(avatarsDir, { recursive: true });
    await fsLib.promises.writeFile(path.join(avatarsDir, filename), file.buffer);
    const avatarUrl = `/uploads/avatars/${filename}`;
    const updated = await userModel.update(id, { avatar: avatarUrl });
    if (!updated) throw new NotFoundError('User not found');
    if (existing.avatar && existing.avatar.startsWith('/uploads/avatars/')) {
      const oldFile = path.join(avatarsDir, path.basename(existing.avatar));
      fsLib.promises.unlink(oldFile).catch(() => {});
    }
    const publicUser = toPublicUser(updated);
    notifications.notify('user.updated', publicUser);
    appLogger.info(`[SERVICE] Аватар обновлён: ${id} (${avatarUrl})`);
    return publicUser;
  }

  async function listAllForAdmin(params = {}) {
    return listUsers({ page: 1, limit: 100, sort: 'name', ...params });
  }

  return {
    buildFilter,
    buildSort,
    checkEmailUniqueness,
    createUser,
    listUsers,
    listAllForAdmin,
    getUserById,
    updateUser,
    deleteUser,
    searchUsers,
    getStats,
    exportUsers,
    importUsers,
    setAvatar,
  };
}

const userService = createUserService();

module.exports = {
  createUserService,
  userService,
  EXPORT_COLUMNS,
  AVATAR_MIME_EXTENSIONS,
  MAX_AVATAR_SIZE,
  ...userService,
};
