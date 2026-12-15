'use strict';

const { round } = require('../../lib/common');

class CacheService {
  constructor({ ttlMs = 60000, now = () => Date.now() } = {}) {
    this.ttlMs = ttlMs;
    this.now = now;
    this.store = new Map();
    this.hits = 0;
    this.misses = 0;
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (entry.expiresAt <= this.now()) {
      this.store.delete(key);
      this.misses += 1;
      return undefined;
    }
    this.hits += 1;
    return entry.value;
  }

  set(key, value) {
    this.store.set(key, {
      value,
      expiresAt: this.now() + this.ttlMs,
      createdAt: this.now(),
    });
    return value;
  }

  delete(key) {
    return this.store.delete(key);
  }

  invalidateAll() {
    this.store.clear();
  }

  cleanup() {
    const now = this.now();
    for (const [key, entry] of this.store.entries()) {
      if (entry.expiresAt <= now) this.store.delete(key);
    }
  }

  stats() {
    this.cleanup();
    const total = this.hits + this.misses;
    return {
      hits: this.hits,
      misses: this.misses,
      size: this.store.size,
      ttlSeconds: Math.round(this.ttlMs / 1000),
      hitRate: total === 0 ? 0 : round(this.hits / total, 2),
    };
  }
}

module.exports = { CacheService };
