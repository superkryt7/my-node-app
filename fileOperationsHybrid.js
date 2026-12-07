const fs = require('fs');
const path = require('path');

const fsp = fs.promises;

/**
 * Ошибка файловой операции с дополнительным контекстом.
 */
class FileOperationError extends Error {
  constructor(operation, filename, cause) {
    super(
      `Не удалось выполнить операцию "${operation}" для файла ` +
        `"${filename}": ${cause.message}`
    );
    this.name = 'FileOperationError';
    this.operation = operation;
    this.filename = filename;
    this.code = cause.code;
    this.cause = cause;
  }
}

/**
 * Вспомогательная функция: если передан колбэк — вызываем его,
 * иначе возвращаем промис. Так один и тот же метод поддерживает
 * оба стиля работы.
 */
function dual(promise, callback) {
  if (typeof callback !== 'function') {
    return promise;
  }

  promise.then(
    (result) => process.nextTick(callback, null, result),
    (error) => process.nextTick(callback, error)
  );

  return undefined;
}

/**
 * Гибридный менеджер файлов: каждый метод можно вызывать
 * как с колбэком, так и с await.
 */
class FileManagerHybrid {
  /**
   * @param {string} baseDir - базовая директория для операций
   */
  constructor(baseDir = './data-hybrid') {
    this.baseDir = baseDir;

    if (!fs.existsSync(baseDir)) {
      fs.mkdirSync(baseDir, { recursive: true });
      console.log(`Создана директория: ${baseDir}`);
    }
  }

  /**
   * Внутренний помощник: путь к файлу внутри базовой директории.
   */
  resolvePath(filename) {
    return path.join(this.baseDir, filename);
  }

  /**
   * Обёртка для единообразной обработки ошибок.
   */
  async run(operation, filename, action) {
    try {
      return await action();
    } catch (error) {
      throw new FileOperationError(operation, filename, error);
    }
  }

  /**
   * Создание файла.
   * @param {string} filename
   * @param {string} content
   * @param {Function} [callback] - (err, filePath) => void
   * @returns {Promise<string>|undefined}
   */
  createFile(filename, content, callback) {
    const filePath = this.resolvePath(filename);

    const promise = this.run('create', filename, async () => {
      await fsp.writeFile(filePath, content, 'utf8');
      return filePath;
    });

    return dual(promise, callback);
  }

  /**
   * Чтение файла.
   * @param {string} filename
   * @param {Function} [callback] - (err, content) => void
   * @returns {Promise<string>|undefined}
   */
  readFile(filename, callback) {
    const filePath = this.resolvePath(filename);

    const promise = this.run('read', filename, () =>
      fsp.readFile(filePath, 'utf8')
    );

    return dual(promise, callback);
  }

  /**
   * Информация о файле.
   * @param {string} filename
   * @param {Function} [callback] - (err, stats) => void
   * @returns {Promise<Object>|undefined}
   */
  getFileStats(filename, callback) {
    const filePath = this.resolvePath(filename);

    const promise = this.run('stat', filename, async () => {
      const stats = await fsp.stat(filePath);
      return {
        size: stats.size,
        created: stats.birthtime,
        modified: stats.mtime,
        isFile: stats.isFile(),
      };
    });

    return dual(promise, callback);
  }

  /**
   * Удаление файла.
   * @param {string} filename
   * @param {Function} [callback] - (err) => void
   * @returns {Promise<void>|undefined}
   */
  deleteFile(filename, callback) {
    const filePath = this.resolvePath(filename);

    const promise = this.run('delete', filename, () =>
      fsp.unlink(filePath)
    );

    return dual(promise, callback);
  }

  /**
   * Список файлов в директории.
   * @param {Function} [callback] - (err, files) => void
   * @returns {Promise<string[]>|undefined}
   */
  listFiles(callback) {
    const promise = this.run('list', this.baseDir, async () => {
      const entries = await fsp.readdir(this.baseDir);

      const checked = await Promise.all(
        entries.map(async (name) => {
          const stats = await fsp.stat(this.resolvePath(name));
          return { name, isFile: stats.isFile() };
        })
      );

      return checked.filter((entry) => entry.isFile).map((entry) => entry.name);
    });

    return dual(promise, callback);
  }
}

module.exports = { FileManagerHybrid, FileOperationError };
