import type { IRDataScalarValue } from '@retikz/data';
import type { PropertyPath } from '@retikz/foundation';
import { ZodError } from 'zod';

import type {
  AnyCellVisualScaleDefinition,
  CellVisualScaleResolution,
  CellVisualScaleResolveContext,
} from '../../contract';
import { RetikzTableError, RetikzTableErrorCode } from '../../error';
import type { IRTableVisualScaleReference } from '../../schemas';
import { requireCellVisualScaleDefinition } from './registry';

/** 包内解析单次视觉比例尺的输入参数 */
type InputCellVisualScaleResolution = Readonly<{
  /** 视觉编码引用的比例尺名称与选项 */
  scaleReference: IRTableVisualScaleReference;
  /** 视觉编码选择器命中的非空原始标量值列表 */
  values: ReadonlyArray<IRDataScalarValue>;
  /** 同次编译解析出的样式调色板上下文 */
  context: CellVisualScaleResolveContext;
  /** 合并内置与自定义定义后的比例尺注册表 */
  registry: ReadonlyMap<string, AnyCellVisualScaleDefinition>;
  /** 可选编码在 `encodings` 数组中的零基索引，用于拼接结构化诊断路径 */
  encodingIndex?: number;
}>;

const normalizeZodIssuePath = (path: ReadonlyArray<PropertyKey>): PropertyPath =>
  path.filter((segment): segment is string | number => typeof segment === 'string' || typeof segment === 'number');

/** 校验视觉比例尺解析结果的结构不变量，并为求值函数添加确定性守卫 */
const guardResolution = (name: string, resolution: CellVisualScaleResolution): CellVisualScaleResolution => {
  const domain = [...resolution.domain];
  const range = [...resolution.range];
  if (range.length === 0) {
    throw new RetikzTableError({
      code: RetikzTableErrorCode.EncodingInvalid,
      message: `table: visual scale "${name}" range must be non-empty`,
      details: { providerKey: name },
    });
  }

  const edges = resolution.edges === undefined ? undefined : [...resolution.edges];
  if (edges?.some((edge, index) => !Number.isFinite(edge) || (index > 0 && edge <= edges[index - 1]))) {
    throw new RetikzTableError({
      code: RetikzTableErrorCode.EncodingInvalid,
      message: `table: visual scale "${name}" edges must be finite and strictly increasing`,
      details: { providerKey: name },
    });
  }
  const legendForm = resolution.legendForm;

  if (legendForm === 'ramp') {
    if (domain.length !== 2 || range.length !== 2 || edges !== undefined) {
      throw new RetikzTableError({
        code: RetikzTableErrorCode.EncodingInvalid,
        message: `table: visual scale "${name}" ramp requires two domain and range endpoints without edges`,
        details: { providerKey: name },
      });
    }
  } else if (edges === undefined) {
    if (domain.length !== range.length) {
      throw new RetikzTableError({
        code: RetikzTableErrorCode.EncodingInvalid,
        message: `table: visual scale "${name}" swatch domain and range must have equal lengths`,
        details: { providerKey: name },
      });
    }
  } else if (
    range.length !== edges.length + 1 ||
    domain.length !== edges.length ||
    domain.some((value, index) => typeof value !== 'number' || value !== edges[index])
  ) {
    throw new RetikzTableError({
      code: RetikzTableErrorCode.EncodingInvalid,
      message: `table: visual scale "${name}" threshold swatch domain, range, and edges differ`,
      details: { providerKey: name },
    });
  }

  const evaluator = resolution.of;
  const observed = new Map<IRDataScalarValue, string | undefined>();

  const guardedOf = (value: IRDataScalarValue): string | undefined => {
    const color = evaluator(value);
    if (observed.has(value) && observed.get(value) !== color) {
      throw new RetikzTableError({
        code: RetikzTableErrorCode.EncodingInvalid,
        message: `table: visual scale "${name}" evaluator must be deterministic for repeated scalar values`,
        details: { providerKey: name },
      });
    }

    observed.set(value, color);

    return color;
  };

  return {
    of: guardedOf,
    legendForm,
    domain,
    range,
    ...(edges === undefined ? {} : { edges }),
  };
};

/** 解析单元格视觉比例尺并校验选项、结果结构与求值确定性；输入不足返回 `undefined` 时透传，未注册或违反不变量时抛出错误 */
export const resolveCellVisualScale = (
  input: InputCellVisualScaleResolution,
): CellVisualScaleResolution | undefined => {
  const definition = requireCellVisualScaleDefinition(input.scaleReference.name, input.registry);
  const basePath: PropertyPath =
    input.encodingIndex === undefined ? ['scale', 'options'] : ['encodings', input.encodingIndex, 'scale', 'options'];
  let parsedOptions: unknown;
  try {
    parsedOptions = definition.optionsSchema.parse(input.scaleReference.options ?? {});
  } catch (cause) {
    if (cause instanceof RetikzTableError) throw cause;
    if (cause instanceof ZodError) {
      const issues = cause.issues.map(issue => ({
        path: [...basePath, ...normalizeZodIssuePath(issue.path)],
        message: issue.message,
      }));
      const firstIssue = issues.at(0);
      const issueDetail = firstIssue === undefined ? '' : ` at ${firstIssue.path.join('.')}: ${firstIssue.message}`;
      throw new RetikzTableError({
        code: RetikzTableErrorCode.EncodingInvalid,
        message: `table: visual scale "${definition.name}" options are invalid${issueDetail}`,
        details: {
          providerKey: definition.name,
          path: firstIssue?.path ?? basePath,
          issues,
        },
        cause,
      });
    }
    throw new RetikzTableError({
      code: RetikzTableErrorCode.EncodingInvalid,
      message: `table: visual scale "${definition.name}" options could not be parsed`,
      details: { providerKey: definition.name, path: basePath },
      cause,
    });
  }

  const resolution = definition.resolve(parsedOptions as never, [...input.values], input.context);

  return resolution === undefined ? undefined : guardResolution(definition.name, resolution);
};
