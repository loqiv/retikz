import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ALLOWED_EMOJIS = ['🚧', '✨', '🐛', '♻️', '🚚', '🔥', '📝', '📐', '🔧', '📦', '🔖', '✅', '⏱️', '⚡', '💬'];
const REFS_KEYS = ['module', 'packages', 'version', 'adr'];
const MAX_FILES = 50;
const MAX_PACKAGES = 2;

const AUTO_GENERATED_HEADER = /^(?:Merge |Revert "|fixup! |squash! |amend! )/;
const HEADER_REST_PATTERN = /^ ([a-z][a-z0-9-]*): (.*\S.*)$/;
const SEMVER_PATTERN = /\bv?\d+\.\d+\.\d+(?:-[0-9a-z.-]+)?\b/i;
const ADR_IN_SUBJECT_PATTERN = /\bADR-\d+\b|按\s*ADR\s*实现/i;
const MODEL_ID_PATTERN = /^[a-z]+-[a-z]?\d+(?:\.\d+)?(?:-[a-z]+)?$/;
const AI_CO_AUTHOR_PATTERN = /^Co-Authored-By:.*\b(?:gpt|gemini)\b/i;

/** @param {string} raw Git 提交消息原文 */
const stripGitComments = raw => {
  const lines = [];
  for (const line of raw.replace(/\r\n?/g, '\n').split('\n')) {
    if (line.startsWith('# ------------------------ >8 ------------------------')) break;
    if (!line.startsWith('#')) lines.push(line);
  }
  while (lines.at(-1)?.trim() === '') lines.pop();
  return lines;
};

/** @param {string} raw Refs 字段值 */
const validateRefs = raw => {
  const trimmed = raw.trim();
  if (!trimmed) return ['Refs: 为空时请省略整行。'];

  const errors = [];
  let prev = -1;
  for (const part of trimmed.split(';')) {
    const match = /^([a-z]+)\s*=\s*(.+)$/.exec(part.trim());
    if (!match) {
      errors.push(`Refs: "${part.trim()}" 格式应为 key=value（分号分隔）。`);
      continue;
    }
    const [, key, value] = match;
    const order = REFS_KEYS.indexOf(key);
    if (order === -1) {
      errors.push(`Refs: 未知字段 "${key}"，仅允许 ${REFS_KEYS.join(' / ')}。`);
    } else if (order <= prev) {
      errors.push(`Refs: 字段 "${key}" 重复或顺序错误，须按 ${REFS_KEYS.join(' -> ')} 排列。`);
    } else {
      prev = order;
    }
    if (/^(?:none|n\/a|-|无)$/i.test(value.trim())) {
      errors.push(`Refs: "${key}" 无内容时请直接省略，不使用占位值。`);
    }
  }
  return errors;
};

/** @param {string} raw Control 字段值 */
const validateControl = raw => {
  const match = /^(human-directed|llm-autonomous)(?:;\s*llm=(.+))?$/.exec(raw.trim());
  if (!match) {
    return ['Control: 格式须为 "Control: <human-directed|llm-autonomous>[; llm=<模型 id>[,...]]"。'];
  }
  if (match[2] === undefined) return [];

  const errors = [];
  const seen = new Set();
  for (const rawId of match[2].split(',')) {
    const id = rawId.trim();
    if (!MODEL_ID_PATTERN.test(id)) {
      errors.push(`Control: 模型 id "${id}" 须满足 <系列>-<版本>[-<代号>]（如 gpt-6.2-sol、gemini-4-neon）。`);
    }
    if (seen.has(id)) {
      errors.push(`Control: 模型 id "${id}" 重复。`);
    }
    seen.add(id);
  }
  return errors;
};

/** @param {string} raw Git 提交消息原文 */
const validateMessage = raw => {
  const lines = stripGitComments(raw);
  if (lines.length === 0) return ['提交消息不能为空。'];
  if (AUTO_GENERATED_HEADER.test(lines[0])) return [];

  const errors = [];
  const emoji = ALLOWED_EMOJIS.find(item => lines[0].startsWith(item));
  const headerMatch = emoji ? HEADER_REST_PATTERN.exec(lines[0].slice(emoji.length)) : null;

  if (!headerMatch) {
    errors.push(
      `标题格式错误：须为 "<emoji> <scope>: <改动内容>"（scope 小写且不带 @retikz/，允许 emoji：${ALLOWED_EMOJIS.join(' ')}）。`,
    );
  } else if (emoji !== '🔖') {
    const subject = headerMatch[2];
    if (SEMVER_PATTERN.test(subject)) errors.push('非发布提交标题不得包含版本号，请移至 Refs: version=...。');
    if (ADR_IN_SUBJECT_PATTERN.test(subject))
      errors.push('标题不得包含 ADR 编号或"按 ADR 实现"，请移至 Refs: adr=...。');
  }

  const refsLines = [];
  const controlLines = [];
  let firstTrailer = -1;

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (AI_CO_AUTHOR_PATTERN.test(line)) {
      errors.push('不要将 AI 模型写入 Co-Authored-By，请放在 Control: 末尾 "; llm=..."。');
    }
    if (line.startsWith('Refs:')) {
      if (firstTrailer === -1) firstTrailer = i;
      refsLines.push(line.slice(5));
    } else if (line.startsWith('Control:')) {
      if (firstTrailer === -1) firstTrailer = i;
      controlLines.push(line.slice(8));
    }
  }

  if (refsLines.length > 1) errors.push('只能包含一行 Refs: footer。');
  for (const rawRefs of refsLines) errors.push(...validateRefs(rawRefs));

  if (controlLines.length === 0) {
    errors.push('缺少 Control: footer（如 "Control: human-directed; llm=<模型 id>"）。');
  } else {
    if (controlLines.length > 1) errors.push('只能包含一行 Control: footer。');
    for (const rawControl of controlLines) errors.push(...validateControl(rawControl));
  }

  if (firstTrailer > 0 && lines[firstTrailer - 1].trim() !== '') {
    errors.push('footer（Refs: / Control:）前须保留一个空行。');
  }

  return errors;
};

/** @param {string[]} args 输出以 NUL 分隔的 Git 命令参数 */
const gitFields = args =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
    .split('\0')
    .slice(0, -1);

/** 按本次提交的索引计数。重命名算一个文件，跨包移动同时涉及源包和目标包。 */
const validateCommitScope = () => {
  const changes = gitFields(['diff', '--cached', '--name-status', '--find-renames', '-z', '--']);
  const paths = new Set();
  let files = 0;
  for (let i = 0; i < changes.length;) {
    const status = changes[i++];
    paths.add(changes[i++]);
    if (status.startsWith('R')) paths.add(changes[i++]);
    files++;
  }

  // 只认 workspace 根清单；已删除或移走的清单仍在本次变更路径里。
  const manifests = new Set(
    gitFields([
      'ls-files',
      '--cached',
      '--full-name',
      '-z',
      '--',
      ':(top,glob)apps/*/package.json',
      ':(top,glob)packages/*/*/package.json',
    ]),
  );
  const packages = new Set();
  for (const file of paths) {
    const root = /^(apps\/[^/]+|packages\/[^/]+\/[^/]+)\//.exec(file)?.[1];
    if (!root) continue;
    const manifest = root + '/package.json';
    if (manifests.has(manifest) || paths.has(manifest)) packages.add(root);
  }
  if (files <= MAX_FILES && packages.size <= MAX_PACKAGES) return [];

  // 只允许本次 git -c 显式放行，不接受仓库或全局持久配置。
  const override = execFileSync(
    'git',
    ['config', '--show-scope', '--bool', '--default=false', '--get', 'retikz.allowLargeCommit'],
    { encoding: 'utf8' },
  ).trim();
  if (override === 'command\ttrue') return [];

  const names = [...packages].map(root => path.posix.basename(root)).sort();
  return [
    `提交规模超限：${files} 个文件（上限 ${MAX_FILES}），${packages.size} 个包（上限 ${MAX_PACKAGES}）：${names.join('、') || '无'}。`,
    '请按独立目的和依赖关系判断是否拆分。LLM 在已有提交授权内自行判断，拆分后逐批提交。',
    '若必须作为一个整体提交，说明理由后用 git -c retikz.allowLargeCommit=true commit ... 重试，仅放行本次规模检查。',
  ];
};

const [arg] = process.argv.slice(2);

if (arg === '--install-hooks') {
  try {
    execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'ignore' });
  } catch {
    // 非 Git 工作区静默跳过
  }
} else if (!arg) {
  console.error('Usage: node scripts/check-commit-msg.js <commit-msg-file>');
  process.exitCode = 1;
} else {
  const errors = validateMessage(readFileSync(path.resolve(arg), 'utf8'));
  errors.push(...validateCommitScope());
  if (errors.length > 0) {
    console.error(
      ['Git 提交校验失败：', ...errors.map(error => `  - ${error}`), '规范参考：.agents/skills/flow/commit.md'].join(
        '\n',
      ),
    );
    process.exitCode = 1;
  }
}
