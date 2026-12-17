'use strict';

const fs = require('fs');
const path = require('path');
const { getSwaggerSpec } = require('../src/docs/swagger');

function generateOpenApi(outputPath = path.resolve(__dirname, '../docs/openapi.json')) {
  const spec = getSwaggerSpec();
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify(spec, null, 2)}\n`, 'utf8');
  return { outputPath, spec };
}

if (require.main === module) {
  try {
    const { outputPath, spec } = generateOpenApi();
    const paths = Object.keys(spec.paths || {});
    const operations = paths.reduce((count, route) => count + Object.keys(spec.paths[route]).length, 0);
    console.log(`[SWAGGER] Спецификация OpenAPI ${spec.openapi} сохранена: ${outputPath}`);
    console.log(`[SWAGGER] Info: ${spec.info.title} v${spec.info.version}`);
    console.log(`[SWAGGER] Путей: ${paths.length}, операций: ${operations}, схем: ${Object.keys(spec.components.schemas).length}`);
    for (const route of paths) {
      console.log(`[SWAGGER]   ${Object.keys(spec.paths[route]).map((method) => method.toUpperCase()).join(', ')} ${route}`);
    }
  } catch (error) {
    console.error('[SWAGGER] Ошибка генерации:', error.message);
    process.exit(1);
  }
}

module.exports = {
  generateOpenApi,
};
