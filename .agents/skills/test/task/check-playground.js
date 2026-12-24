import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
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
const openHint = 'Use other installed guides and schemas only for gaps';
const isolatedHint = 'Use only the drawing capabilities, guides and schemas listed above';

/** @param {string} config */
function readAllow(config) {
  const { isolation } = JSON.parse(readFileSync(config, 'utf8'));
  /** @type {string[]} */
  const allow = isolation?.allow;
  assert(
    Array.isArray(allow) && allow.includes('core') && new Set(allow).size === allow.length,
    'Expected unique isolation.allow including core',
  );
  return allow;
}

/** 扫描 node_modules（含 .pnpm 嵌套）下所有 @retikz/<pkg> 目录。 */
function findRetikzPackages() {
  /** @type {Array<{ name: string; dir: string }>} */
  const found = [];
  const top = join(cwd, 'node_modules', '@retikz');
  if (existsSync(top)) {
    for (const name of readdirSync(top)) {
      const dir = join(top, name);
      if (lstatSync(dir).isDirectory()) found.push({ name, dir });
    }
  }
  const pnpmDir = join(cwd, 'node_modules', '.pnpm');
  if (existsSync(pnpmDir)) {
    for (const store of readdirSync(pnpmDir)) {
      const nested = join(pnpmDir, store, 'node_modules', '@retikz');
      if (!existsSync(nested)) continue;
      for (const name of readdirSync(nested)) {
        const dir = join(nested, name);
        if (lstatSync(dir).isDirectory()) found.push({ name, dir });
      }
    }
  }
  return found;
}

/** 投影测评项目的入口与命令索引，并从环境物理移除非允许包的 Skill。
 * @param {string} config
 * @param {boolean} apply
 */
function projectGuides(config, apply) {
  const allow = readAllow(config);
  const guide = readFileSync(join(source, 'SKILL.md'), 'utf8');
  const reference = readFileSync(join(source, 'references/packages.md'), 'utf8');
  const routes = [...guide.matchAll(/^- `([\w-]+)`: .+$/gm)].map(m => m[1]);
  const sections = reference.split(/(?=^## )/m);
  const owners = sections.map(section => /^## `([\w-]+)` /.exec(section)?.[1]);
  assert.deepEqual(new Set(routes), new Set(owners.filter(Boolean)), 'Check CLI guide and package index');
  for (const name of allow) assert(owners.includes(name) && typeof name === 'string', 'Unknown route: ' + name);

  if (apply) {
    assert(guide.includes(openHint), 'Expected unfiltered CLI guide when registering isolation');
    const main = guide
      .replace(/^- `([\w-]+)`: .+\r?\n/gm, (line, name) => (allow.includes(name) ? line : ''))
      .replace(openHint, isolatedHint);
    let commands = sections.filter((_, i) => !owners[i] || allow.includes(owners[i])).join('');
    if (!allow.includes('tex')) commands = commands.replace(' (add `--tex` for formulas)', '');
    return {
      allow,
      files: new Map([
        ['SKILL.md', main],
        ['references/packages.md', commands],
      ]),
    };
  }

  // 无 --register 复检：安装版与注册版入口均须已裁剪为严格 allow 集合。
  assert(!guide.includes(openHint) && guide.includes(isolatedHint), 'CLI guide is not isolated');
  assert.deepEqual(new Set(routes), new Set(allow), 'Unexpected routes in isolated CLI guide');
  if (!allow.includes('tex')) assert(!reference.includes('add `--tex` for formulas'), 'Unfiltered tex command hint');
  return {
    allow,
    files: new Map([
      ['SKILL.md', guide],
      ['references/packages.md', reference],
    ]),
  };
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
const projection = values.isolation ? projectGuides(values.isolation, Boolean(values.register)) : undefined;
if (cli) {
  assert(lstatSync('node_modules').isDirectory());
  if (values.register && projection) {
    assert(!readdirSync('.').includes('.agents'), 'Expected a fresh project');
    mkdirSync(join(entry, 'references'), { recursive: true });
    for (const [name, body] of projection.files) {
      writeFileSync(join(entry, name), body, { encoding: 'utf8', flag: 'wx' });
      writeFileSync(join(source, name), body, { encoding: 'utf8' });
    }
    // 环境级隔离：物理移除非允许包的随包 skills 与未允许可选包（如 @retikz/tex）。
    for (const { name, dir } of findRetikzPackages()) {
      if (name === 'cli' || projection.allow.includes(name)) continue;
      if (name === 'tex') {
        rmSync(dir, { recursive: true, force: true });
        continue;
      }
      const skillsDir = join(dir, 'skills');
      if (existsSync(skillsDir)) rmSync(skillsDir, { recursive: true, force: true });
    }
  }
  if (projection) {
    for (const { name, dir } of findRetikzPackages()) {
      if (name === 'cli' || projection.allow.includes(name)) continue;
      assert(name !== 'tex', 'Denied optional package @retikz/tex still installed: ' + dir);
      assert(!existsSync(join(dir, 'skills')), 'Denied package skills still present: ' + join(dir, 'skills'));
    }
    for (const name of projection.allow) {
      const skillFile = join(cwd, 'node_modules', '@retikz', name, 'skills', 'retikz-' + name, 'SKILL.md');
      assert(existsSync(skillFile), 'Allowed package skill missing: ' + skillFile);
    }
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
