import type { IRScope } from '@retikz/core';
import type { JsonObject } from '@retikz/foundation';

import { PlotWarningCode } from '../../../contract';
import { RetikzPlotError, RetikzPlotErrorCode } from '../../../error';
import type { PlotWarningReporter } from '../../../resolve';
import type { IRPlotMark } from '../../../schemas';
import { PlotMark } from '../../../schemas';
import type { DeclaredMarkSummary } from '../../compile';
import type {
  AnyMarkLowerDefinition,
  MarkLowerEmittedEntry,
  MarkLowerEmittedGroup,
  MarkLowerOutput,
  PatchMarkLowerDefinition,
  MarkLowerPatchHandlers,
  ValidatedMarkLower,
} from './contract';
import { BUILTIN_MARK_LOWER_NAMES } from './registry';

/** 归一化后的结构化 `MarkLowerOutput` */
export type NormalizedMarkLowerOutput = Readonly<{
  defaults?: IRScope['defaults'];
  groups?: ReadonlyArray<MarkLowerEmittedGroup>;
  entries?: ReadonlyArray<MarkLowerEmittedEntry>;
}>;

type ParsedMarkLowerReference = Readonly<{
  name: string;
  params: Readonly<JsonObject> | undefined;
}>;

const parseMarkLowerReference = (mark: IRPlotMark): ParsedMarkLowerReference => {
  const reference = mark.lower;
  if (reference === undefined) return { name: mark.type, params: undefined };
  if (typeof reference === 'string') return { name: reference, params: undefined };
  return { name: reference.name, params: reference.params };
};

const isNodeMarkType = (markType: PlotMark): boolean => markType === PlotMark.Point || markType === PlotMark.Interval;

const getPatchHostHandlers = (
  definition: PatchMarkLowerDefinition,
  host: 'node' | 'path',
): Readonly<{ mark: boolean; label: boolean }> => {
  const patch = definition.patch as MarkLowerPatchHandlers;
  return host === 'node'
    ? { mark: patch.node !== undefined, label: patch.nodeLabel !== undefined }
    : { mark: patch.path !== undefined, label: patch.pathLabel !== undefined };
};

/** 校验单个图元声明的 `mark.lower` 注册存在性、内置带参拒收与图元/宿主兼容性 */
export const lookupAndValidateMarkLower = (
  mark: IRPlotMark,
  markIndex: number,
  registry: ReadonlyMap<string, AnyMarkLowerDefinition>,
): ValidatedMarkLower => {
  const { name, params } = parseMarkLowerReference(mark);
  const definition = registry.get(name);
  if (definition === undefined) {
    throw new RetikzPlotError(`plot: mark lower "${name}" is not registered`, {
      code: RetikzPlotErrorCode.ProviderUnknown,
      details: {
        providerKey: name,
        available: [...registry.keys()].sort(),
        path: ['marks', markIndex, 'lower'],
      },
    });
  }

  if (BUILTIN_MARK_LOWER_NAMES.has(name)) {
    if (params !== undefined) {
      throw new RetikzPlotError(`plot: built-in mark lower "${name}" does not accept params`, {
        code: RetikzPlotErrorCode.LayoutInvalid,
        details: {
          providerKey: name,
          expected: 'undefined',
          received: 'params',
          path: ['marks', markIndex, 'lower', 'params'],
        },
      });
    }
    if (name !== mark.type) {
      throw new RetikzPlotError(`plot: built-in mark lower "${name}" is incompatible with mark type "${mark.type}"`, {
        code: RetikzPlotErrorCode.LayoutInvalid,
        details: {
          providerKey: name,
          expected: mark.type,
          received: name,
          path: ['marks', markIndex, 'lower'],
        },
      });
    }
  }

  if (definition.mode === 'replace') {
    if (definition.mark !== mark.type) {
      throw new RetikzPlotError(`plot: mark lower "${name}" targets "${definition.mark}" marks, not "${mark.type}"`, {
        code: RetikzPlotErrorCode.LayoutInvalid,
        details: {
          providerKey: name,
          expected: definition.mark,
          received: mark.type,
          path: ['marks', markIndex, 'lower'],
        },
      });
    }
    return { definition, params };
  }

  if (definition.marks !== undefined && !(definition.marks as ReadonlyArray<PlotMark>).includes(mark.type)) {
    throw new RetikzPlotError(`plot: patch mark lower "${name}" does not support mark type "${mark.type}"`, {
      code: RetikzPlotErrorCode.LayoutInvalid,
      details: {
        providerKey: name,
        expected: definition.marks.join(' | '),
        received: mark.type,
        path: ['marks', markIndex, 'lower'],
      },
    });
  }

  const host = isNodeMarkType(mark.type) ? 'node' : 'path';
  const handlers = getPatchHostHandlers(definition, host);
  if (!handlers.mark && !handlers.label) {
    throw new RetikzPlotError(
      `plot: patch mark lower "${name}" declares no "${host}" or "${host}Label" handler for mark type "${mark.type}"`,
      {
        code: RetikzPlotErrorCode.LayoutInvalid,
        details: {
          providerKey: name,
          expected: `${host} | ${host}Label`,
          received: mark.type,
          path: ['marks', markIndex, 'lower'],
        },
      },
    );
  }

  return { definition, params };
};

/** 在下沉阶段前对 Plot 声明的全部图元执行声明级 `mark.lower` 校验、返回按 `markIndex` 索引的校验结果并上报 `UnconsumedChannel` 告警 */
export const collectDeclaredMarkLowers = (
  declaredMarks: ReadonlyArray<DeclaredMarkSummary>,
  registry: ReadonlyMap<string, AnyMarkLowerDefinition>,
  getDiagnostics?: (markIndex: number, mark: IRPlotMark) => PlotWarningReporter | undefined,
): ReadonlyArray<ValidatedMarkLower> => {
  const validated = new Array<ValidatedMarkLower>(declaredMarks.length);

  for (const declared of declaredMarks) {
    const resolved = lookupAndValidateMarkLower(declared.mark, declared.markIndex, registry);
    validated[declared.markIndex] = resolved;
    if (declared.customChannels.length === 0) continue;
    const diagnostics = getDiagnostics?.(declared.markIndex, declared.mark);
    if (diagnostics === undefined) continue;

    const { definition } = resolved;
    const isExternal = !BUILTIN_MARK_LOWER_NAMES.has(definition.name);
    const host = isNodeMarkType(declared.mark.type) ? 'node' : 'path';
    const handlers = definition.mode === 'patch' ? getPatchHostHandlers(definition, host) : undefined;
    const markLevelConsumed = isExternal && (definition.mode === 'replace' || handlers?.mark === true);
    const labelLevelConsumed = isExternal && (definition.mode === 'replace' || handlers?.label === true);

    for (const binding of declared.customChannels) {
      if (binding.labelIndex === undefined) {
        if (binding.isCellProjectionChannel || markLevelConsumed) continue;
        if (diagnostics.isEnabled(PlotWarningCode.UnconsumedChannel)) {
          diagnostics.report({
            code: PlotWarningCode.UnconsumedChannel,
            channel: binding.channel,
            field: binding.field,
            message: `Custom channel "${binding.channel}" on mark "${declared.mark.id ?? declared.mark.type}" is not consumed by an external mark.lower or coordinate cellChannels`,
          });
        }
      } else {
        if (labelLevelConsumed) continue;
        if (diagnostics.isEnabled(PlotWarningCode.UnconsumedChannel)) {
          diagnostics.report({
            code: PlotWarningCode.UnconsumedChannel,
            channel: `label.${binding.channel}`,
            labelIndex: binding.labelIndex,
            field: binding.field,
            message: `Custom label channel "${binding.channel}" on mark "${declared.mark.id ?? declared.mark.type}" label[${binding.labelIndex}] is not consumed by an external mark.lower`,
          });
        }
      }
    }
  }

  return validated;
};

/** 无扁平化分配地遍历归一化输出中的全部条目 */
export const forEachNormalizedEntry = (
  normalized: NormalizedMarkLowerOutput,
  visit: (entry: MarkLowerEmittedEntry) => void,
): void => {
  if (normalized.groups !== undefined) {
    for (const group of normalized.groups) {
      for (const entry of group.entries) visit(entry);
    }
    return;
  }
  if (normalized.entries !== undefined) {
    for (const entry of normalized.entries) visit(entry);
  }
};

/** 归一化并严格校验 `MarkLowerOutput` 合法性（越界/重复 `itemIndex`、空 `children`、游离 `anchorTarget`） */
export const finalizeMarkLowerOutput = (
  output: MarkLowerOutput,
  itemCount: number,
  markIndex: number,
  lowerName: string,
): NormalizedMarkLowerOutput | null => {
  if (output === null) return null;

  let defaults: IRScope['defaults'];
  let groups: ReadonlyArray<MarkLowerEmittedGroup> | undefined;
  let entries: ReadonlyArray<MarkLowerEmittedEntry> | undefined;

  if (Array.isArray(output)) {
    entries = output;
  } else {
    const structured = output as Exclude<MarkLowerOutput, null | ReadonlyArray<MarkLowerEmittedEntry>>;
    defaults = structured.defaults;
    if ('groups' in structured && structured.groups !== undefined) {
      groups = structured.groups;
    } else if ('entries' in structured) {
      entries = structured.entries;
    }
  }

  const normalized: NormalizedMarkLowerOutput = {
    ...(defaults === undefined ? {} : { defaults }),
    ...(groups !== undefined ? { groups } : { entries }),
  };

  const seenItemIndices = new Set<number>();
  let totalEntries = 0;

  forEachNormalizedEntry(normalized, entry => {
    totalEntries += 1;
    if (!Number.isInteger(entry.itemIndex) || entry.itemIndex < 0 || entry.itemIndex >= itemCount) {
      throw new RetikzPlotError(
        `plot: mark lower "${lowerName}" returned out-of-range itemIndex ${String(entry.itemIndex)} (expected 0..${Math.max(0, itemCount - 1)})`,
        {
          code: RetikzPlotErrorCode.LayoutInvalid,
          details: {
            providerKey: lowerName,
            expected: `0..${Math.max(0, itemCount - 1)}`,
            received: String(entry.itemIndex),
            path: ['marks', markIndex, 'lower'],
          },
        },
      );
    }
    if (seenItemIndices.has(entry.itemIndex)) {
      throw new RetikzPlotError(`plot: mark lower "${lowerName}" emitted duplicate itemIndex ${entry.itemIndex}`, {
        code: RetikzPlotErrorCode.LayoutInvalid,
        details: {
          providerKey: lowerName,
          expected: 'unique itemIndex',
          received: String(entry.itemIndex),
          path: ['marks', markIndex, 'lower'],
        },
      });
    }
    seenItemIndices.add(entry.itemIndex);

    if (Array.isArray(entry.children)) {
      if (entry.children.length === 0) {
        throw new RetikzPlotError(
          `plot: mark lower "${lowerName}" emitted empty children array for itemIndex ${entry.itemIndex}`,
          {
            code: RetikzPlotErrorCode.LayoutInvalid,
            details: {
              providerKey: lowerName,
              expected: 'non-empty children',
              received: '[]',
              path: ['marks', markIndex, 'lower'],
            },
          },
        );
      }
      if (entry.anchorTarget !== undefined && !entry.children.includes(entry.anchorTarget)) {
        throw new RetikzPlotError(
          `plot: mark lower "${lowerName}" specified anchorTarget not present in entry.children for itemIndex ${entry.itemIndex}`,
          {
            code: RetikzPlotErrorCode.LayoutInvalid,
            details: {
              providerKey: lowerName,
              expected: 'anchorTarget in entry.children',
              received: 'detached anchorTarget',
              path: ['marks', markIndex, 'lower'],
            },
          },
        );
      }
    } else if (entry.anchorTarget !== undefined && entry.children !== entry.anchorTarget) {
      throw new RetikzPlotError(
        `plot: mark lower "${lowerName}" specified anchorTarget not present in entry.children for itemIndex ${entry.itemIndex}`,
        {
          code: RetikzPlotErrorCode.LayoutInvalid,
          details: {
            providerKey: lowerName,
            expected: 'anchorTarget in entry.children',
            received: 'detached anchorTarget',
            path: ['marks', markIndex, 'lower'],
          },
        },
      );
    }
  });

  return totalEntries === 0 ? null : normalized;
};
