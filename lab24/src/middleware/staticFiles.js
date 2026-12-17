'use strict';

const fs = require('fs');
const path = require('path');

const CONTENT_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function createUploadsMiddleware(uploadsDir, options = {}) {
  const root = path.resolve(uploadsDir);
  const urlPrefix = options.urlPrefix || '/uploads/';
  const fsLib = options.fs || fs;

  return async function uploadsMiddleware(ctx, next) {
    if (ctx.method !== 'GET' && ctx.method !== 'HEAD') {
      await next();
      return;
    }
    if (!ctx.path.startsWith(urlPrefix)) {
      await next();
      return;
    }
    let relativePath;
    try {
      relativePath = decodeURIComponent(ctx.path.slice(urlPrefix.length));
    } catch (error) {
      ctx.status = 400;
      ctx.body = { error: 'Invalid path', status: 400 };
      return;
    }
    const targetPath = path.resolve(root, relativePath);
    if (targetPath !== root && !targetPath.startsWith(root + path.sep)) {
      ctx.status = 403;
      ctx.body = { error: 'Forbidden', status: 403 };
      return;
    }
    let stats;
    try {
      stats = await fsLib.promises.stat(targetPath);
    } catch (error) {
      await next();
      return;
    }
    if (!stats.isFile()) {
      await next();
      return;
    }
    const extension = path.extname(targetPath).toLowerCase();
    ctx.set('Content-Type', CONTENT_TYPES[extension] || 'application/octet-stream');
    ctx.set('Content-Length', String(stats.size));
    ctx.set('Cache-Control', 'public, max-age=3600');
    ctx.body = fsLib.createReadStream(targetPath);
  };
}

module.exports = {
  createUploadsMiddleware,
  CONTENT_TYPES,
};
