'use strict';

const { GROUP } = require('../../lib/common');

function createMonitoringController({ cache, metrics }) {
  return {
    cacheStats: async (ctx) => {
      ctx.body = cache.stats();
    },

    metrics: async (ctx) => {
      ctx.body = metrics.getMetrics(cache.stats());
    },

    health: async (ctx) => {
      ctx.body = {
        status: 'ok',
        group: GROUP,
        service: 'lab22-mysql-api',
      };
    },
  };
}

module.exports = { createMonitoringController };
