/**
 * Форматирование даты и времени для логов и HTML-страницы.
 */

/**
 * Возвращает дату в формате YYYY-MM-DD HH:mm:ss.
 * @param {Date} date
 * @returns {string}
 */
function formatDateTime(date) {
  const pad = (value) => String(value).padStart(2, '0');

  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());

  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

module.exports = { formatDateTime };
