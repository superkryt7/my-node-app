const http = require('http');
const { EventEmitter } = require('events');

/**
 * Вычисляет число Пи с заданным количеством знаков после запятой
 * без использования сторонних библиотек (формула Мачина + BigInt).
 */
function computePi(digits) {
  const guardDigits = 10;
  const scale = 10n ** BigInt(digits + guardDigits);

  function arctanInverse(x) {
    const xBig = BigInt(x);
    const xSquared = xBig * xBig;
    let term = scale / xBig;
    let sum = term;
    let sign = -1n;
    let k = 1n;

    while (term > 0n) {
      term /= xSquared;
      const fraction = term / (2n * k + 1n);
      sum += sign * fraction;
      sign = -sign;
      k += 1n;
    }

    return sum;
  }

  // pi = 16 * arctan(1/5) - 4 * arctan(1/239)
  const piScaled = 16n * arctanInverse(5) - 4n * arctanInverse(239);
  const divisor = 10n ** BigInt(guardDigits);
  const truncated = piScaled / divisor;
  const text = truncated.toString();

  if (digits === 0) {
    return text;
  }

  const integerPart = text.slice(0, text.length - digits);
  const fractionalPart = text.slice(text.length - digits).padStart(digits, '0');
  return `${integerPart}.${fractionalPart}`;
}

class OrderHandler extends EventEmitter {
  processOrder(orderId) {
    this.emit('order:start', orderId);

    setTimeout(() => {
      this.emit('order:processing', {
        orderId,
        message: 'Идёт обработка...',
      });

      setTimeout(() => {
        const sum = Math.floor(Math.random() * 901) + 100;
        this.emit('order:complete', { orderId, sum });
      }, 2000);
    }, 2000);
  }
}

class UserTracker extends EventEmitter {
  trackAction(userId, action, metadata) {
    this.emit('user:action', {
      userId,
      action,
      timestamp: new Date().toISOString(),
      metadata,
      id: Math.random().toString(36).slice(2, 11),
    });
  }
}

class AppServer extends EventEmitter {
  constructor() {
    super();
    this.server = null;
    this.orderHandler = new OrderHandler();
  }

  start(port) {
    this.server = http.createServer((req, res) => {
      this.emit('request:received', {
        method: req.method,
        url: req.url,
      });

      if (req.method === 'GET') {
        const match = req.url.match(/^\/order\/([^/?#]+)/);
        if (match) {
          this.orderHandler.processOrder(match[1]);
        }
      }

      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Hello from Event-Driven Server!');
    });

    this.server.listen(port, () => {
      this.emit('server:started', port);
    });
  }

  stop() {
    if (!this.server) {
      return;
    }

    this.server.close(() => {
      this.emit('server:stopped');
    });
  }
}

const app = new AppServer();

app.on('server:started', (port) => {
  console.log(`Сервер запущен на порту ${port}`);
});

app.on('request:received', ({ method, url }) => {
  console.log(`Получен запрос: ${method} ${url}`);
});

app.on('server:stopped', () => {
  console.log('Сервер остановлен');
});

app.orderHandler.on('order:start', (orderId) => {
  console.log(`[order:start] Заказ #${orderId} начат`);
});

app.orderHandler.on('order:processing', ({ orderId, message }) => {
  console.log(`[order:processing] Заказ #${orderId}: ${message}`);
});

app.orderHandler.on('order:complete', ({ orderId, sum }) => {
  const pi = computePi(7);
  console.log(`Заказ #${orderId} завершён на сумму ${sum} руб. PI = ${pi}`);
});

const logger = require('./logger');
logger.setupLogger(app);

const userTracker = new UserTracker();

userTracker.on('user:action', ({ userId, action, timestamp, metadata, id }) => {
  console.log(`Пользователь ${userId} совершил действие "${action}"`);
  console.log(`  Время: ${timestamp}`);
  console.log(`  ID события: ${id}`);
  console.log(`  Доп. данные: ${JSON.stringify(metadata)}`);
});

userTracker.trackAction('user-1', 'login', {
  ip: '192.168.1.10',
  browser: 'Chrome',
});
userTracker.trackAction('user-2', 'purchase', {
  orderId: 42,
  amount: 756,
});
userTracker.trackAction('user-3', 'logout', {
  reason: 'timeout',
});

app.start(3000);

// Эмуляция остановки через 10 секунд
setTimeout(() => {
  app.stop();
}, 10000);
