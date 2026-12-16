'use strict';

function createStudentController({ studentService, cache }) {
  function invalidateCache() {
    if (cache) cache.invalidateAll();
  }

  return {
    list: async (ctx) => {
      ctx.body = await studentService.list(ctx.query);
    },

    getById: async (ctx) => {
      ctx.body = { data: await studentService.getById(ctx.params.id) };
    },

    create: async (ctx) => {
      const student = await studentService.create(ctx.request.body);
      invalidateCache();
      ctx.status = 201;
      ctx.body = { data: student };
    },

    update: async (ctx) => {
      const student = await studentService.update(ctx.params.id, ctx.request.body);
      invalidateCache();
      ctx.body = { data: student };
    },

    delete: async (ctx) => {
      const result = await studentService.delete(ctx.params.id);
      invalidateCache();
      ctx.body = { message: 'Студент удалён', ...result };
    },

    batch: async (ctx) => {
      const result = await studentService.createBatch(ctx.request.body);
      invalidateCache();
      ctx.status = 201;
      ctx.body = result;
    },

    stats: async (ctx) => {
      ctx.body = await studentService.stats();
    },

    search: async (ctx) => {
      ctx.body = await studentService.search(ctx.query.q);
    },
  };
}

module.exports = { createStudentController };
