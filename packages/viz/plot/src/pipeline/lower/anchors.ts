import type { IRCoordinate, IRNodeTarget } from '@retikz/core';
import { readFieldPath } from '@retikz/data';
import type { Position } from '@retikz/math';

import type { AnchorIdGenerator, MarkInstance } from '../../contract';
import { RetikzPlotError } from '../../error';
import { assertMarkTargetReferences } from '../../resolve';
import type { IRPlotAnchorId, IRPlotMark, IRPlotMarkTarget } from '../../schemas';
import { formatIdentifierSlug } from '../provenance';

/** 图元下沉期间注册、解析并校验锚点引用的运行时接口 */
export type AnchorRegistry = {
  /** 一次求值同时取得实例身份和 Core 标识 */
  identify: (spec: IRPlotAnchorId, instance: MarkInstance, owner: AnchorOwner) => MarkAnchorIdentity;
  /** 登记锚点归属，并拒绝重复标识 */
  register: (id: string, owner: AnchorOwner) => void;
  /** 登记锚点并生成给定位置的 Core Coordinate */
  coordinate: (id: string, position: Position, owner: AnchorOwner) => IRCoordinate;
};

/** 锚点注册表记录的图元归属信息 */
export type AnchorOwner = {
  /** 生成或引用锚点的 mark 类型 */
  markType: string;
  /** 作者提供的所属 mark 身份 */
  markId?: string;
  /** 所属 mark 在声明列表中的索引 */
  markIndex: number;
  /** 同一数据目标中需要区分的锚点角色 */
  role?: string;
} & (
  | {
      /** 归属种类：独立实例 */
      kind: 'single';
    }
  | {
      /** 归属种类：数据行实例 */
      kind: 'row';
      /** 变换后的数据行索引 */
      transformedIndex: number;
    }
);

/** 目标侧身份求值结果，不持久化 */
export type MarkAnchorIdentity = {
  /** 已生成的 Core 标识 */
  id: string;
  /** 数据或生成规则提供的身份 */
  key: unknown;
};

/** 单个视图内的 Mark 目标解析与发射实体登记能力 */
export type MarkTargetResolution = {
  /** 登记实际生成的可寻址实体 */
  register: (identity: MarkAnchorIdentity, owner: AnchorOwner, kind: 'node' | 'coordinate') => void;
  /** 解析已经声明并生成的端点目标 */
  reference: (target: IRPlotMarkTarget, instance: MarkInstance, owner: AnchorOwner) => IRNodeTarget;
};

const parseTargetKey = (value: unknown, describeContext: () => string): string => {
  if ((typeof value === 'string' && value.trim().length > 0) || (typeof value === 'number' && Number.isFinite(value)))
    return String(value);
  throw new RetikzPlotError(`Invalid mark target key ${String(value)}: ${describeContext()}`);
};

const ownerText = (owner: AnchorOwner): string => {
  const id = owner.markId === undefined ? '' : ` id="${owner.markId}"`;
  const role = owner.role === undefined ? '' : ` ${owner.role}`;
  return `${owner.markType}${role} mark${id} at markIndex=${owner.markIndex}, rowIndex=${owner.kind === 'row' ? owner.transformedIndex : 'single'}`;
};

const renderTemplate = (
  template: string,
  instance: MarkInstance,
  owner: AnchorOwner,
  plotId: string | undefined,
): string =>
  template.replace(/\{(plotId|markId|markIndex|index|field:[^}]+)\}/g, (match, token: string) => {
    switch (token) {
      case 'plotId':
        return plotId ?? '';
      case 'markId':
        return owner.markId ?? '';
      case 'markIndex':
        return String(owner.markIndex);
    }
    if (token === 'index') {
      if (instance.kind === 'single') throw new RetikzPlotError('Anchor index template requires a row instance');
      return String(instance.transformedIndex);
    }
    if (instance.kind === 'single') throw new RetikzPlotError('Anchor field template requires a row instance');

    const field = token.slice('field:'.length);
    const value = readFieldPath(instance.row, field);
    if (value === undefined) {
      throw new RetikzPlotError(`plot: anchorId template references missing field "${field}" for ${ownerText(owner)}`);
    }

    return formatIdentifierSlug(value);
  });

const defaultPrefix = (owner: AnchorOwner): string => owner.markId ?? `mark.${owner.markIndex}`;

/** 创建一次 plot lowering 使用的锚点注册表 */
export const createAnchorRegistry = (options: {
  plotId?: string;
  generators?: Record<string, AnchorIdGenerator>;
}): AnchorRegistry => {
  const registered = new Map<string, AnchorOwner>();

  const formatScopedId = (prefix: string, raw: unknown): string => {
    const scoped = `${prefix}.${formatIdentifierSlug(raw)}`;
    return options.plotId === undefined ? scoped : `${options.plotId}.${scoped}`;
  };

  const identify = (spec: IRPlotAnchorId, instance: MarkInstance, owner: AnchorOwner): MarkAnchorIdentity => {
    if ('field' in spec) {
      if (instance.kind === 'single') throw new RetikzPlotError('Anchor field requires a row instance');
      const raw = readFieldPath(instance.row, spec.field);
      if (raw === undefined) {
        throw new RetikzPlotError(`plot: anchorId field "${spec.field}" missing for ${ownerText(owner)}`);
      }

      const prefix = spec.prefix ?? defaultPrefix(owner);
      return { id: formatScopedId(prefix, raw), key: raw };
    }

    if ('template' in spec) {
      const rendered = renderTemplate(spec.template, instance, owner, options.plotId);
      if (rendered.length === 0) {
        throw new RetikzPlotError(`plot: anchorId template produced an empty id for ${ownerText(owner)}`);
      }

      return {
        id: rendered.includes('.') || options.plotId === undefined ? rendered : `${options.plotId}.${rendered}`,
        key: rendered,
      };
    }

    const generator = options.generators?.[spec.generator];
    if (generator === undefined) {
      throw new RetikzPlotError(
        `plot: anchorId generator "${spec.generator}" is not registered for ${ownerText(owner)}`,
      );
    }

    const prefix = spec.prefix ?? defaultPrefix(owner);
    let generated: string;
    try {
      generated = generator(instance, {
        plotId: options.plotId,
        markId: owner.markId,
        markIndex: owner.markIndex,
        prefix,
        role: owner.role,
      });
    } catch (cause) {
      throw new RetikzPlotError(`Anchor generator "${spec.generator}" failed for ${ownerText(owner)}`, { cause });
    }
    if (generated.length === 0) {
      throw new RetikzPlotError(
        `plot: anchorId generator "${spec.generator}" produced an empty id for ${ownerText(owner)}`,
      );
    }

    return {
      id: generated.includes('.') || options.plotId === undefined ? generated : `${options.plotId}.${generated}`,
      key: generated,
    };
  };

  const register = (id: string, owner: AnchorOwner): void => {
    const prior = registered.get(id);
    if (prior !== undefined) {
      throw new RetikzPlotError(
        `plot: duplicate anchor id "${id}" from ${ownerText(owner)}; already registered by ${ownerText(prior)}`,
      );
    }

    registered.set(id, owner);
  };

  return {
    identify,
    register,
    coordinate: (id, position, owner): IRCoordinate => {
      register(id, owner);
      return { type: 'coordinate', id, position };
    },
  };
};

/** 校验视图内图元目标引用顺序并创建实际发射实体登记与 Core 目标解析表 */
export const createMarkTargetRegistry = (
  marks: ReadonlyArray<IRPlotMark>,
  declarationOrder: ReadonlyArray<IRPlotMark> = marks,
): MarkTargetResolution => {
  assertMarkTargetReferences(marks, declarationOrder);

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
