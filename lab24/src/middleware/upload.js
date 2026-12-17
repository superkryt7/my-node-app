'use strict';

const multer = require('@koa/multer');
const { AppError } = require('../utils/errors');
const { AVATAR_MIME_EXTENSIONS, MAX_AVATAR_SIZE } = require('../services/userService');

function createAvatarUpload() {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_AVATAR_SIZE, files: 1 },
    fileFilter(req, file, callback) {
      if (!AVATAR_MIME_EXTENSIONS[file.mimetype]) {
        callback(new AppError('Only JPEG, PNG and WebP images are allowed', 400));
        return;
      }
      callback(null, true);
    },
  });
  return upload.single('avatar');
}

module.exports = {
  createAvatarUpload,
  avatarUpload: createAvatarUpload(),
};
