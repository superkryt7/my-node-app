'use strict';

const { getAppConfig, getDbConfig, envInt, envPath } = require('../../lib/config');

const config = getAppConfig();

module.exports = {
  ...config,
  getConfig: getAppConfig,
  getDbConfig,
  envInt,
  envPath,
};
