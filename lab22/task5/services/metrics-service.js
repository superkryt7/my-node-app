'use strict';

const { round } = require('../../lib/common');

class MetricsService {
  constructor() {
    this.queries = 0;
    this.errors = 0;
    this.totalTimeMs = 0;
  }

  recordQuery(durationMs, isError = false) {
    this.queries += 1;
    this.totalTimeMs += durationMs;
    if (isError) this.errors += 1;
  }

  getMetrics(cacheStats = { hitRate: 0 }) {
    return {
      queries: this.queries,
      avgTime: this.queries === 0 ? 0 : round(this.totalTimeMs / this.queries, 2),
      errors: this.errors,
      cacheHitRate: cacheStats.hitRate || 0,
    };
  }
}

module.exports = { MetricsService };
