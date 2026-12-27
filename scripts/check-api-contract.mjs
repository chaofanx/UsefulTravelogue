#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const miniappRoot = path.resolve(__dirname, '..');

function findServerRoot() {
  const candidates = [
    process.env.SERVER_DIR,
    path.resolve(process.cwd(), 'server'),
    path.resolve(process.cwd(), '..', 'server'),
    path.resolve(miniappRoot, '..', 'server'),
    // 兼容 Windows 目录联接：当通过 symlink 运行时回退到逻辑路径
    path.resolve(process.argv[1] || '', '..', '..', '..', 'server'),
  ].filter(Boolean);

  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'app', 'main.py'))) {
      return dir;
    }
  }
  return path.resolve(miniappRoot, '..', 'server');
}

const serverRoot = findServerRoot();

function camelToSnake(str) {
  return str.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
}

function normalizePath(p) {
  const withPrefix = p.startsWith('/api/v1') ? p : `/api/v1${p.startsWith('/') ? p : '/' + p}`;
  return withPrefix
    .replace(/\$\{[^}]+\}/g, '{param}')
    .replace(/\{[^}]+\}/g, '{param}');
}

function loadOpenApiSpec(args) {
  const flagIdx = args.indexOf('--openapi');
  if (flagIdx !== -1) {
    const filePath = args[flagIdx + 1];
    if (!filePath) {
      throw new Error('--openapi 参数缺少文件路径');
    }
    return JSON.parse(fs.readFileSync(path.resolve(process.cwd(), filePath), 'utf8'));
  }

  const pyCode = 'import json; from app.main import app; print(json.dumps(app.openapi(), ensure_ascii=False))';
  const attempts = [
    ['uv', ['run', 'python', '-c', pyCode]],
    ['python', ['-c', pyCode]],
  ];

  for (const [cmd, cmdArgs] of attempts) {
    const res = spawnSync(cmd, cmdArgs, {
      cwd: serverRoot,
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
    });
    if (res.status === 0 && res.stdout.trim()) {
      const lines = res.stdout.trim().split(/\r?\n/);
      return JSON.parse(lines[lines.length - 1]);
    }
  }
  throw new Error(`无法从 ${serverRoot} 导出 OpenAPI spec，请先安装 server 依赖或传入 --openapi <path>`);
}

function resolveSchemaRef(spec, schema) {
  if (!schema) return null;
  if (schema.$ref) {
    const name = schema.$ref.split('/').pop();
    return spec.components?.schemas?.[name] || null;
  }
  return schema;
}

function extractFrontendEndpoints() {
  const apiJs = fs.readFileSync(path.join(miniappRoot, 'utils', 'api.js'), 'utf8');
  const statsJs = fs.readFileSync(path.join(miniappRoot, 'pages', 'book', 'statistics', 'index.js'), 'utf8');

  const endpoints = [];
  const helperToMethod = { get: 'GET', post: 'POST', put: 'PUT', del: 'DELETE' };
  const callRe = /\b(get|post|put|del)\(\s*(['"`])([^'"`]+)\2/g;
  let m;
  while ((m = callRe.exec(apiJs)) !== null) {
    const method = helperToMethod[m[1]];
    const rawPath = m[3];
    endpoints.push({ method, rawPath, normPath: normalizePath(rawPath), source: 'utils/api.js' });
  }

  if (/url:\s*BASE_URL\s*\+\s*['"]\/upload['"]/.test(apiJs)) {
    endpoints.push({ method: 'POST', rawPath: '/upload', normPath: normalizePath('/upload'), source: 'utils/api.js' });
  }

  const dlRe = /url:\s*`\$\{api\.BASE_URL\}([^`]+)`/g;
  while ((m = dlRe.exec(statsJs)) !== null) {
    endpoints.push({
      method: 'GET',
      rawPath: m[1],
      normPath: normalizePath(m[1]),
      source: 'pages/book/statistics/index.js',
    });
  }

  return endpoints;
}

function extractAssertRequiredMap(apiJs) {
  const map = {};
  const re = /assertRequired\(\s*['"](\w+)['"]\s*,\s*\w+\s*,\s*\[([^\]]*)\]\s*\)/g;
  let m;
  while ((m = re.exec(apiJs)) !== null) {
    const fnName = m[1];
    const fields = [...m[2].matchAll(/['"](\w+)['"]/g)].map((x) => camelToSnake(x[1]));
    map[fnName] = fields;
  }
  if (/updateBookAliases\([\s\S]*?memberAliases:\s*memberAliases/.test(apiJs)) {
    map.updateBookAliases = ['member_aliases'];
  }
  return map;
}

function extractCreateBookKeys(apiJs) {
  const m = apiJs.match(/createBook\(book\)\s*\{[\s\S]*?return post\('\/books',\s*\{([\s\S]*?)\}\)/);
  if (!m) return [];
  return [...m[1].matchAll(/(\w+)\s*:/g)].map((x) => camelToSnake(x[1]));
}

function main() {
  const spec = loadOpenApiSpec(process.argv.slice(2));
  const openApiOps = new Map();

  for (const [rawPath, methods] of Object.entries(spec.paths || {})) {
    if (!rawPath.startsWith('/api/v1/')) continue;
    const normPath = normalizePath(rawPath);
    for (const [method, op] of Object.entries(methods)) {
      openApiOps.set(`${method.toUpperCase()} ${normPath}`, { rawPath, op });
    }
  }

  const errors = [];
  const frontendEndpoints = extractFrontendEndpoints();

  for (const ep of frontendEndpoints) {
    const key = `${ep.method} ${ep.normPath}`;
    if (!openApiOps.has(key)) {
      errors.push(`前端调用了后端 OpenAPI 不存在的接口: ${ep.method} ${ep.rawPath} (${ep.source})`);
    }
  }

  const apiJs = fs.readFileSync(path.join(miniappRoot, 'utils', 'api.js'), 'utf8');
  const assertMap = extractAssertRequiredMap(apiJs);

  const methodChecks = [
    { fn: 'createBook', opKey: 'POST /api/v1/books' },
    { fn: 'createBill', opKey: 'POST /api/v1/books/{param}/bills' },
    { fn: 'parseBillText', opKey: 'POST /api/v1/books/{param}/bills/parse-text' },
    { fn: 'parseBillReceipt', opKey: 'POST /api/v1/books/{param}/bills/parse-receipt' },
    { fn: 'createSchedule', opKey: 'POST /api/v1/books/{param}/schedules' },
    { fn: 'addMember', opKey: 'POST /api/v1/books/{param}/members' },
    { fn: 'joinBook', opKey: 'POST /api/v1/books/{param}/join' },
    { fn: 'updateBookAliases', opKey: 'PUT /api/v1/books/{param}/aliases' },
    { fn: 'createSettlementRecord', opKey: 'POST /api/v1/books/{param}/settlements/records' },
    { fn: 'createPoolContribution', opKey: 'POST /api/v1/books/{param}/pool' },
    { fn: 'createPackingItem', opKey: 'POST /api/v1/books/{param}/packing' },
    { fn: 'submitFeedback', opKey: 'POST /api/v1/feedback' },
  ];

  for (const { fn, opKey } of methodChecks) {
    const entry = openApiOps.get(opKey);
    if (!entry) {
      errors.push(`OpenAPI 中缺少契约检查目标接口: ${opKey}`);
      continue;
    }
    const bodySchemaRef = entry.op.requestBody?.content?.['application/json']?.schema;
    const bodySchema = resolveSchemaRef(spec, bodySchemaRef);
    const requiredFields = bodySchema?.required || [];
    const asserted = new Set(assertMap[fn] || []);

    for (const reqField of requiredFields) {
      if (!asserted.has(reqField)) {
        errors.push(`api.${fn} 未在 assertRequired 中校验后端必填字段: ${reqField} (${opKey})`);
      }
    }
  }

  const createBookEntry = openApiOps.get('POST /api/v1/books');
  if (createBookEntry) {
    const bodySchema = resolveSchemaRef(
      spec,
      createBookEntry.op.requestBody?.content?.['application/json']?.schema
    );
    const requiredFields = bodySchema?.required || [];
    const sentKeys = new Set(extractCreateBookKeys(apiJs));
    for (const reqField of requiredFields) {
      if (!sentKeys.has(reqField)) {
        errors.push(`api.createBook 请求体未传递后端必填字段: ${reqField}`);
      }
    }
  }

  if (errors.length > 0) {
    console.error('API 契约校验失败:');
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `API 契约校验通过: 已核对 ${frontendEndpoints.length} 个前端接口调用及 ${methodChecks.length} 个写入接口必填字段。`
  );
}

main();
