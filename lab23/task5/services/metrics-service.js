'use strict';

const { round } = require('../../lib/common');

class MetricsService {
  constructor() {
    this.operations = 0;
    this.errors = 0;
    this.totalTimeMs = 0;
    this.requests = 0;
    this.requestTimeMs = 0;
    this.httpErrors = 0;
    this.byOperation = {};
    this.startedAt = Date.now();
  }

  recordQuery(operation, durationMs, isError = false) {
    this.operations += 1;
    this.totalTimeMs += durationMs;
    if (isError) this.errors += 1;
    const entry = this.byOperation[operation] || { count: 0, timeMs: 0 };
    entry.count += 1;
    entry.timeMs += durationMs;
    this.byOperation[operation] = entry;
  }

  recordRequest(durationMs, statusCode) {
    this.requests += 1;
    this.requestTimeMs += durationMs;
    if (statusCode >= 400) this.httpErrors += 1;
  }

  getMetrics(cacheStats = { hitRate: 0 }) {
    const byOperation = {};
    for (const [name, entry] of Object.entries(this.byOperation)) {
      byOperation[name] = {
        count: entry.count,
        avgTime: entry.count === 0 ? 0 : round(entry.timeMs / entry.count, 2),
      };
    }
    return {
      operations: this.operations,
      avgOperationTime: this.operations === 0 ? 0 : round(this.totalTimeMs / this.operations, 2),
      errors: this.errors,
      httpErrors: this.httpErrors,
      requests: this.requests,
      avgResponseTime: this.requests === 0 ? 0 : round(this.requestTimeMs / this.requests, 2),
      cacheHitRate: cacheStats.hitRate || 0,
      uptimeSeconds: Math.round((Date.now() - this.startedAt) / 1000),
      byOperation,
    };
  }
}

module.exports = { MetricsService };
