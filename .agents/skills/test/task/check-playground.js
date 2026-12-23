import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';

const {
  values,
  positionals: [mode, ...inputs],
} = parseArgs({
  options: { isolation: { type: 'string' }, register: { type: 'boolean' } },
  allowPositionals: true,
});
assert(
  mode === 'cli' || mode === 'svg',
  'Usage: node check-playground.js <cli|svg> [--isolation config.json [--register]] [input ...]',
);
const cli = mode === 'cli';
const cwd = process.cwd();
assert(values.isolation === undefined || (cli && values.isolation), 'Isolation requires CLI and a config');
assert(!values.register || values.isolation, 'Only register a fresh isolated entry');
const source = 'node_modules/@retikz/cli/skills/retikz';
const entry = '.agents/skills/retikz';

/** 只投影测评项目的入口与命令索引，不改安装包。路由格式变化时拒绝派遣。
 * @param {string} config
 */
function projectGuides(config) {
  const { isolation } = JSON.parse(readFileSync(config, 'utf8'));
  /** @type {string[]} */
  const allow = isolation?.allow;
  assert(
    Array.isArray(allow) && allow.includes('core') && new Set(allow).size === allow.length,
    'Expected unique isolation.allow including core',
  );
  const guide = readFileSync(join(source, 'SKILL.md'), 'utf8');
  const reference = readFileSync(join(source, 'references/packages.md'), 'utf8');
  const routes = [...guide.matchAll(/^- `([\w-]+)`: .+$/gm)];
  const sections = reference.split(/(?=^## )/m);
  const owners = sections.map(section => /^## `([\w-]+)` /.exec(section)?.[1]);
  assert.deepEqual(
    new Set(routes.map(m => m[1])),
    new Set(owners.filter(Boolean)),
    'Check CLI guide and package index',
  );
  for (const name of allow) assert(owners.includes(name) && typeof name === 'string', 'Unknown route: ' + name);
  assert(guide.includes('Use other installed guides and schemas only for gaps'));
  const main = guide
    .replace(/^- `([\w-]+)`: .+\r?\n/gm, (line, name) => (allow.includes(name) ? line : ''))
    .replace(
      'Use other installed guides and schemas only for gaps',
      'Use only the drawing capabilities, guides and schemas listed above',
    );
  let commands = sections.filter((_, i) => !owners[i] || allow.includes(owners[i])).join('');
  if (!allow.includes('tex')) commands = commands.replace(' (add `--tex` for formulas)', '');
  const files = new Map([
    ['SKILL.md', main],
    ['references/packages.md', commands],
  ]);
  return { allow, files };
}

/** @param {string} file */
const local = file => relative(cwd, resolve(file)).split(sep).join('/');
/** @param {string} bin @param {string[]} args */
const run = (bin, ...args) => execFileSync(bin, args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }).trimEnd();
/** @param {string[]} args */
const list = (...args) =>
  run('rg', '--files', '-0', ...args)
    .split('\0')
    .filter(Boolean)
    .map(local)
    .sort();

assert(lstatSync('.git').isDirectory(), 'Expected an independent Git project');
assert.equal(realpathSync(run('git', 'rev-parse', '--show-toplevel')), realpathSync(cwd));
assert.equal(run('git', 'config', '--local', '--get', 'core.excludesFile'), '.git/info/exclude');
assert.deepEqual(readFileSync('.gitignore', 'utf8').trim().split(/\r?\n/).sort(), ['/.git/', 'node_modules/']);
run('git', 'check-ignore', '--no-index', '-q', 'node_modules/example');
const status = run('git', 'status', '--porcelain', '--untracked-files=all');
assert(
  status.split(/\r?\n/).every(line => !line || line.startsWith('?? ')),
  'Changed or staged project files',
);

const expected = ['.gitignore', 'package.json'];
for (const input of inputs) {
  const file = local(input);
  assert(!/^(?:\.\.|\.git|node_modules|\.agents)(?:\/|$)/i.test(file) && file === input.split(sep).join('/'), input);
  assert(lstatSync(file).isFile(), input);
  expected.push(file);
}
const projection = values.isolation ? projectGuides(values.isolation) : undefined;
if (cli) {
  assert(lstatSync('node_modules').isDirectory());
  if (values.register && projection) {
    assert(!readdirSync('.').includes('.agents'), 'Expected a fresh project');
    mkdirSync(join(entry, 'references'), { recursive: true });
    for (const [name, body] of projection.files)
      writeFileSync(join(entry, name), body, { encoding: 'utf8', flag: 'wx' });
  }
  for (const file of readdirSync(source, { recursive: true, encoding: 'utf8' })) {
    const installed = join(source, file);
    if (!lstatSync(installed).isFile()) continue;
    const registered = local(join(entry, file));
    const body = projection?.files.get(file.split(sep).join('/'));
    if (projection) assert(body, 'Review new CLI asset: ' + file);
    assert(
      lstatSync(registered).isFile() &&
        (body ? Buffer.from(body) : readFileSync(installed)).equals(readFileSync(registered)),
      registered,
    );
    expected.push(registered);
  }
  assert(expected.includes('.agents/skills/retikz/SKILL.md'));
}
const roots = new Set(['.git', ...expected.map(file => file.split('/')[0])]);
if (cli) roots.add('node_modules');
assert.deepEqual(readdirSync('.').sort(), [...roots].sort());

const visible = list();
const hidden = list('--hidden');
const project = list('--hidden', '-g', '!**/.git/**');
assert.deepEqual(visible, expected.filter(file => !file.split('/').some(part => part.startsWith('.'))).sort());
assert.deepEqual(hidden, expected.sort());
assert.deepEqual(project, hidden);
console.log(
  JSON.stringify({ mode, cwd, status, visible, hidden, project, isolation: projection && { allow: projection.allow } }),
);
