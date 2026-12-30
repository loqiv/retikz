import type { PathCommand } from '@retikz/core';
import type { DataRecord } from '@retikz/data';

import type { CoordinateFrame } from '../../../contract';
import { coordinateRoleNames, PlotWarningCode } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { assertRibbonCommandsCompatible, canProjectSegment, projectCoordinateSegment } from '../../../geometry';
import type { InputMarkInstance } from '../../../providers';
import { expandMarkInstances, mapPositionInput } from '../../../providers';
import { parseCoordinateProjection } from '../../../resolve';
import type { IRPlotLinkEndpoint, IRPlotLinkMark, IRPlotPositionBinding } from '../../../schemas';
import { LinkMarkKind, ProjectionMode } from '../../../schemas';
import type {
  CompiledLinkCommandsItem,
  CompiledLinkEndpoint,
  CompiledLinkEndpointsItem,
  CompiledLinkMark,
  CompiledLinkStepsItem,
  MarkCompileContext,
} from './types';

/** 校验不依赖实例与坐标帧的 Link 静态声明冲突（空数据与 0 面板分面均在编译期触发） */
export const assertLinkMarkDeclaration = (mark: IRPlotLinkMark, markIndex?: number): void => {
  const hasSteps = 'steps' in mark.encodings;
  const endpoints = 'steps' in mark.encodings ? undefined : mark.encodings;
  const hasMarkTargets = endpoints !== undefined && ('mark' in endpoints.from || 'mark' in endpoints.to);
  if (hasSteps && mark.properties?.projection !== undefined) {
    throw new RetikzPlotError('Explicit steps cannot use projection');
  }
  if (mark.properties?.projectionOptions !== undefined) {
    if (hasSteps) {
      throw new RetikzPlotError('Explicit steps cannot use projectionOptions');
    }
    if (hasMarkTargets) {
      throw new RetikzPlotError(`Link mark "${mark.id ?? markIndex}" cannot use projectionOptions with mark targets`);
    }
    if (mark.properties.projection === ProjectionMode.Screen) {
      throw new RetikzPlotError(
        `Link mark "${mark.id ?? markIndex}" cannot use projectionOptions with screen projection`,
      );
    }
  }
  if (hasMarkTargets && mark.properties?.projection === ProjectionMode.Coordinate) {
    throw new RetikzPlotError(`Link mark "${mark.id ?? markIndex}" cannot use coordinate projection with mark targets`);
  }
};

/** 编译链接图元：执行静态投影模式/选项校验、坐标段投影及丝带拓扑检查，保留混合符号端点至下沉阶段解析 */
export const compileLinkMark = (
  mark: IRPlotLinkMark,
  input: InputMarkInstance,
  frame: CoordinateFrame,
  ctx?: MarkCompileContext,
): CompiledLinkMark | null => {
  assertLinkMarkDeclaration(mark, ctx?.markIndex);
  const hasSteps = 'steps' in mark.encodings;
  const endpoints = 'steps' in mark.encodings ? undefined : mark.encodings;
  const hasMarkTargets = endpoints !== undefined && ('mark' in endpoints.from || 'mark' in endpoints.to);

  const projectionOptions = parseCoordinateProjection(
    mark.properties?.projectionOptions,
    ctx?.coordinateProjection,
    frame.type,
    'segment',
  );
  const segmentOptions = projectionOptions === undefined ? undefined : { params: projectionOptions };
  const projectionMode = mark.properties?.projection;
  const isRibbon = mark.properties?.kind === LinkMarkKind.Ribbon;

  if (!hasSteps && !hasMarkTargets && projectionMode !== ProjectionMode.Screen && !canProjectSegment(frame)) {
    throw new RetikzPlotError(
      `plot: coordinate "${frame.type}" does not support coordinate projection (enable segment projection or provide projectSegment)`,
    );
  }

  const rowOffset = ctx?.rowIndexOffset ?? 0;
  const diagnostics = ctx?.diagnostics;
  const expanded = expandMarkInstances(input);

  if (endpoints === undefined) {
    if (expanded.length === 0) return null;
    const items: Array<CompiledLinkStepsItem> = expanded.map(instance => {
      const occurrenceIndex = instance.kind === 'row' ? rowOffset + instance.transformedIndex : undefined;
      return {
        instance,
        ...(occurrenceIndex === undefined ? {} : { occurrenceIndex }),
      };
    });
    return {
      kind: 'link',
      mode: 'steps',
      mark,
      markIndex: ctx?.markIndex ?? 0,
      frame,
      items,
    };
  }

  const roles = coordinateRoleNames(frame.roles);
  const mapEndpoint = (
    position: Partial<Record<string, IRPlotPositionBinding>>,
    row: DataRecord | undefined,
  ): Array<number> => {
    const mapped = new Array<number>(roles.length);
    for (let i = 0; i < roles.length; i += 1) {
      const role = roles[i];
      const roleScale = frame.roles[role]?.scale;
      const binding = position[role];
      if (roleScale === undefined || binding === undefined) {
        throw new RetikzPlotError('Link endpoint requires role ' + role);
      }
      const value = mapPositionInput(binding, roleScale, row);
      if (!Number.isFinite(value) && !('field' in binding)) {
        throw new RetikzPlotError('Link endpoint cannot map role ' + role);
      }
      mapped[i] = value;
    }
    return mapped;
  };

  if (hasMarkTargets) {
    const compileMixedEndpoint = (endpoint: IRPlotLinkEndpoint, row: DataRecord | undefined): CompiledLinkEndpoint => {
      if ('mark' in endpoint) return { kind: 'mark', reference: endpoint };
      const mapped = mapEndpoint(endpoint, row);
      if (!mapped.every(Number.isFinite)) return { kind: 'missing' };
      const projected = frame.projectPoint(mapped);
      if (projected === null || !projected.every(Number.isFinite)) {
        throw new RetikzPlotError('Link endpoint requires valid mapped-role projection');
      }
      return { kind: 'position', position: [projected[0], projected[1]] };
    };

    const items: Array<CompiledLinkEndpointsItem> = [];
    for (const instance of expanded) {
      const row = instance.kind === 'row' ? instance.row : undefined;
      const occurrenceIndex = instance.kind === 'row' ? rowOffset + instance.transformedIndex : undefined;
      items.push({
        instance,
        ...(occurrenceIndex === undefined ? {} : { occurrenceIndex }),
        from: compileMixedEndpoint(endpoints.from, row),
        to: compileMixedEndpoint(endpoints.to, row),
      });
    }
    if (items.length === 0) return null;

    return {
      kind: 'link',
      mode: 'endpoints',
      mark,
      markIndex: ctx?.markIndex ?? 0,
      items,
    };
  }

  const items: Array<CompiledLinkCommandsItem> = [];
  for (const instance of expanded) {
    const row = instance.kind === 'row' ? instance.row : undefined;
    const occurrenceIndex = instance.kind === 'row' ? rowOffset + instance.transformedIndex : undefined;
    const start = mapEndpoint(endpoints.from as Partial<Record<string, IRPlotPositionBinding>>, row);
    const end = mapEndpoint(endpoints.to as Partial<Record<string, IRPlotPositionBinding>>, row);
    if (!start.every(Number.isFinite) || !end.every(Number.isFinite)) {
      if (row !== undefined && diagnostics?.isEnabled(PlotWarningCode.SkippedPositionDatum)) {
        diagnostics.report({
          code: PlotWarningCode.SkippedPositionDatum,
          channel: !start.every(Number.isFinite) ? 'from' : 'to',
          row,
          rowIndex: occurrenceIndex,
          message: 'Link endpoint field value is missing or unmappable; datum skipped',
        });
      }
      continue;
    }

    let commands: ReadonlyArray<PathCommand>;
    if (projectionMode === ProjectionMode.Screen) {
      const fromPoint = frame.projectPoint(start);
      const toPoint = frame.projectPoint(end);
      if (
        fromPoint === null ||
        toPoint === null ||
        !fromPoint.every(Number.isFinite) ||
        !toPoint.every(Number.isFinite)
      ) {
        throw new RetikzPlotError('Link endpoints require valid mapped-role projection');
      }
      commands = [
        { kind: 'move', to: [fromPoint[0], fromPoint[1]] },
        { kind: 'line', to: [toPoint[0], toPoint[1]] },
      ];
    } else {
      const projected = projectCoordinateSegment(frame, { from: start, to: end }, segmentOptions);
      if (projected === null) {
        throw new RetikzPlotError('Link endpoints require valid mapped-role projection');
      }
      if (isRibbon) assertRibbonCommandsCompatible(projected);
      commands = projected;
    }

    items.push({
      instance,
      ...(occurrenceIndex === undefined ? {} : { occurrenceIndex }),
      commands,
    });
  }

  if (items.length === 0) return null;

  return {
    kind: 'link',
    mode: 'commands',
    mark,
    markIndex: ctx?.markIndex ?? 0,
    items,
  };
};
