/**
 * Joi-схемы и валидация входных данных (задания 2, 4, 5).
 */

const Joi = require('joi');
const HttpError = require('./http-error');
const { isValidIsbn } = require('../data/books');

const currentYear = new Date().getFullYear();

const isbnSchema = Joi.string()
  .trim()
  .length(13)
  .pattern(/^\d{13}$/)
  .custom((value, helpers) => {
    if (!isValidIsbn(value)) {
      return helpers.error('isbn.checksum');
    }

    return value;
  }, 'Проверка контрольной цифры ISBN-13')
  .messages({
    'string.length': 'ISBN должен содержать 13 цифр',
    'string.pattern.base': 'ISBN должен состоять только из цифр',
    'isbn.checksum': 'ISBN не прошёл проверку контрольной цифры',
  });

const titleSchema = Joi.string().trim().min(1).max(200).messages({
  'string.empty': 'Название книги не должно быть пустым',
  'string.min': 'Название книги не должно быть пустым',
  'string.max': 'Название книги не должно быть длиннее 200 символов',
  'any.required': 'Поле "title" обязательно',
});

const authorSchema = Joi.string().trim().min(1).max(120).messages({
  'string.empty': 'Автор не должен быть пустым',
  'string.min': 'Автор не должен быть пустым',
  'string.max': 'Автор не должен быть длиннее 120 символов',
  'any.required': 'Поле "author" обязательно',
});

const yearSchema = Joi.number()
  .integer()
  .min(1000)
  .max(currentYear)
  .messages({
    'number.base': 'Год издания должен быть числом',
    'number.integer': 'Год издания должен быть целым числом',
    'number.min': 'Год издания должен быть не раньше 1000',
    'number.max': `Год издания не может быть больше ${currentYear}`,
    'any.required': 'Поле "year" обязательно',
  });

const genreSchema = Joi.string().trim().min(1).max(60).messages({
  'string.empty': 'Жанр не должен быть пустым',
  'string.max': 'Жанр не должен быть длиннее 60 символов',
});

const copiesSchema = Joi.number()
  .integer()
  .min(1)
  .max(100)
  .messages({
    'number.base': 'Количество экземпляров должно быть числом',
    'number.integer': 'Количество экземпляров должно быть целым числом',
    'number.min': 'Количество экземпляров должно быть не меньше 1',
    'number.max': 'Количество экземпляров не может быть больше 100',
  });

const availableCopiesSchema = Joi.number()
  .integer()
  .min(0)
  .max(100)
  .messages({
    'number.base': 'Количество доступных экземпляров должно быть числом',
    'number.integer': 'Количество доступных экземпляров должно быть целым числом',
    'number.min': 'Количество доступных экземпляров не может быть отрицательным',
    'number.max': 'Количество доступных экземпляров не может быть больше 100',
  });

const bookCreateSchema = Joi.object({
  title: titleSchema.required(),
  author: authorSchema.required(),
  year: yearSchema.required(),
  genre: genreSchema.default('не указан'),
  isbn: isbnSchema.optional(),
  copies: copiesSchema.default(1),
  availableCopies: availableCopiesSchema.optional(),
  available: Joi.boolean().optional(),
})
  .custom((value, helpers) => {
    if (
      value.availableCopies !== undefined &&
      value.copies !== undefined &&
      value.availableCopies > value.copies
    ) {
      return helpers.error('book.availableCopies');
    }

    return value;
  }, 'Проверка количества доступных экземпляров')
  .messages({
    'book.availableCopies':
      'Количество доступных экземпляров не может превышать общее количество',
  });

const bookUpdateSchema = Joi.object({
  title: titleSchema,
  author: authorSchema,
  year: yearSchema,
  genre: genreSchema,
  isbn: isbnSchema,
  copies: copiesSchema,
  availableCopies: availableCopiesSchema,
  available: Joi.boolean(),
})
  .min(1)
  .messages({
    'object.min': 'Нужно передать хотя бы одно поле для обновления',
  });

const reviewSchema = Joi.object({
  user: Joi.string().trim().min(1).max(120).optional(),
  rating: Joi.number().integer().min(1).max(5).required().messages({
    'number.base': 'Рейтинг должен быть числом',
    'number.integer': 'Рейтинг должен быть целым числом',
    'number.min': 'Рейтинг должен быть от 1 до 5',
    'number.max': 'Рейтинг должен быть от 1 до 5',
    'any.required': 'Поле "rating" обязательно',
  }),
  comment: Joi.string().trim().max(1000).allow('').optional(),
});

const registerSchema = Joi.object({
  email: Joi.string().trim().email({ tlds: { allow: false } }).required().messages({
    'string.email': 'Некорректный email',
    'any.required': 'Поле "email" обязательно',
  }),
  password: Joi.string().min(6).max(72).required().messages({
    'string.min': 'Пароль должен содержать не менее 6 символов',
    'string.max': 'Пароль должен содержать не более 72 символов',
    'any.required': 'Поле "password" обязательно',
  }),
  name: Joi.string().trim().min(2).max(100).required().messages({
    'string.min': 'Имя должно содержать не менее 2 символов',
    'string.max': 'Имя должно содержать не более 100 символов',
    'any.required': 'Поле "name" обязательно',
  }),
});

const loginSchema = Joi.object({
  email: Joi.string().trim().email({ tlds: { allow: false } }).required().messages({
    'string.email': 'Некорректный email',
    'any.required': 'Поле "email" обязательно',
  }),
  password: Joi.string().required().messages({
    'any.required': 'Поле "password" обязательно',
  }),
});

/**
 * Валидирует данные по схеме и выбрасывает HttpError 400.
 * @param {Joi.Schema} schema
 * @param {*} payload
 * @returns {*}
 */
function validate(schema, payload) {
  const { error, value } = schema.validate(payload, {
    abortEarly: false,
    stripUnknown: true,
    convert: true,
  });

  if (error) {
    throw new HttpError(
      400,
      'Ошибка валидации данных',
      error.details.map((detail) => detail.message)
    );
  }

  return value;
}

module.exports = {
  bookCreateSchema,
  bookUpdateSchema,
  reviewSchema,
  registerSchema,
  loginSchema,
  validate,
};
