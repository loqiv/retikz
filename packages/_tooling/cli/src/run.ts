import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { rename, rm, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import type { Readable } from 'node:stream';
import { parseArgs } from 'node:util';

import { assertPositiveNumber } from '@retikz/foundation';

import { isRetikzCliError, RetikzCliError, RetikzCliErrorCode } from './core/error.js';
import type { Diagnostic } from './core/index.js';
import { describeSchema } from './core/registry.js';
import { inspectRuntime } from './doctor.js';
import { loadTex } from './tex.js';

const usage =
  'Usage: retikz doctor | schema [<package> [<name...> [--path <field.path[,...]>] [--depth <levels>] [--no-limit]]] | validate <file|-> [--tex] | render <file|-> [--tex] -o <output.svg|output.png> [-o <...>] [--theme light|dark]. Schema depth: 1 by default, 0 for full detail. Repeat --path or comma-separate paths for one component; pass multiple names for batch component lookup; pass --no-limit to lift the 32,000-character schema output guard. PNG options: --dpr <scale> --bg <color>. Add --json for a machine receipt.';

const VALUE_OPTIONS = new Set(['-o', '--output', '--theme', '--dpr', '--bg', '--path', '--depth']);

const PARSE_OPTIONS = {
  path: { type: 'string', multiple: true },
  depth: { type: 'string' },
  'no-limit': { type: 'boolean' },
  tex: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
  json: { type: 'boolean' },
  output: { type: 'string', short: 'o', multiple: true },
  theme: { type: 'string' },
  dpr: { type: 'string' },
  bg: { type: 'string' },
} as const;

interface CommandResult {
  data?: unknown;
  warnings?: Array<Diagnostic>;
  artifacts?: Array<{ path: string; format: string; bytes: number }>;
  rawText?: string;
}

interface CommandIO {
  /** 标准输入流 */
  stdin: Readable;
  /** 标准输出是否直连交互终端 */
  stdoutIsTTY?: boolean;
  /** 标准输出写入回调 */
  stdout: (text: string) => void;
  /** 标准错误写入回调 */
  stderr: (text: string) => void;
}

/** CLI 参数解析后的可选标志与选项值 */
type ParsedCliValues = Readonly<{
  /** 是否在校验或渲染前按需加载 TeX 公式支持 */
  tex?: boolean;
  /** 渲染命令的目标输出文件路径列表 */
  output?: Array<string>;
  /** 渲染使用的主题名称（如 `light` 或 `dark`） */
  theme?: string;
  /** PNG 导出时的设备像素比字符串 */
  dpr?: string;
  /** PNG 导出时的背景色字符串 */
  bg?: string;
  /** `schema` 子命令定位特定字段的路径表达式列表 */
  path?: Array<string>;
  /** `schema` 子命令展开嵌套结构的深度字符串 */
  depth?: string;
  /** `schema` 子命令是否跳过 32,000 字符输出上限保护 */
  'no-limit'?: boolean;
}>;

type RenderTarget = Readonly<{
  path: string;
  format: 'svg' | 'png';
}>;

const normalizeOutputKey = (outputPath: string): string => {
  const resolved = resolve(outputPath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
};

const parseRenderTargets = (outputs: ReadonlyArray<string> | undefined): Array<RenderTarget> => {
  if (!outputs || outputs.length === 0) {
    throw createArgumentError(usage);
  }
  const seen = new Set<string>();
  const targets: Array<RenderTarget> = [];
  for (const outputPath of outputs) {
    const format = extname(outputPath).slice(1).toLowerCase();
    if (format !== 'svg' && format !== 'png') {
      throw createArgumentError(usage);
    }
    const key = normalizeOutputKey(outputPath);
    if (seen.has(key)) {
      throw createArgumentError(`Duplicate output path '${outputPath}'.`);
    }
    seen.add(key);
    targets.push({ path: outputPath, format });
  }
  return targets;
};

const parseSchemaPaths = (rawPaths: ReadonlyArray<string>): Array<string> => {
  const paths: Array<string> = [];
  for (const raw of rawPaths) {
    const segments = raw.split(',');
    for (const segment of segments) {
      if (!segment) {
        throw createArgumentError('--path cannot contain empty entries.');
      }
      paths.push(segment);
    }
  }
  return paths;
};

const createArgumentError = (message: string, cause?: unknown): RetikzCliError =>
  new RetikzCliError({
    code: RetikzCliErrorCode.Argument,
    message,
    details: { exitCode: 2, receiptCode: 'ARGUMENT' },
    cause,
  });

/** 在参数解析失败时按选项语法预扫 `--json` 与首个子命令，避免选项值误触发回执模式 */
const inspectRawArguments = (argv: ReadonlyArray<string>): { json: boolean; command: string } => {
  let json = false;
  let command = '';

  for (let index = 0; index < argv.length; index++) {
    const token = argv[index];
    if (token === '--') break;
    if (VALUE_OPTIONS.has(token)) {
      index++;
      continue;
    }
    if (token === '--json') {
      json = true;
      continue;
    }
    if (!token.startsWith('-') && !command) {
      command = token;
    }
  }

  return { json, command };
};

/** 从文件或标准输入读取 UTF-8 JSON；两条路径使用相同的大小与解析规则 */
const readInput = async (input: Readable): Promise<unknown> => {
  const chunks: Array<Buffer> = [];
  let bytes = 0;

  for await (const chunk of input) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buffer.length;
    if (bytes > 8 * 1024 * 1024) {
      throw new RetikzCliError({
        code: RetikzCliErrorCode.Input,
        message: 'IR exceeds 8 MiB.',
        details: { diagnostics: [{ code: 'IR_LIMIT', message: 'IR exceeds 8 MiB.' }], exitCode: 3 },
      });
    }
    chunks.push(buffer);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON.';
    throw new RetikzCliError({
      code: RetikzCliErrorCode.Input,
      message,
      details: { diagnostics: [{ code: 'JSON_PARSE', message }], exitCode: 3 },
      cause: error,
    });
  }
};

/** 同目录内准备完整内容，再替换目标，写入失败不破坏原成品 */
const writeArtifact = async (output: string, content: string | Uint8Array): Promise<void> => {
  const temp = join(dirname(output), '.retikz-' + randomUUID() + '.tmp');
  try {
    await writeFile(temp, content, { flag: 'wx' });
    await rename(temp, output);
  } finally {
    await rm(temp, { force: true });
  }
};

/** 按已解析的子命令与选项执行 CLI 核心逻辑并返回结构化命令结果 */
const executeParsed = async (
  command: string,
  positionals: ReadonlyArray<string>,
  values: ParsedCliValues,
  stdin: Readable,
): Promise<CommandResult> => {
  const source = positionals.at(0);
  const count = positionals.length;
  const { output: outputs, theme, dpr, bg } = values;
  const hasOutput = outputs !== undefined && outputs.length > 0;
  const targets = command === 'render' ? parseRenderTargets(outputs) : [];
  const hasPng = targets.some(target => target.format === 'png');

  if ((dpr !== undefined || bg !== undefined) && (command !== 'render' || !hasPng)) {
    throw createArgumentError('--dpr and --bg require PNG output.');
  }

  const pixelRatio = dpr === undefined ? 1 : Number(dpr);
  assertPositiveNumber(pixelRatio, 'dpr', () => createArgumentError('--dpr must be positive and finite.'));

  if (command !== 'render' && (hasOutput || theme !== undefined)) {
    throw createArgumentError(usage);
  }

  const hasPath = values.path !== undefined && values.path.length > 0;
  if (hasPath && (command !== 'schema' || count !== 2)) {
    throw createArgumentError('--path requires schema <package> <name>.');
  }
  if (values.depth !== undefined && (command !== 'schema' || count < 2)) {
    throw createArgumentError('--depth requires schema <package> <name...>.');
  }
  if (values['no-limit'] && command !== 'schema') {
    throw createArgumentError('--no-limit requires schema.');
  }
  if (values.tex && command !== 'validate' && command !== 'render') {
    throw createArgumentError('--tex requires validate or render.');
  }
  switch (command) {
    case 'doctor': {
      if (count !== 0) throw createArgumentError(usage);
      return { data: await inspectRuntime() };
    }
    case 'schema': {
      const [packageId, ...schemaNames] = positionals;
      if (count === 0) return { data: await describeSchema() };
      if (count === 1) return { data: await describeSchema(packageId) };
      if (values.depth !== undefined && !/^\d+$/.test(values.depth))
        throw createArgumentError('--depth must be a non-negative integer.');
      const depth = values.depth === undefined ? undefined : Number(values.depth);
      if (schemaNames.length > 1) {
        return { data: await describeSchema(packageId, schemaNames, { depth }) };
      }
      const schemaName = schemaNames[0];
      const rawPaths = values.path;
      const paths = rawPaths && rawPaths.length > 0 ? parseSchemaPaths(rawPaths) : undefined;
      if (paths && paths.length > 1) {
        return { data: await describeSchema(packageId, schemaName, { paths, depth }) };
      }
      return {
        data: await describeSchema(packageId, schemaName, {
          path: paths?.[0],
          depth,
        }),
      };
    }
    case 'validate':
    case 'render': {
      if (count !== 1 || !source) throw createArgumentError(usage);
      if (theme !== undefined && theme !== 'light' && theme !== 'dark') {
        throw createArgumentError('Expected --theme light|dark.');
      }
      if (bg !== undefined && !bg.trim()) {
        throw new RetikzCliError({
          code: RetikzCliErrorCode.PngOption,
          message: 'PNG background cannot be empty.',
          details: { exitCode: 2, receiptCode: 'ARGUMENT' },
        });
      }

      const input = await readInput(source === '-' ? stdin : createReadStream(source));
      const { compileValidatedScene, parseSceneInput } = await import('./core/prepare.js');
      const ir = parseSceneInput(input);
      const texDiagnostics: Array<{ source: string; message: string }> = [];
      const lowerTex = values.tex ? await loadTex(diagnostic => texDiagnostics.push(diagnostic)) : undefined;
      const prepared = compileValidatedScene(ir, theme, lowerTex, texDiagnostics);
      const warnings = [...prepared.warnings];
      const result: CommandResult = {
        warnings,
        data: { theme: prepared.theme, measurer: prepared.measurer, layout: prepared.scene.layout },
      };

      if (targets.length > 0) {
        const renderedByFormat = new Map<'svg' | 'png', string | Uint8Array>();

        if (targets.some(target => target.format === 'svg')) {
          const { renderPrepared } = await import('./core/render.js');
          const svg = renderPrepared(prepared);
          renderedByFormat.set('svg', svg.content);
          warnings.push(...svg.warnings);
        }
        if (hasPng) {
          const { renderPng } = await import('./core/render-png.js');
          const png = await renderPng(prepared, { dpr: pixelRatio, background: bg });
          renderedByFormat.set('png', png.content);
          warnings.push(...png.warnings);
        }

        const artifacts: Array<{ path: string; format: string; bytes: number }> = [];
        for (const target of targets) {
          const content = renderedByFormat.get(target.format);
          if (content === undefined) {
            throw new Error(`Missing rendered payload for format '${target.format}'.`);
          }
          await writeArtifact(target.path, content);
          artifacts.push({ path: target.path, format: target.format, bytes: Buffer.byteLength(content) });
        }
        result.artifacts = artifacts;
      }

      return result;
    }
    default:
      throw createArgumentError(usage);
  }
};

/** 执行一次命令并写入调用方提供的流；只有 bin 设置进程退出码 */
export const run = async (argv: Array<string>, io: CommandIO): Promise<number> => {
  const raw = inspectRawArguments(argv);
  let json = raw.json;
  let command = raw.command;
  let noLimit = false;
  let exitCode = 0;
  let result: CommandResult = {};
  let errors: Array<Diagnostic> = [];

  try {
    let parsed;
    try {
      parsed = parseArgs({
        args: argv,
        allowPositionals: true,
        options: PARSE_OPTIONS,
      });
    } catch (error) {
      throw createArgumentError(error instanceof Error ? error.message : usage, error);
    }

    json = parsed.values.json === true;
    noLimit = parsed.values['no-limit'] === true;
    const [parsedCommand = '', ...positionals] = parsed.positionals;
    command = parsedCommand;
    if (parsed.values.help === true) {
      command = command || 'help';
      result = { data: { usage }, rawText: usage };
    } else {
      result = await executeParsed(command, positionals, parsed.values, io.stdin);
    }
  } catch (error) {
    if (isRetikzCliError(error)) {
      exitCode = error.details.exitCode ?? 1;
      if (error.details.diagnostics && error.details.diagnostics.length > 0) {
        errors = [...error.details.diagnostics];
      } else {
        errors = [{ code: error.details.receiptCode ?? error.code, message: error.message }];
      }
    } else {
      const ioError = error instanceof Error && 'syscall' in error;
      exitCode = ioError ? 5 : 1;
      const code = ioError ? 'FILE_IO' : 'INTERNAL';
      errors = [{ code, message: error instanceof Error ? error.message : String(error) }];
    }
  }

  const { warnings = [], artifacts = [], data, rawText } = result;
  const receipt = () =>
    JSON.stringify({
      receiptVersion: 1,
      command,
      ok: exitCode === 0,
      errors,
      warnings,
      artifacts,
      data: exitCode === 0 ? data : undefined,
    }) + '\n';
  let output = '';
  if (json) output = receipt();
  else if (exitCode === 0 && rawText !== undefined) output = rawText + '\n';
  else if (exitCode === 0 && command !== 'render') output = JSON.stringify(data) + '\n';

  if (command === 'schema' && !noLimit && exitCode === 0 && output.length > 32_000) {
    exitCode = 2;
    errors = [
      {
        code: 'ARGUMENT',
        message:
          'Schema output exceeds 32,000 characters. Narrow --path or --depth, or pass --no-limit for the full response.',
      },
    ];
    output = json ? receipt() : '';
  }
  if (!json) {
    for (const item of [...errors, ...warnings]) {
      const line = [item.code, item.path, item.message].filter(Boolean).join(': ');
      io.stderr(item.hint ? `${line} (${item.hint})\n` : `${line}\n`);
    }
  }
  if (output) io.stdout(output);

  return exitCode;
};
