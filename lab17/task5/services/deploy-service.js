'use strict';

const { ValidationError } = require('../utils/errors');

const ENVIRONMENTS = ['development', 'staging', 'production'];

/**
 * Развёртывание проекта. В демонстрационных целях возвращает URL.
 */
function deployProject({ name = 'app', env = 'production', force = false } = {}) {
  if (!ENVIRONMENTS.includes(env)) {
    throw new ValidationError(`неизвестное окружение "${env}"`, {
      hint: `Допустимые значения: ${ENVIRONMENTS.join(', ')}`,
    });
  }

  if (env === 'production' && !force) {
    throw new ValidationError('развёртывание в production требует подтверждения', {
      hint: 'Запустите команду с флагом --force или подтвердите действие интерактивно',
    });
  }

  return {
    name,
    env,
    url: `https://${name}.example.com`,
    deployedAt: new Date().toISOString(),
  };
}

module.exports = { deployProject, ENVIRONMENTS };
