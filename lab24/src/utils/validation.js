'use strict';

const Joi = require('joi');
const { ValidationError, AppError } = require('./errors');

const ALLOWED_GROUPS = ['478', '479', '480', '481', '482'];
const ALLOWED_ROLES = ['user', 'admin', 'moderator'];
const SORT_VALUES = [
  'name', '-name',
  'age', '-age',
  'group_name', '-group_name',
  'course', '-course',
  'created_at', '-created_at',
  'email', '-email',
];

const nameRequired = Joi.string().trim().min(2).max(100).required().messages({
  'any.required': 'обязательное поле',
  'string.empty': 'обязательное поле',
  'string.base': 'должно быть строкой',
  'string.min': 'минимум 2 символа',
  'string.max': 'максимум 100 символов',
});

const nameOptional = Joi.string().trim().min(2).max(100).messages({
  'string.empty': 'минимум 2 символа',
  'string.base': 'должно быть строкой',
  'string.min': 'минимум 2 символа',
  'string.max': 'максимум 100 символов',
});

const emailBase = Joi.string().trim().lowercase().max(254).email({ tlds: { allow: false } });

const emailRequired = emailBase.required().messages({
  'any.required': 'обязательное поле',
  'string.empty': 'обязательное поле',
  'string.base': 'неверный формат',
  'string.email': 'неверный формат',
  'string.max': 'слишком длинный email',
});

const emailOptional = emailBase.messages({
  'string.empty': 'неверный формат',
  'string.base': 'неверный формат',
  'string.email': 'неверный формат',
  'string.max': 'слишком длинный email',
});

const groupBase = Joi.string().trim().pattern(/^[0-9]{3}$/).valid(...ALLOWED_GROUPS);

const groupRequired = groupBase.required().messages({
  'any.required': 'обязательное поле',
  'string.empty': 'обязательное поле',
  'string.base': 'неверный формат группы',
  'string.pattern.base': 'формат группы: 3 цифры (478–482)',
  'any.only': 'формат группы: 3 цифры (478–482)',
});

const groupOptional = groupBase.messages({
  'string.empty': 'неверный формат группы',
  'string.base': 'неверный формат группы',
  'string.pattern.base': 'формат группы: 3 цифры (478–482)',
  'any.only': 'формат группы: 3 цифры (478–482)',
});

const ageField = Joi.number().integer().min(16).max(100).messages({
  'number.base': 'целое число от 16 до 100',
  'number.integer': 'целое число от 16 до 100',
  'number.min': 'минимум 16',
  'number.max': 'максимум 100',
});

const courseField = Joi.number().integer().min(1).max(4).messages({
  'number.base': 'целое число от 1 до 4',
  'number.integer': 'целое число от 1 до 4',
  'number.min': 'минимум 1',
  'number.max': 'максимум 4',
});

const passwordOptional = Joi.string().min(6).max(100).messages({
  'string.empty': 'минимум 6 символов',
  'string.base': 'должно быть строкой',
  'string.min': 'минимум 6 символов',
  'string.max': 'максимум 100 символов',
});

const passwordRequired = passwordOptional.required().messages({
  'any.required': 'обязательное поле',
  'string.empty': 'обязательное поле',
  'string.base': 'должно быть строкой',
  'string.min': 'минимум 6 символов',
  'string.max': 'максимум 100 символов',
});

const roleField = Joi.string().valid(...ALLOWED_ROLES).messages({
  'any.only': 'роль должна быть user, admin или moderator',
  'string.base': 'должно быть строкой',
});

const createUserSchema = Joi.object({
  name: nameRequired,
  email: emailRequired,
  group_name: groupRequired,
  age: ageField.optional(),
  course: courseField.optional(),
  password: passwordOptional.optional(),
  role: roleField.optional(),
}).unknown(false).messages({
  'object.unknown': 'неизвестное поле {{#label}}',
});

const updateUserSchema = Joi.object({
  name: nameOptional,
  email: emailOptional,
  group_name: groupOptional,
  age: ageField.optional(),
  course: courseField.optional(),
  password: passwordOptional.optional(),
  role: roleField.optional(),
}).min(1).unknown(false).messages({
  'object.min': 'нужно передать хотя бы одно поле',
  'object.unknown': 'неизвестное поле {{#label}}',
});

const registerSchema = Joi.object({
  name: nameRequired,
  email: emailRequired,
  password: passwordRequired,
  group_name: groupOptional.default('478'),
  age: ageField.optional(),
  course: courseField.optional(),
}).unknown(false).messages({
  'object.unknown': 'неизвестное поле {{#label}}',
});

const loginSchema = Joi.object({
  email: emailRequired,
  password: Joi.string().required().messages({
    'any.required': 'обязательное поле',
    'string.empty': 'обязательное поле',
    'string.base': 'должно быть строкой',
  }),
}).unknown(false).messages({
  'object.unknown': 'неизвестное поле {{#label}}',
});

const refreshSchema = Joi.object({
  refreshToken: Joi.string().required().messages({
    'any.required': 'обязательное поле',
    'string.empty': 'обязательное поле',
    'string.base': 'должно быть строкой',
  }),
}).unknown(false).messages({
  'object.unknown': 'неизвестное поле {{#label}}',
});

const listUsersQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1).messages({
    'number.base': 'должно быть целым числом',
    'number.integer': 'должно быть целым числом',
    'number.min': 'должно быть больше 0',
  }),
  limit: Joi.number().integer().min(1).max(100).default(10).messages({
    'number.base': 'должно быть целым числом',
    'number.integer': 'должно быть целым числом',
    'number.min': 'минимум 1',
    'number.max': 'максимум 100',
  }),
  group_name: groupOptional.optional(),
  course: courseField.optional(),
  age_min: Joi.number().integer().min(16).max(100).messages({
    'number.base': 'целое число от 16 до 100',
    'number.integer': 'целое число от 16 до 100',
    'number.min': 'минимум 16',
    'number.max': 'максимум 100',
  }),
  age_max: Joi.number().integer().min(16).max(100).messages({
    'number.base': 'целое число от 16 до 100',
    'number.integer': 'целое число от 16 до 100',
    'number.min': 'минимум 16',
    'number.max': 'максимум 100',
  }).when('age_min', {
    is: Joi.exist(),
    then: Joi.number().integer().min(Joi.ref('age_min')).max(100).messages({
      'number.base': 'целое число от 16 до 100',
      'number.integer': 'целое число от 16 до 100',
      'number.min': 'age_max должен быть не меньше age_min',
      'number.max': 'максимум 100',
    }),
  }),
  search: Joi.string().trim().min(2).max(100).messages({
    'string.empty': 'минимум 2 символа',
    'string.base': 'должно быть строкой',
    'string.min': 'минимум 2 символа',
    'string.max': 'максимум 100 символов',
  }),
  sort: Joi.string().valid(...SORT_VALUES).default('name').messages({
    'any.only': 'сортировка только по полям name, age, group_name, course, created_at, email (с префиксом -)',
    'string.base': 'должно быть строкой',
  }),
}).unknown(false).messages({
  'object.unknown': 'неизвестный параметр {{#label}}',
});

const searchQuerySchema = Joi.object({
  q: Joi.string().trim().min(2).max(100).required().messages({
    'any.required': 'обязательное поле',
    'string.empty': 'минимум 2 символа',
    'string.base': 'должно быть строкой',
    'string.min': 'минимум 2 символа',
    'string.max': 'максимум 100 символов',
  }),
}).unknown(false).messages({
  'object.unknown': 'неизвестный параметр {{#label}}',
});

const loginAttemptsQuerySchema = Joi.object({
  limit: Joi.number().integer().min(1).max(100).default(20).messages({
    'number.base': 'должно быть целым числом',
    'number.integer': 'должно быть целым числом',
    'number.min': 'минимум 1',
    'number.max': 'максимум 100',
  }),
}).unknown(false).messages({
  'object.unknown': 'неизвестный параметр {{#label}}',
});

const exportQuerySchema = Joi.object({
  format: Joi.string().valid('csv', 'json').default('csv').messages({
    'any.only': 'формат экспорта только csv или json',
    'string.base': 'должно быть строкой',
  }),
}).unknown(false).messages({
  'object.unknown': 'неизвестный параметр {{#label}}',
});

const importUsersSchema = Joi.object({
  users: Joi.array().items(createUserSchema).min(1).max(500).required().messages({
    'any.required': 'обязательное поле',
    'array.base': 'должно быть массивом пользователей',
    'array.min': 'минимум 1 пользователь',
    'array.max': 'максимум 500 пользователей за один импорт',
  }),
}).unknown(false).messages({
  'object.unknown': 'неизвестное поле {{#label}}',
});

function formatJoiErrors(error) {
  return error.details.map((detail) => ({
    field: detail.path.length > 0 ? detail.path.join('.') : 'body',
    message: detail.message,
  }));
}

function validateJoi(schema, data) {
  const result = schema.validate(data, {
    abortEarly: false,
    convert: true,
    allowUnknown: false,
  });
  if (result.error) {
    throw new ValidationError(formatJoiErrors(result.error));
  }
  return result.value;
}

function assertNoMongoOperators(value, path = '') {
  if (value === null || value === undefined || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoMongoOperators(item, `${path}[${index}]`));
    return;
  }
  if (value instanceof Date) return;
  for (const [key, nested] of Object.entries(value)) {
    const field = path ? `${path}.${key}` : key;
    if (key.startsWith('$') || key.includes('.')) {
      throw new ValidationError([
        {
          field: path || 'body',
          message: 'недопустимый параметр запроса (защита от NoSQL-инъекций)',
        },
      ]);
    }
    assertNoMongoOperators(nested, field);
  }
}

function assertSafe(value, fieldName = 'body') {
  try {
    assertNoMongoOperators(value, '');
  } catch (error) {
    if (error instanceof ValidationError) {
      throw new ValidationError(error.details.map((detail) => ({ ...detail, field: fieldName })));
    }
    throw error;
  }
}

function ensureValid(schema, data, fieldName = 'body') {
  assertSafe(data, fieldName);
  return validateJoi(schema, data);
}

function isAppError(error) {
  return error instanceof AppError;
}

module.exports = {
  ALLOWED_GROUPS,
  ALLOWED_ROLES,
  SORT_VALUES,
  createUserSchema,
  updateUserSchema,
  registerSchema,
  loginSchema,
  refreshSchema,
  listUsersQuerySchema,
  searchQuerySchema,
  loginAttemptsQuerySchema,
  exportQuerySchema,
  importUsersSchema,
  formatJoiErrors,
  validateJoi,
  assertNoMongoOperators,
  ensureValid,
  isAppError,
};
