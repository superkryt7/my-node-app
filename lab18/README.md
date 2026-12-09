# Лабораторная работа №18. Исследование методов работы модуля OS

**Студент:** Супринович Владислав Вадимович
**Группа:** 478
**Учебная группа:** ББМО-01-23
**Вариант:** 18

## Цель работы

Сформировать умение анализировать методы работы модуля `os`: получать сведения о
платформе, процессоре, памяти, сетевых интерфейсах и пользователе, а также строить
на их основе мониторинг системы в реальном времени.

## Структура

```
lab18/
├── lib/
│   ├── format.js            # форматирование, пороги, маскирование, расчёт CPU
│   └── collect.js           # сбор данных: система, CPU, память, сеть, пользователь
├── task1/os-info.js         # задание 1: платформа и архитектура
├── task2/os-resources.js    # задание 2: процессор, память, load average
├── task3/os-network.js      # задание 3: сетевые интерфейсы и пользователь
├── task4/os-monitor.js      # задание 4: мониторинг и журнал аномалий
└── tests/                   # автотесты (node:test)
```

Внешние зависимости не требуются — используется только встроенный модуль `os`
и стандартная библиотека Node.js.

## Задание 1. Базовая информация о платформе

Файл `lab18/task1/os-info.js`. Выводятся `os.platform()`, `os.type()`,
`os.arch()`, `os.release()`, `os.hostname()` и `os.uptime()`, после чего
по платформе выбирается сообщение.

```bash
node lab18/task1/os-info.js
node lab18/task1/os-info.js --platform linux    # демонстрация ветки
node lab18/task1/os-info.js --platform darwin   # демонстрация ветки
node lab18/task1/os-info.js --platform freebsd  # неизвестная платформа
```

Поддерживаемые сообщения: `win32` — «Вы работаете в Windows», `linux` —
«Вы работаете в Linux», `darwin` — «Вы работаете в macOS», остальные —
«Неизвестная платформа». Флаг `--platform` только подменяет платформу для
демонстрации условного вывода; остальные данные берутся из реальной системы.

## Задание 2. Процессор и память

Файл `lab18/task2/os-resources.js`.

```bash
node lab18/task2/os-resources.js                  # все разделы
node lab18/task2/os-resources.js --only cpu
node lab18/task2/os-resources.js --only memory
node lab18/task2/os-resources.js --only load
node lab18/task2/os-resources.js --only memory --demo-free-percent 15
```

Что считается:

- количество логических ядер — длина массива `os.cpus()`;
- модель процессора — `cpus[0].model`;
- частота каждого ядра и средняя частота;
- общий объём, свободная и занятая память (`os.totalmem()`, `os.freemem()`);
- процент использования памяти;
- `os.loadavg()` — массив из трёх значений за 1, 5 и 15 минут.

В Windows `load average` всегда равен `0.00`, поэтому выводится отдельная
пометка о недоступности показателя. Если свободной памяти меньше 20 %,
появляется предупреждение; флаг `--demo-free-percent` позволяет показать этот
порог без реальной нехватки памяти.

## Задание 3. Сетевые интерфейсы и пользователь

Файл `lab18/task3/os-network.js`.

```bash
node lab18/task3/os-network.js --only network
node lab18/task3/os-network.js --only user
node lab18/task3/os-network.js --demo-mask AA:BB:CC:DD:EE:FF
node lab18/task3/os-network.js --only user --demo-uid 0
```

- список интерфейсов из `os.networkInterfaces()`;
- IPv4 и IPv6, MAC-адрес и признак внутреннего интерфейса;
- основной интерфейс — первый внешний интерфейс с IPv4;
- имя пользователя, UID/GID, домашняя директория и оболочка из `os.userInfo()`;
- MAC-адреса маскируются: `AA:BB:CC:DD:EE:FF` → `AA:BB:CC:**:**:**`;
- выполняется проверка «пользователь не root» (для UNIX).

В Windows `uid` и `gid` равны `-1`, поэтому выводятся как «недоступно (Windows)»,
а проверка root помечается как не требующаяся. Флаги `--demo-mask` и
`--demo-uid` демонстрируют маскирование и проверку root на вымышленных данных.

## Задание 4. Мониторинг системы в реальном времени

Файл `lab18/task4/os-monitor.js`.

```bash
node lab18/task4/os-monitor.js                          # обновление каждые 2 секунды
node lab18/task4/os-monitor.js --once                   # первичный сбор данных
node lab18/task4/os-monitor.js --once --verbose         # подробный расчёт CPU
node lab18/task4/os-monitor.js --samples 3 --history    # три измерения
node lab18/task4/os-monitor.js --demo --samples 4 --history
```

Как работает:

1. Все данные предыдущих заданий собираются в один объект с меткой времени
   и номером группы (`buildSnapshot()` в `lib/collect.js`).
2. Загрузка CPU считается по двум замерам `os.cpus()` с интервалом:
   `busy_diff / total_diff * 100`, где `total` — сумма полей `times`.
3. В обычном режиме строка перерисовывается через `\r` каждые 2 секунды,
   выход — по `Ctrl+C`.
4. Пороги: CPU > 80 % — «критично», CPU > 50 % — «предупреждение»,
   свободной памяти < 10 % — предупреждение.
5. Аномалии дописываются в `monitor.log`:

```
[2026-12-09 19:49:57] [478] Предупреждение: высокая загрузка CPU 78.9%
[2026-12-09 19:49:57] [478] Предупреждение: высокая загрузка CPU 92.4%
[2026-12-09 19:49:58] [478] Предупреждение: свободной памяти 5.0%
```

6. При завершении выводится `Мониторинг остановлен. Предупреждений: N`.

Флаг `--demo` подставляет фиксированные значения нагрузки (12.5 %, 78.9 %,
92.4 %, 45.0 %) — это нужно только для наглядной демонстрации всех порогов;
в обычном режиме используются реальные показатели системы.

## Скриншоты

Выполнение команд в консоли PowerShell (`PS C:\my-node-app>`), реальный вывод.

| Файл | Что показывает |
|---|---|
| `screenshots/01-task1-info.png` | Задание 1: платформа, тип ОС, архитектура, версия, хост, время работы |
| `screenshots/02-task1-platform.png` | Задание 1: условный вывод для `linux`, `darwin` и неизвестной платформы |
| `screenshots/03-task2-cpu.png` | Задание 2: ядра, модель, частоты и средняя частота |
| `screenshots/04-task2-memory.png` | Задание 2: общий объём, свободная и занятая память |
| `screenshots/05-task2-load.png` | Задание 2: `load average` и пометка о недоступности в Windows |
| `screenshots/06-task2-memory-warning.png` | Задание 2: предупреждение при свободной памяти меньше 20 % |
| `screenshots/07-task3-network.png` | Задание 3: список интерфейсов, IPv4/IPv6, MAC и основной интерфейс |
| `screenshots/08-task3-user.png` | Задание 3: пользователь, UID/GID, домашняя директория, оболочка |
| `screenshots/09-task3-mask.png` | Задание 3: маскирование MAC-адреса |
| `screenshots/10-task3-root.png` | Задание 3: проверка root-пользователя |
| `screenshots/11-task4-snapshot.png` | Задание 4: первичный сбор данных |
| `screenshots/12-task4-cpu.png` | Задание 4: расчёт загрузки CPU по двум замерам |
| `screenshots/13-task4-monitor.png` | Задание 4: мониторинг в реальном времени, три измерения |
| `screenshots/14-task4-thresholds.png` | Задание 4: норма, предупреждение и критичная нагрузка |
| `screenshots/15-task4-log.png` | Задание 4: содержимое `monitor.log` |
| `screenshots/16-task4-exit.png` | Задание 4: корректное завершение по `Ctrl+C` |
| `screenshots/17-tests.png` | Автотесты: 52 пройдено, 0 провалено |

## Тестирование

```bash
npm run lab18:test
```

Проверяются форматирование времени и объёма памяти, пороги CPU и памяти,
маскирование MAC, расчёт загрузки по разнице `times`, сбор слепка системы,
запись журнала и запуск всех четырёх скриптов через `child_process`.

## Итоговые проверки

| Проверка | Команда |
|---|---|
| Информация о системе | `node lab18/task1/os-info.js` |
| Условный вывод платформы | `node lab18/task1/os-info.js --platform linux` |
| Процессор | `node lab18/task2/os-resources.js --only cpu` |
| Память | `node lab18/task2/os-resources.js --only memory` |
| Средняя загрузка | `node lab18/task2/os-resources.js --only load` |
| Предупреждение о памяти | `node lab18/task2/os-resources.js --only memory --demo-free-percent 15` |
| Сетевые интерфейсы | `node lab18/task3/os-network.js --only network` |
| Пользователь | `node lab18/task3/os-network.js --only user` |
| Маскирование MAC | `node lab18/task3/os-network.js --demo-mask AA:BB:CC:DD:EE:FF` |
| Проверка root | `node lab18/task3/os-network.js --only user --demo-uid 0` |
| Слепок системы | `node lab18/task4/os-monitor.js --once` |
| Расчёт загрузки CPU | `node lab18/task4/os-monitor.js --once --verbose` |
| Мониторинг | `node lab18/task4/os-monitor.js --samples 3 --history` |
| Пороги и журнал | `node lab18/task4/os-monitor.js --demo --samples 4 --history` |
| Завершение по Ctrl+C | `node lab18/task4/os-monitor.js` |
| Тесты | `npm run lab18:test` |

## Примечания

- В примерах методички указана группа `ББМО-01-23`; в работе студент учится
  в группе **478**, поэтому учебная группа выводится отдельной строкой.
- Значения в скриншотах получены на реальной машине с Windows 11
  (`win32`, `x64`); UID/GID и `load average` в Windows недоступны.
- Журнал `monitor.log` создаётся в текущем каталоге и добавлен в `.gitignore`
  вместе с демонстрационным каталогом `lab18/demo/`.
- Журнал записывается в UTF-8 без BOM. В PowerShell 5.1 читайте его командой
  `Get-Content monitor.log -Encoding UTF8`, иначе кириллица отобразится неверно.
