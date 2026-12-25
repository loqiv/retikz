import {
  DEFAULT_CANONICAL_THEME,
  isLayoutProbeRecoverableError,
  resolveCoreProviderDependencies,
  RetikzCoreError,
  RetikzCoreErrorCode,
  SceneSchema,
} from '@retikz/core';
import type { IRScene, Scene, TexLowerer, ThemeMode } from '@retikz/core';
import {
  extensionArrowDefinitions,
  extensionBoundaryDefinitions,
  extensionClipDefinitions,
  extensionMarkDefinitions,
  extensionPatternDefinitions,
  extensionShapeDefinitions,
  RetikzExtensionError,
  RetikzExtensionErrorCode,
  ribbonPathDefinition,
} from '@retikz/extension';
import {
  flexLayoutDefinition,
  gridLayoutDefinition,
  overlayLayoutDefinition,
  trackLayoutDefinition,
  RetikzLayoutError,
  RetikzLayoutErrorCode,
} from '@retikz/layout';
import { SceneReconciler } from '@retikz/reconciler';
import { RetikzStandardError, RetikzStandardErrorCode } from '@retikz/standard';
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
import type { Diagnostic } from './error.js';
import { measureText, measurer } from './text-measure.js';
import type { TextMeasurerKind } from './text-measure.js';

/** 编译成功后直接供输出器消费，不持有活跃会话 */
export interface PreparedDiagram {
  /** 编译产出的渲染无关 Scene */
  scene: Scene;
  /** 编译阶段产生的结构化告警 */
  warnings: Array<Diagnostic>;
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

const DISCRIMINATOR_KEYS = new Set<PropertyKey>(['type', 'kind', 'namespace']);
const CORE_SCHEMA_COMPONENTS = new Set<string>(['scene', 'scope', 'node', 'coordinate', 'path']);
const COMPOSITE_SCHEMA_NAMESPACES = new Set<string>(['standard', 'layout']);

const pointer = (path: ReadonlyArray<PropertyKey>): string =>
  path.map(key => '/' + String(key).replaceAll('~', '~0').replaceAll('/', '~1')).join('');

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const describeReceivedType = (value: unknown): string => {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
};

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
        COMPOSITE_SCHEMA_NAMESPACES.has(current.namespace) &&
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
  return `Invalid input: expected ${expected.join(' or ')}, received ${describeReceivedType(readAtPath(input, path))}`;
};

const isPath = (value: unknown): value is Array<string | number> =>
  Array.isArray(value) && value.every(key => typeof key === 'string' || (Number.isSafeInteger(key) && key >= 0));

const isRootTypeMismatch = (issue: SchemaIssue): boolean => issue.path.length === 0 && issue.code === 'invalid_type';

const isDiscriminatorMismatch = (issue: SchemaIssue): boolean =>
  issue.path.length === 1 &&
  DISCRIMINATOR_KEYS.has(issue.path[0]) &&
  (issue.code === 'invalid_value' || issue.code === 'invalid_type' || issue.code === 'invalid_literal');

const pathDepth = (item: Diagnostic): number => (item.path ? item.path.split('/').length : 0);

/** 按 union 分支排除根类型或判别字段不匹配的分支，保留命中分支的真实字段路径 */
const locateIssues = (
  issue: SchemaIssue,
  input: unknown,
  parent: ReadonlyArray<PropertyKey> = [],
): Array<Diagnostic> => {
  const path = [...parent, ...issue.path];
  const fallback: Diagnostic = {
    code: issue.code === 'invalid_type' ? 'IR_TYPE' : 'IR_SCHEMA',
    path: pointer(path),
    message: summarizeUnionTypeMismatch(issue, input, path) ?? issue.message,
    hint: buildSchemaHint(input, path),
  };

  if (!issue.errors || issue.errors.length === 0) return [fallback];

  const matchingBranches = issue.errors.filter(
    branch => branch.length > 0 && !branch.some(child => isRootTypeMismatch(child) || isDiscriminatorMismatch(child)),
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

const createInputError = (diagnostics: ReadonlyArray<Diagnostic>, cause?: unknown): RetikzCliError =>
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

const inputErrorCodes = new Set<RetikzCoreErrorCode>([
  RetikzCoreErrorCode.Compile,
  RetikzCoreErrorCode.Resolve,
  RetikzCoreErrorCode.Color,
  RetikzCoreErrorCode.Geometry,
  RetikzCoreErrorCode.Json,
  RetikzCoreErrorCode.Parse,
  RetikzCoreErrorCode.Provider,
  RetikzCoreErrorCode.Schema,
]);

const extensionInputErrorCodes = new Set<RetikzExtensionErrorCode>([
  RetikzExtensionErrorCode.AuthoringInvalid,
  RetikzExtensionErrorCode.GeometryInvalid,
  RetikzExtensionErrorCode.ResolveInvalid,
]);

const layoutInputErrorCodes = new Set<RetikzLayoutErrorCode>([
  RetikzLayoutErrorCode.AuthoringInvalid,
  RetikzLayoutErrorCode.PlacementInvalid,
  RetikzLayoutErrorCode.GeometryInvalid,
]);

const standardInputErrorCodes = new Set<RetikzStandardErrorCode>([
  RetikzStandardErrorCode.AuthoringInvalid,
  RetikzStandardErrorCode.GeometryInvalid,
  RetikzStandardErrorCode.ResolveInvalid,
]);

// 共用 Core 的依赖解析，合并 Standard 依赖与宿主直接注册的布局、裁剪定义。
const drawingDefinitions = resolveCoreProviderDependencies({
  contributions: [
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
  ],
  definitions: {
    shapes: extensionShapeDefinitions,
    boundaries: extensionBoundaryDefinitions,
    arrows: extensionArrowDefinitions,
    marks: extensionMarkDefinitions,
    clips: extensionClipDefinitions,
    patterns: extensionPatternDefinitions,
    paths: [ribbonPathDefinition],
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
      axesDefinition,
      gridDefinition,
    ],
  },
});

/** 每份已校验 IR 独占一个编译会话；快照诊断为唯一告警来源 */
const compileIR = (ir: IRScene, lowerTex?: TexLowerer): PreparedDiagram => {
  const session = new SceneReconciler({
    measureText,
    lowerTex,
    ...drawingDefinitions,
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
    while (isLayoutProbeRecoverableError(failure)) {
      if (failure.cause instanceof ZodError && failure.details.providerKey !== undefined) {
        const parentPath = failure.details.irPath;
        if (parentPath !== undefined) {
          const diagnostics = failure.cause.issues.flatMap(issue => locateIssues(issue, ir, parentPath));
          throw createInputError(diagnostics, error);
        }
        throw createInputError([{ code: 'IR_SCHEMA', message: failure.message }], error);
      }
      failure = failure.cause;
    }
    if (
      (failure instanceof RetikzCoreError && inputErrorCodes.has(failure.code)) ||
      (failure instanceof RetikzExtensionError && extensionInputErrorCodes.has(failure.code)) ||
      (failure instanceof RetikzLayoutError && layoutInputErrorCodes.has(failure.code)) ||
      (failure instanceof RetikzStandardError && standardInputErrorCodes.has(failure.code))
    ) {
      const diagnostic: Diagnostic = { code: failure.code, message: failure.message };
      const path = failure.details.fieldPath;
      if (isPath(path)) {
        diagnostic.path = pointer(path);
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
): PreparedDiagram => {
  const prepared = compileIR(theme ? { ...ir, theme: { ...ir.theme, mode: theme } } : ir, lowerTex);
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
export const prepareWithLowerer = (input: unknown, theme?: ThemeMode, lowerTex?: TexLowerer): PreparedDiagram =>
  compileValidatedScene(parseSceneInput(input), theme, lowerTex);

/** 校验原始 kernel IR 并试编译一次；显式主题优先于 IR 的根主题 */
export const prepareDiagram = (input: unknown, theme?: ThemeMode): PreparedDiagram => prepareWithLowerer(input, theme);
