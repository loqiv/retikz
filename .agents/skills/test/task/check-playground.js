import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const [mode, ...inputs] = process.argv.slice(2);
assert(mode === 'cli' || mode === 'svg', 'Usage: node check-playground.js <cli|svg> [input ...]');
const cli = mode === 'cli';
const cwd = process.cwd();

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
if (cli) {
  const source = 'node_modules/@retikz/cli/skills/retikz';
  assert(lstatSync('node_modules').isDirectory());
  for (const file of readdirSync(source, { recursive: true, encoding: 'utf8' })) {
    const installed = join(source, file);
    if (!lstatSync(installed).isFile()) continue;
    const registered = local(join('.agents/skills/retikz', file));
    assert(readFileSync(installed).equals(readFileSync(registered)), registered);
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
console.log(JSON.stringify({ mode, cwd, status, visible, hidden, project }));
