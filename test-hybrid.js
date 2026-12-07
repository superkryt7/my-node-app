const {
  FileManagerHybrid,
  FileOperationError,
} = require('./fileOperationsHybrid');

const manager = new FileManagerHybrid('./test-data-hybrid');

/**
 * Промис-стиль: методы вызываются с await.
 */
async function promiseStyle() {
  console.log('\n--- Стиль 1: промисы (await) ---');

  const filePath = await manager.createFile('promise.txt', 'Создан через await');
  console.log(`Файл создан: ${filePath}`);

  const content = await manager.readFile('promise.txt');
  console.log(`Содержимое: "${content}"`);

  const stats = await manager.getFileStats('promise.txt');
  console.log(`Размер: ${stats.size} байт`);

  const files = await manager.listFiles();
  console.log(`Файлы: ${files.join(', ')}`);
}

/**
 * Колбэк-стиль: методы вызываются с функцией обратного вызова.
 */
function callbackStyle() {
  console.log('\n--- Стиль 2: колбэки ---');

  return new Promise((resolve, reject) => {
    manager.createFile('callback.txt', 'Создан через колбэк', (err, filePath) => {
      if (err) {
        reject(err);
        return;
      }
      console.log(`Файл создан: ${filePath}`);

      manager.readFile('callback.txt', (err, content) => {
        if (err) {
          reject(err);
          return;
        }
        console.log(`Содержимое: "${content}"`);

        manager.listFiles((err, files) => {
          if (err) {
            reject(err);
            return;
          }
          console.log(`Файлы: ${files.join(', ')}`);
          resolve();
        });
      });
    });
  });
}

/**
 * Обработка ошибок в обоих стилях.
 */
async function errorHandling() {
  console.log('\n--- Обработка ошибок ---');

  // Промис-стиль: ошибка ловится через try/catch
  try {
    await manager.readFile('missing.txt');
  } catch (error) {
    console.log(`[promise] ${error.name}: ${error.message}`);
    console.log(`[promise] Код ошибки: ${error.code}`);
  }

  // Колбэк-стиль: ошибка приходит первым аргументом
  await new Promise((resolve) => {
    manager.readFile('missing.txt', (err, content) => {
      if (err) {
        console.log(`[callback] ${err.name}: ${err.message}`);
        console.log(`[callback] Код ошибки: ${err.code}`);
      } else {
        console.log(`[callback] Неожиданный успех: ${content}`);
      }
      resolve();
    });
  });

  // Проверяем, что ошибка действительно является FileOperationError
  try {
    await manager.deleteFile('missing.txt');
  } catch (error) {
    console.log(
      `[проверка] instanceof FileOperationError: ${
        error instanceof FileOperationError
      }`
    );
  }
}

async function main() {
  console.log('=== ТЕСТИРОВАНИЕ ГИБРИДНОГО ПОДХОДА ===');

  try {
    await promiseStyle();
    await callbackStyle();
    await errorHandling();

    console.log('\n--- Очистка ---');
    const files = await manager.listFiles();
    for (const file of files) {
      await manager.deleteFile(file);
      console.log(`${file} удалён`);
    }

    console.log('\nВсе операции завершены!');
  } catch (error) {
    console.error('\nОшибка:', error.message);
    process.exitCode = 1;
  }
}

main();
