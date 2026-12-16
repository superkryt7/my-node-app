'use strict';

function createGroupController({ groupService, cache }) {
  function invalidateCache() {
    if (cache) cache.invalidateAll();
  }

  return {
    list: async (ctx) => {
      const groups = await groupService.list();
      ctx.body = { data: groups, total: groups.length };
    },

    create: async (ctx) => {
      const group = await groupService.create(ctx.request.body);
      invalidateCache();
      ctx.status = 201;
      ctx.body = { data: group };
    },

    getStudents: async (ctx) => {
      ctx.body = await groupService.getStudents(ctx.params.id, ctx.query);
    },
  };
}

module.exports = { createGroupController };
