const http = require('http');

const student = {
  fullName: 'Супринович Владислав Вадимович',
  group: '478',
};

// Precision equals the journal number (18).
const PI_DIGITS = 18;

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

  // Machin's formula: pi = 16 * arctan(1/5) - 4 * arctan(1/239)
  const piScaled = 16n * arctanInverse(5) - 4n * arctanInverse(239);
  const divisor = 10n ** BigInt(guardDigits);
  const rounded = (piScaled + divisor / 2n) / divisor;
  const text = rounded.toString();

  if (digits === 0) {
    return text;
  }

  const integerPart = text.slice(0, text.length - digits);
  const fractionalPart = text.slice(text.length - digits).padStart(digits, '0');
  return `${integerPart}.${fractionalPart}`;
}

const pi = computePi(PI_DIGITS);

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(
    `<h1>${student.fullName}</h1>\n` +
      `<p>Группа: ${student.group}</p>\n` +
      `<p>Число Пи: ${pi}</p>`
  );
});

const PORT = 3000;
server.listen(PORT, () => {
  console.log(`Сервер запущен на http://localhost:${PORT}`);
});
