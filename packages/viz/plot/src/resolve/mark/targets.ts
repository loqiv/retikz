import type { IRNodeTarget } from '@retikz/core';
import { getPathStepSlots } from '@retikz/core';
import { readFieldPath } from '@retikz/data';

import type { AnchorOwner } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { IRPlotMark, IRPlotMarkTarget } from '../../schemas';
import { PlotMark } from '../../schemas';
import type { MarkTargetResolution } from './types';

/** 解析身份数据值，数值与同形字符串共享身份 */
const parseTargetKey = (value: unknown, describeContext: () => string): string => {
  if ((typeof value === 'string' && value.trim().length > 0) || (typeof value === 'number' && Number.isFinite(value)))
    return String(value);
  throw new RetikzPlotError(`Invalid mark target key ${String(value)}: ${describeContext()}`);
};

/** 创建单个实际视图的身份解析上下文，几何仍由 Core 消费 */
export const resolveMarkTargets = (
  marks: Array<IRPlotMark>,
  declarationOrder: Array<IRPlotMark> = marks,
): MarkTargetResolution => {
  const declarations = new Map<string, IRPlotMark>();
  for (const mark of marks) {
    if (mark.id === undefined) continue;
    if (declarations.has(mark.id)) throw new RetikzPlotError(`Duplicate mark id "${mark.id}"`);
    declarations.set(mark.id, mark);
  }

  const orderIndex = new Map<IRPlotMark, number>();
  for (let index = 0; index < declarationOrder.length; index += 1) {
    orderIndex.set(declarationOrder[index], index);
  }

  const assertMarkReference = (
    mark: Extract<IRPlotMark, { type: typeof PlotMark.Link }>,
    markOrder: number,
    role: string,
    reference: IRPlotMarkTarget,
  ): void => {
    const describeLinkContext = () => `mark "${mark.id ?? markOrder}" endpoint ${role} -> mark "${reference.mark}"`;
    const declaration = declarations.get(reference.mark);
    if (declaration === undefined) throw new RetikzPlotError(`Unknown target mark: ${describeLinkContext()}`);
    if ((orderIndex.get(declaration) ?? -1) >= markOrder)
      throw new RetikzPlotError(`Target mark must be declared before the connection: ${describeLinkContext()}`);
    if (declaration.type === PlotMark.Link)
      throw new RetikzPlotError(`Unsupported whole-path mark target: ${describeLinkContext()}`);
    if (declaration.anchorId === undefined)
      throw new RetikzPlotError(`Target mark does not expose anchorId: ${describeLinkContext()}`);
    if (mark.properties?.connection === 'coordinate')
      throw new RetikzPlotError(`Mark references cannot use coordinate connection: ${describeLinkContext()}`);
  };

  for (const mark of marks) {
    if (mark.type !== PlotMark.Link) continue;
    const markOrder = orderIndex.get(mark) ?? -1;
    if ('steps' in mark.encodings) {
      for (let index = 0; index < mark.encodings.steps.length; index += 1) {
        for (const { slot, value } of getPathStepSlots(mark.encodings.steps[index])) {
          if ('mark' in value) assertMarkReference(mark, markOrder, `steps.${index}.${slot}`, value);
        }
      }
    } else {
      if ('mark' in mark.encodings.from) assertMarkReference(mark, markOrder, 'from', mark.encodings.from);
      if ('mark' in mark.encodings.to) assertMarkReference(mark, markOrder, 'to', mark.encodings.to);
    }
  }

  const targets = new Map<string, Map<string, { id: string; kind: 'node' | 'coordinate' }>>();
  const formatOwnerContext = (owner: AnchorOwner): string =>
    `mark "${owner.markId ?? owner.markIndex}" endpoint ${owner.role ?? 'target'} row ${owner.kind === 'row' ? owner.transformedIndex : 'single'}`;

  return {
    register: (identity, owner, kind) => {
      if (owner.markId === undefined) return;
      const key = parseTargetKey(identity.key, () => formatOwnerContext(owner));
      let entries = targets.get(owner.markId);
      if (entries === undefined) {
        entries = new Map();
        targets.set(owner.markId, entries);
      }
      if (entries.has(key)) throw new RetikzPlotError(`Duplicate target key "${key}" in mark "${owner.markId}"`);
      entries.set(key, { id: identity.id, kind });
    },
    reference: (reference, instance, owner) => {
      const describeContext = () => `${formatOwnerContext(owner)} -> mark "${reference.mark}"`;
      const key = parseTargetKey(
        'value' in reference.key
          ? reference.key.value
          : instance.kind === 'row'
            ? readFieldPath(instance.row, reference.key.field)
            : undefined,
        describeContext,
      );
      const resolved = targets.get(reference.mark)?.get(key);
      if (resolved === undefined) throw new RetikzPlotError(`Missing mark target key "${key}": ${describeContext()}`);
      if (resolved.kind === 'coordinate' && (reference.anchor !== undefined || reference.boundary !== undefined))
        throw new RetikzPlotError(
          `Coordinate target key "${key}" does not support anchor or boundary: ${describeContext()}`,
        );
      const target: IRNodeTarget = {
        id: resolved.id,
        ...(reference.anchor === undefined ? {} : { anchor: reference.anchor }),
        ...(reference.offset === undefined ? {} : { offset: reference.offset }),
        ...(reference.boundary === undefined ? {} : { boundary: reference.boundary }),
      };
      return target;
    },
  };
};
