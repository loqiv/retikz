import {
  createCompositeInputBindings,
  DEFAULT_CANONICAL_THEME,
  isLayoutProbeRecoverableError,
  resolveCoreProviderDependencies,
  SceneSchema,
} from '@retikz/core';
import type {
  CompositeInputBinding,
  CoreProviderContribution,
  CoreProviderDefinitions,
  IRScene,
  Scene,
  TexLowerer,
  ThemeMode,
} from '@retikz/core';
import {
  extensionArrowDefinitions,
  extensionBoundaryDefinitions,
  extensionClipDefinitions,
  extensionMarkDefinitions,
  extensionPatternDefinitions,
  extensionShapeDefinitions,
} from '@retikz/extension';
import { hasPropertyPathPrefix } from '@retikz/foundation';
import type { PropertyPath } from '@retikz/foundation';
import {
  flexLayoutDefinition,
  gridLayoutDefinition,
  overlayLayoutDefinition,
  trackLayoutDefinition,
} from '@retikz/layout';
import { SceneReconciler } from '@retikz/reconciler';
import { RetikzStandardError } from '@retikz/standard';
import { codeEntityProviderContribution, blockProviderContribution } from '@retikz/standard/block';
import {
  arrayProviderContribution,
  chainProviderContribution,
  mapProviderContribution,
  matrixProviderContribution,
  queueProviderContribution,
  stackProviderContribution,
  treeProviderContribution,
} from '@retikz/standard/collection';
import {
  axesDefinition,
  gridDefinition,
  legendProviderContribution,
  surfaceProviderContribution,
} from '@retikz/standard/presentation';
import { ribbonDefinition } from '@retikz/standard/ribbon';
import {
  arcDefinition,
  circleDefinition,
  ellipseDefinition,
  polygonDefinition,
  rectangleDefinition,
  sectorDefinition,
  starDefinition,
} from '@retikz/standard/shape';
import { ZodError } from 'zod';

import { RetikzCliError, RetikzCliErrorCode } from './error.js';
import type { CliDiagnostic } from './error.js';
import { CLI_COMPOSITE_NAMESPACES, isCliInputError } from './packages.js';
import { measureText, measurer } from './text-measure.js';
import type { TextMeasurerKind } from './text-measure.js';

/** Node 编程入口编译 Scene IR 时的可选扩展配置 */
export interface PrepareDiagramOptions {
  /** 显式主题模式，优先于 IR 根 `theme.mode` */
  theme?: ThemeMode;
  /** 附加到默认注册表之上的自定义 Core 扩展定义 */
  definitions?: CoreProviderDefinitions;
  /** 附加到默认依赖解析之上的领域 provider contribution 列表 */
  contributions?: ReadonlyArray<CoreProviderContribution>;
  /** 可选的 TeX 公式下沉器 */
  lowerTex?: TexLowerer;
}

/** 编译成功后直接供输出器消费，不持有活跃会话 */
export interface PreparedDiagram {
  /** 编译产出的渲染无关 Scene */
  scene: Scene;
  /** 编译阶段产生的结构化告警 */
  warnings: Array<CliDiagnostic>;
  /** 生效的主题模式 */
  theme: ThemeMode;
  /** 当前使用的文本度量器标识 */
  measurer: TextMeasurerKind;
}

interface SchemaIssue {
  path: ReadonlyArray<PropertyKey>;
  code: string;
  message: string;
  expected?: string;
  errors?: ReadonlyArray<ReadonlyArray<SchemaIssue>>;
}

const DISCRIMINATOR_KEYS = new Set<PropertyKey>(['type', 'kind', 'namespace', 'chartType']);
const CORE_SCHEMA_COMPONENTS = new Set<string>(['scene', 'scope', 'node', 'coordinate', 'path']);

const pointer = (path: ReadonlyArray<PropertyKey>): string =>
  path.map(key => '/' + String(key).replaceAll('~', '~0').replaceAll('/', '~1')).join('');

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const readAtPath = (input: unknown, path: ReadonlyArray<PropertyKey>): unknown => {
  let current: unknown = input;
  for (const key of path) {
    if (Array.isArray(current) && typeof key === 'number') {
      current = current[key];
    } else if (isRecord(current) && typeof key === 'string') {
      current = current[key];
    } else {
      return undefined;
    }
  }
  return current;
};

/** 沿 IR 路径定位最近的公开 Schema 所属组件，并构造可执行的查询提示 */
const buildSchemaHint = (input: unknown, path: ReadonlyArray<PropertyKey>): string => {
  let pkg = 'core';
  let component = 'scene';
  let ownerDepth = 0;
  let current: unknown = input;

  for (let index = 0; index <= path.length; index++) {
    if (isRecord(current) && typeof current.type === 'string') {
      if (
        typeof current.namespace === 'string' &&
        CLI_COMPOSITE_NAMESPACES.has(current.namespace) &&
        current.type.length > 0
      ) {
        pkg = current.namespace;
        component = current.type;
        ownerDepth = index;
      } else if (CORE_SCHEMA_COMPONENTS.has(current.type)) {
        pkg = 'core';
        component = current.type;
        ownerDepth = index;
      }
    }
    if (index === path.length) break;
    const key = path[index];
    if (Array.isArray(current) && typeof key === 'number') {
      current = current[key];
    } else if (isRecord(current) && typeof key === 'string') {
      current = current[key];
    } else {
      break;
    }
  }

  const fieldPath = path
    .slice(ownerDepth)
    .filter((segment): segment is string => typeof segment === 'string' && segment.length > 0)
    .join('.');

  return fieldPath
    ? `Check this value against retikz schema ${pkg} ${component} --path ${fieldPath}.`
    : `Check this value against retikz schema ${pkg} ${component}.`;
};

/** 当 union 所有分支都在根处因类型不匹配失败时，汇总期望类型与实收类型 */
const summarizeUnionTypeMismatch = (
  issue: SchemaIssue,
  input: unknown,
  path: ReadonlyArray<PropertyKey>,
): string | undefined => {
  if (!issue.errors || issue.errors.length === 0) return undefined;
  const expected: Array<string> = [];
  for (const branch of issue.errors) {
    const rootTypeIssue = branch.find(child => isRootTypeMismatch(child) && typeof child.expected === 'string');
    if (!rootTypeIssue?.expected) return undefined;
    if (!expected.includes(rootTypeIssue.expected)) expected.push(rootTypeIssue.expected);
  }
  if (expected.length === 0) return undefined;
  const received = readAtPath(input, path);
  const receivedType = received === null ? 'null' : Array.isArray(received) ? 'array' : typeof received;
  return `Invalid input: expected ${expected.join(' or ')}, received ${receivedType}`;
};

const isPath = (value: unknown): value is Array<string | number> =>
  Array.isArray(value) && value.every(key => typeof key === 'string' || (Number.isSafeInteger(key) && key >= 0));

const isRootTypeMismatch = (issue: SchemaIssue): boolean => issue.path.length === 0 && issue.code === 'invalid_type';

const pathDepth = (item: CliDiagnostic): number => (item.path ? item.path.split('/').length : 0);

/** 按 union 分支排除根类型或判别字段不匹配的分支，保留命中分支的真实字段路径 */
const locateIssues = (
  issue: SchemaIssue,
  input: unknown,
  parent: ReadonlyArray<PropertyKey> = [],
): Array<CliDiagnostic> => {
  const path = [...parent, ...issue.path];
  const fallback: CliDiagnostic = {
    code: issue.code === 'invalid_type' ? 'IR_TYPE' : 'IR_SCHEMA',
    path: pointer(path),
    message: summarizeUnionTypeMismatch(issue, input, path) ?? issue.message,
    hint: buildSchemaHint(input, path),
  };

  if (!issue.errors || issue.errors.length === 0) return [fallback];

  const matchingBranches = issue.errors.filter(
    branch =>
      branch.length > 0 &&
      !branch.some(
        child =>
          isRootTypeMismatch(child) ||
          (child.path.length === 1 &&
            DISCRIMINATOR_KEYS.has(child.path[0]) &&
            (child.code === 'invalid_value' || child.code === 'invalid_type' || child.code === 'invalid_literal')),
      ),
  );

  if (matchingBranches.length === 1) {
    return matchingBranches[0].flatMap(child => locateIssues(child, input, path));
  }

  const candidateBranches = matchingBranches.length > 1 ? matchingBranches : issue.errors;
  const candidates = candidateBranches.map(branch => {
    const diagnostics = branch.flatMap(child => locateIssues(child, input, path));
    const maxDepth = Math.max(0, ...diagnostics.map(pathDepth));
    return { diagnostics, maxDepth };
  });
  candidates.sort((left, right) => right.maxDepth - left.maxDepth);

  const fallbackDepth = pathDepth(fallback);
  if (
    candidates[0] &&
    candidates[0].maxDepth > fallbackDepth &&
    (!candidates[1] || candidates[0].maxDepth > candidates[1].maxDepth)
  ) {
    return candidates[0].diagnostics;
  }

  return [fallback];
};

const createInputError = (diagnostics: ReadonlyArray<CliDiagnostic>, cause?: unknown): RetikzCliError =>
  new RetikzCliError({
    code: RetikzCliErrorCode.Input,
    message: diagnostics.map(issue => issue.message).join('; '),
    details: { diagnostics, exitCode: 3 },
    cause,
  });

/** 在递归 schema 处理前限制 JSON 嵌套和规模；共享引用不视作新的类型 */
const assertSceneInputSize = (input: unknown): void => {
  let count = 0;
  const visit = (value: unknown, depth: number): void => {
    if (++count > 500_000 || depth > 128) {
      throw createInputError([{ code: 'IR_LIMIT', message: 'IR exceeds 500000 values or 128 nesting levels.' }]);
    }
    if (value === null || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    const record = value as Record<string, unknown>;
    for (const key in record) {
      if (Object.hasOwn(record, key)) visit(record[key], depth + 1);
    }
  };
  visit(input, 0);
};

const BUILTIN_DRAWING_CONTRIBUTIONS: ReadonlyArray<CoreProviderContribution> = [
  surfaceProviderContribution,
  legendProviderContribution,
  arrayProviderContribution,
  chainProviderContribution,
  mapProviderContribution,
  matrixProviderContribution,
  queueProviderContribution,
  stackProviderContribution,
  treeProviderContribution,
  blockProviderContribution,
  codeEntityProviderContribution,
];

const BUILTIN_DRAWING_DEFINITIONS: CoreProviderDefinitions = {
  shapes: extensionShapeDefinitions,
  boundaries: extensionBoundaryDefinitions,
  arrows: extensionArrowDefinitions,
  marks: extensionMarkDefinitions,
  clips: extensionClipDefinitions,
  patterns: extensionPatternDefinitions,
  composites: [
    flexLayoutDefinition,
    gridLayoutDefinition,
    overlayLayoutDefinition,
    trackLayoutDefinition,
    arcDefinition,
    circleDefinition,
    ellipseDefinition,
    polygonDefinition,
    rectangleDefinition,
    sectorDefinition,
    starDefinition,
    ribbonDefinition,
    axesDefinition,
    gridDefinition,
  ],
};

// 共用 Core 的依赖解析，合并 Standard 依赖与宿主直接注册的布局、裁剪定义。
const drawingDefinitions = resolveCoreProviderDependencies({
  contributions: BUILTIN_DRAWING_CONTRIBUTIONS,
  definitions: BUILTIN_DRAWING_DEFINITIONS,
});

const mergeProviderDefinitions = (
  base: CoreProviderDefinitions,
  extra?: CoreProviderDefinitions,
): CoreProviderDefinitions => {
  if (extra === undefined) return base;
  const concat = <T>(a?: ReadonlyArray<T>, b?: ReadonlyArray<T>): ReadonlyArray<T> | undefined => {
    if (a === undefined) return b;
    if (b === undefined) return a;
    return [...a, ...b];
  };
  return {
    shapes: concat(base.shapes, extra.shapes),
    boundaries: concat(base.boundaries, extra.boundaries),
    arrows: concat(base.arrows, extra.arrows),
    marks: concat(base.marks, extra.marks),
    clips: concat(base.clips, extra.clips),
    patterns: concat(base.patterns, extra.patterns),
    composites: concat(base.composites, extra.composites),
  };
};

const resolveDrawingDefinitions = (
  definitions?: CoreProviderDefinitions,
  contributions?: ReadonlyArray<CoreProviderContribution>,
) => {
  if (definitions === undefined && (contributions === undefined || contributions.length === 0)) {
    return drawingDefinitions;
  }
  return resolveCoreProviderDependencies({
    contributions: [...BUILTIN_DRAWING_CONTRIBUTIONS, ...(contributions ?? [])],
    definitions: mergeProviderDefinitions(BUILTIN_DRAWING_DEFINITIONS, definitions),
  });
};

/** 遍历所有作者槽位。Core 仅接受带 namespace 和 type 的复合组件作为绑定目标 */
const bindSourcePaths = (ir: IRScene) => {
  const bindings: Array<CompositeInputBinding> = [];
  const ancestors = new WeakSet<object>();
  const path: Array<string | number> = [];
  const visit = (node: unknown) => {
    if (node === null || typeof node !== 'object' || ancestors.has(node)) return;
    ancestors.add(node);
    if (Array.isArray(node)) {
      for (const [index, item] of node.entries()) {
        path.push(index);
        visit(item);
        path.pop();
      }
    } else if (isRecord(node)) {
      if (node.namespace === ribbonDefinition.namespace && node.type === ribbonDefinition.type) {
        const location = [...path];
        bindings.push({ path: location, input: location });
      }
      for (const key of Object.keys(node)) {
        path.push(key);
        visit(node[key]);
        path.pop();
      }
    }
    ancestors.delete(node);
  };
  visit(ir);
  return bindings.length ? createCompositeInputBindings(ir, bindings) : undefined;
};

const locatedRibbon: typeof ribbonDefinition = {
  ...ribbonDefinition,
  prepare: (source, context) => {
    try {
      return ribbonDefinition.prepare(source, context);
    } catch (cause) {
      const irPath = context.runtimeInput;
      if (!isPath(irPath) || !(cause instanceof RetikzStandardError)) throw cause;
      const path = cause.details.fieldPath ?? cause.details.path;
      if (!isPath(path)) throw cause;
      // 父布局的试算包装可能只保留祖先 occurrence，领域错误本身需携带完整字段路径
      throw new RetikzStandardError({
        code: cause.code,
        message: cause.message,
        details: { ...cause.details, fieldPath: [...irPath, ...path] },
        cause,
      });
    }
  },
};

/** 每份已校验 IR 独占一个编译会话；快照诊断为唯一告警来源 */
const compileIR = (
  ir: IRScene,
  lowerTex?: TexLowerer,
  options?: Pick<PrepareDiagramOptions, 'definitions' | 'contributions'>,
): PreparedDiagram => {
  const activeDefinitions = resolveDrawingDefinitions(options?.definitions, options?.contributions);
  const compositeInputs = bindSourcePaths(ir);
  const session = new SceneReconciler({
    measureText,
    lowerTex,
    ...activeDefinitions,
    ...(compositeInputs && {
      compositeInputs,
      composites: activeDefinitions.composites?.map(definition =>
        definition === ribbonDefinition ? locatedRibbon : definition,
      ),
    }),
    onWarn: () => {},
  });
  try {
    const { compilation } = session.mount(ir);
    return {
      scene: compilation.result.scene,
      warnings: compilation.diagnostics.map(({ code, message, path }) => ({
        code,
        message,
        path: pointer(path),
        ...(code === 'TEX_LOWERER_MISSING' ? { hint: 'Re-run with --tex to enable TeX math lowering.' } : {}),
      })),
      theme: ir.theme?.mode ?? DEFAULT_CANONICAL_THEME.mode,
      measurer,
    };
  } catch (error) {
    // Core 用带 providerKey 的试算错误包装已注册定义的输入校验失败；不吞裸 ZodError
    let failure = error;
    let parentPath: PropertyPath = [];
    while (isLayoutProbeRecoverableError(failure)) {
      const { irPath, occurrence } = failure.details;
      if (irPath?.length) parentPath = irPath;
      else if (!parentPath.length && occurrence?.sourcePath.length) parentPath = occurrence.sourcePath;
      if (failure.cause instanceof ZodError && failure.details.providerKey !== undefined) {
        if (irPath !== undefined || parentPath.length) {
          const diagnostics = failure.cause.issues.flatMap(issue => locateIssues(issue, ir, parentPath));
          throw createInputError(diagnostics, error);
        }
        throw createInputError([{ code: 'IR_SCHEMA', message: failure.message }], error);
      }
      failure = failure.cause;
    }
    if (isCliInputError(failure)) {
      const diagnostic: CliDiagnostic = { code: failure.code, message: failure.message };
      const rawPath = failure.details.fieldPath ?? failure.details.path;
      if (isPath(rawPath)) {
        const fullPath = hasPropertyPathPrefix(rawPath, parentPath) ? rawPath : [...parentPath, ...rawPath];
        diagnostic.path = pointer(fullPath);
      }
      throw createInputError([diagnostic], error);
    }
    throw error;
  } finally {
    session.dispose();
  }
};

/** 先校验原始输入大小与 Scene Schema，供 CLI 在按需加载 TeX 前快速失败 */
export const parseSceneInput = (input: unknown): IRScene => {
  assertSceneInputSize(input);
  const parsed = SceneSchema.safeParse(input);
  if (!parsed.success) {
    const diagnostics = parsed.error.issues.flatMap(issue => locateIssues(issue, input));
    throw createInputError(diagnostics, parsed.error);
  }
  return parsed.data;
};

/** 对已通过 Schema 校验的 Scene IR 执行编译，并在启用 TeX 时拒绝公式降级告警 */
export const compileValidatedScene = (
  ir: IRScene,
  theme?: ThemeMode,
  lowerTex?: TexLowerer,
  texDiagnostics?: ReadonlyArray<Readonly<{ source: string; message: string }>>,
  options?: Pick<PrepareDiagramOptions, 'definitions' | 'contributions'>,
): PreparedDiagram => {
  const prepared = compileIR(theme ? { ...ir, theme: { ...ir.theme, mode: theme } } : ir, lowerTex, options);
  if (lowerTex) {
    const invalid = prepared.warnings.filter(({ code }) => code === 'TEX_INVALID' || code === 'TEXT_TEX_PARSE_ERROR');
    if (invalid.length) {
      const detail = texDiagnostics
        ?.map(item => (item.source ? `${item.source}: ${item.message}` : item.message))
        .join('; ');
      const enriched = detail ? invalid.map(item => ({ ...item, message: `${item.message} (${detail})` })) : invalid;
      throw createInputError(enriched);
    }
  }
  return prepared;
};

/** 两种命令共用一次校验与编译；显式要求公式时拒绝包含公式降级的结果 */
export const prepareWithLowerer = (
  input: unknown,
  theme?: ThemeMode,
  lowerTex?: TexLowerer,
  options?: Pick<PrepareDiagramOptions, 'definitions' | 'contributions'>,
): PreparedDiagram => compileValidatedScene(parseSceneInput(input), theme, lowerTex, undefined, options);

/** 校验原始 kernel IR 并试编译一次；显式主题优先于 IR 的根主题，并支持透传自定义扩展定义与公式下沉器 */
export const prepareDiagram = (input: unknown, themeOrOptions?: ThemeMode | PrepareDiagramOptions): PreparedDiagram => {
  if (typeof themeOrOptions === 'string' || themeOrOptions === undefined) {
    return prepareWithLowerer(input, themeOrOptions);
  }
  return prepareWithLowerer(input, themeOrOptions.theme, themeOrOptions.lowerTex, {
    definitions: themeOrOptions.definitions,
    contributions: themeOrOptions.contributions,
  });
};
