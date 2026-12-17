'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const uriFile = path.join(os.tmpdir(), 'lab24-jest-mongo-uri.json');

module.exports = async () => {
  if (globalThis.__LAB24_REPLSET__) {
    try {
      await globalThis.__LAB24_REPLSET__.stop();
    } catch (error) {
      // ignore memory server stop errors
    }
  }
  try {
    fs.unlinkSync(uriFile);
  } catch (error) {
    // ignore
  }
  try {
    fs.rmSync(path.join(os.tmpdir(), 'lab24-test-uploads'), { recursive: true, force: true });
  } catch (error) {
    // ignore
  }
};
