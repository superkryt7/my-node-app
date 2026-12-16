'use strict';

// Скрипт статической страницы: показывает данные, отданные сервером.
fetch('/api/data')
  .then((response) => response.json())
  .then((data) => {
    const output = document.getElementById('output');
    if (output) {
      output.textContent = JSON.stringify(data, null, 2);
    }
  })
  .catch((error) => {
    const output = document.getElementById('output');
    if (output) {
      output.textContent = `Ошибка: ${error.message}`;
    }
  });
