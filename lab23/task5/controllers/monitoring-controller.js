'use strict';

function createMonitoringController({ cache, metrics, config }) {
  return {
    health: async (ctx) => {
      ctx.body = {
        status: 'ok',
        service: 'lab23-mongodb-api',
        group: config.group,
        database: config.mongo.database,
        mongo: 'connected',
        replicaSet: config.mongo.replicaSet,
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      };
    },

    metrics: async (ctx) => {
      ctx.body = metrics.getMetrics(cache.stats());
    },

    cacheStats: async (ctx) => {
      ctx.body = cache.stats();
    },
  };
}

module.exports = { createMonitoringController };
