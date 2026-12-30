import type { IRAxisLineTarget, IRNodeTarget, IRStep, IRTarget, PathStepTargetSlot } from '@retikz/core';
import { mapPathStepToIR } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import type { Position } from '@retikz/math';

import type { CoordinateFrame, MarkInstance } from '../../../contract';
import { coordinateRoleNames } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { mapPositionInput } from '../../../providers';
import type { IRPlotLinkMark, IRPlotLinkStepTarget, IRPlotMarkTarget, IRPlotPositionEncoding } from '../../../schemas';
import type { CoreMarkLoweringContext } from '../types';

/** 构造单图元只读环境绑定的步骤下沉函数（无可变闭合游标，支持可重入/异步安全调用） */
export const makeLinkStepsLowerer = (
  mark: IRPlotLinkMark,
  frame: CoordinateFrame,
  context?: CoreMarkLoweringContext,
): ((instance: MarkInstance) => Array<IRStep>) => {
  const steps = 'steps' in mark.encodings ? mark.encodings.steps : [];
  const roles = coordinateRoleNames(frame.roles);

  const projectPosition = (position: IRPlotPositionEncoding, row: DataRecord | undefined): Position => {
    const mapped = new Array<number>(roles.length);
    for (let i = 0; i < roles.length; i += 1) {
      const role = roles[i];
      const scale = frame.roles[role]?.scale;
      const input = position[role];
      if (scale === undefined || input === undefined) throw new RetikzPlotError(`Missing link step role ${role}`);
      mapped[i] = mapPositionInput(input, scale, row);
    }
    const projected = mapped.every(Number.isFinite) ? frame.projectPoint(mapped) : null;
    if (projected === null || !projected.every(Number.isFinite))
      throw new RetikzPlotError('Invalid link step projection');
    return projected;
  };

  const referenceMarkTarget = (
    value: IRPlotMarkTarget,
    slot: string,
    instance: MarkInstance,
    stepIndex: number,
  ): IRNodeTarget => {
    if (context?.targets === undefined) throw new RetikzPlotError('Mark target resolution requires a plot view');
    return context.targets.reference(value, instance, {
      markType: mark.type,
      markId: mark.id,
      markIndex: context.markIndex,
      role: `steps.${stepIndex}.${slot}`,
      ...(instance.kind === 'row' ? { kind: 'row', transformedIndex: instance.transformedIndex } : { kind: 'single' }),
    });
  };

  return (instance: MarkInstance): Array<IRStep> => {
    const row = instance.kind === 'row' ? instance.row : undefined;
    const result = new Array<IRStep>(steps.length);

    for (let stepIndex = 0; stepIndex < steps.length; stepIndex += 1) {
      const mappers = {
        target: (value: IRPlotLinkStepTarget, slot: PathStepTargetSlot): IRTarget => {
          if ('x' in value) return projectPosition(value, row);
          if ('mark' in value) return referenceMarkTarget(value, slot, instance, stepIndex);
          return value;
        },
        control: (value: Position | IRPlotPositionEncoding): Position =>
          'x' in value ? projectPosition(value, row) : value,
        axisTarget: (
          value: IRAxisLineTarget | IRPlotPositionEncoding | IRPlotMarkTarget,
          slot: 'to',
        ): IRAxisLineTarget => {
          if ('x' in value) return projectPosition(value, row);
          if ('mark' in value) return referenceMarkTarget(value, slot, instance, stepIndex);
          return value;
        },
      };

      try {
        result[stepIndex] = mapPathStepToIR(steps[stepIndex], mappers);
      } catch (cause) {
        throw new RetikzPlotError(
          `Link mark "${mark.id ?? context?.markIndex}" step ${stepIndex} row ${instance.kind === 'row' ? instance.transformedIndex : 'single'} failed`,
          { cause },
        );
      }
    }

    return result;
  };
};
