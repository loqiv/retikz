import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { SceneReconciler } from '../../../../packages/kernel/reconciler/src/index.ts';
import { measure } from './check-ir-share.js';

/** @param {string} file */
const read = file => readFileSync(file, 'utf8');
/** @param {string} file */
const json = file => JSON.parse(read(file));
/** @param {string} file */
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');

/** 只计作答命令对指南的读取，不把搜索结果里的文件名或内部加载算作采用。
 * @param {string} eventsFile
 */
function readTrace(eventsFile) {
  const events = read(eventsFile)
    .trim()
    .split(/\r?\n/)
    .map(line => JSON.parse(line));
  assert(events.at(-1)?.type === 'turn.completed', 'Incomplete turn');
  const guides = new Set();
  const receipts = [];
  const imports = new Set();
  const reader =
    /\b(?:get-content|gc|cat|type|readalltext|readfile(?:sync)?|select-string|more|head|tail|less|rg(?!\s+--files))\b/i;
  for (const { type, item } of events) {
    if (type !== 'item.completed' || item.type !== 'command_execution') continue;
    const command = item.command.replaceAll('\\', '/').replaceAll('//', '/');
    for (const [, pkg] of command.matchAll(/(?:from\s*|(?:import|require)\s*\(?\s*)['"]@retikz\/([\w-]+)/gi))
      imports.add(pkg);
    for (const part of command.split(/[;\n]/)) {
      if (!reader.test(part)) continue;
      assert(!/@retikz\/cli\/skills\/retikz\//i.test(part), 'Unfiltered CLI guide read');
      for (const [, pkg] of part.matchAll(/skills\/retikz(?:-([\w-]+))?\//gi)) guides.add(pkg?.toLowerCase() ?? 'cli');
    }
    for (const [, name] of item.aggregated_output.matchAll(/^name:\s*retikz-([\w-]+)\s*$/gm)) guides.add(name);
    for (const [, action] of item.aggregated_output.matchAll(
      /"receiptVersion":\d+,"command":"(schema|render|validate)"/g,
    ))
      receipts.push(action);
  }
  assert(guides.has('cli'), 'Missing registered entry read');
  return { guides: [...guides], imports: [...imports], receipts };
}

/** @param {string} dir @param {string[]} outputs */
function audit(dir, outputs) {
  assert(dir && outputs.length, 'Usage: check-isolation.js <sample-dir> <delivered file> ...');
  const { cwd, mode, isolation } = json(join(dir, 'search.json'));
  const { allow } = isolation;
  assert(mode === 'cli' && Array.isArray(allow) && allow.includes('core'));
  const { guides, imports, receipts } = readTrace(join(dir, 'events.jsonl'));
  const used = new Set([...guides, ...imports].filter(name => name !== 'cli'));
  const queries = [];
  const calls = join(dir, 'calls');
  const remaining = new Map(outputs.map(file => [resolve(cwd, file), hash(resolve(cwd, file))]));
  const inputs = [];
  for (const file of readdirSync(calls)
    .filter(name => name.endsWith('.json'))
    .sort()) {
    const { args, code, sha, outputs: artifacts } = json(join(calls, file));
    const [action, owner] = args.filter((/** @type {string} */ arg) => arg !== '--json');
    const receipt = receipts.indexOf(action);
    if (receipt !== -1) receipts.splice(receipt, 1);
    if (action === 'schema' && owner && !owner.startsWith('-')) {
      queries.push(owner);
      used.add(owner);
    }
    if (args.includes('--tex')) used.add('tex');
    if (!['render', 'validate'].includes(action) || args.includes('--help')) continue;
    const path = join(calls, file.slice(0, -5) + '.ir');
    assert(sha && hash(path) === sha, 'Missing or changed IR: ' + file);
    const scene = json(path);
    const { bytesByOwner } = measure(scene, 'core');
    for (const [pkg, n] of Object.entries(bytesByOwner)) if (n > 0) used.add(pkg);
    const delivered = [];
    if (action === 'render' && code === 0) {
      for (const artifact of artifacts) {
        const dest = resolve(cwd, artifact.path);
        if (remaining.has(dest) && remaining.get(dest) === artifact.sha) {
          delivered.push(dest);
          remaining.delete(dest);
        }
      }
    }
    inputs.push({ path, code, bytesByOwner, delivered });
  }
  const denied = [...used].filter(name => !allow.includes(name));
  const result = { allow, guides, imports, queries, inputs, denied };
  if (denied.length) return { ...result, status: 'fail' };
  assert(!receipts.length, 'Missing CLI call records: ' + receipts.join(', '));
  assert(!remaining.size, 'No matching successful render: ' + [...remaining.keys()].join(', '));
  if (allow.length === 1) {
    for (const input of inputs.filter(i => i.delivered.length)) {
      // 不注入 CLI 注册的任何领域 provider 或 TeX lowerer。
      const session = new SceneReconciler();
      try {
        session.mount(json(input.path));
      } catch (error) {
        return { ...result, status: 'fail', coreCompile: String(error) };
      } finally {
        session.dispose();
      }
    }
    return { ...result, status: 'pass', coreCompile: 'pass' };
  }
  return { ...result, status: 'pass' };
}

try {
  const result = audit(process.argv[2], process.argv.slice(3));
  console.log(JSON.stringify(result));
  if (result.status !== 'pass') process.exitCode = 1;
} catch (error) {
  console.log(JSON.stringify({ status: 'unknown', error: String(error) }));
  process.exitCode = 2;
}
