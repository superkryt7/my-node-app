'use strict';

const { getAppConfig, getMongoConfig, getClientOptions, envInt, envPath } = require('../../lib/config');

const config = getAppConfig();

module.exports = {
  ...config,
  getConfig: getAppConfig,
  getMongoConfig,
  getClientOptions,
  envInt,
  envPath,
};
