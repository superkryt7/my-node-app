/**
 * Ошибка с HTTP-статусом.
 * Статусы < 500 считаются ожидаемыми и отдаются клиенту как есть,
 * для статусов 500 клиент получает обобщённое сообщение.
 */
class HttpError extends Error {
  /**
   * @param {number} status - HTTP-статус
   * @param {string} message - сообщение об ошибке
   * @param {Object} [details] - дополнительные данные (например, список ошибок валидации)
   */
  constructor(status, message, details) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.expose = status < 500;

    if (details !== undefined) {
      this.details = details;
    }
  }
}

module.exports = HttpError;
