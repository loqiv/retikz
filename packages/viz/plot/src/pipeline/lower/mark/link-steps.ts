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

/** 创建单图元复用的步骤下沉器，在逐行循环外复用投影与槽位映射器 */
export const createLinkStepsLowerer = (
  mark: IRPlotLinkMark,
  frame: CoordinateFrame,
  context?: CoreMarkLoweringContext,
): ((instance: MarkInstance) => Array<IRStep>) => {
  const steps = 'steps' in mark.encodings ? mark.encodings.steps : [];
  const roles = coordinateRoleNames(frame.roles);
  let activeInstance: MarkInstance = { kind: 'single' };
  let activeRow: DataRecord | undefined;
  let activeStepIndex = 0;

  const projectPosition = (position: IRPlotPositionEncoding): Position => {
    const mapped = new Array<number>(roles.length);
    for (let i = 0; i < roles.length; i += 1) {
      const role = roles[i];
      const scale = frame.roles[role]?.scale;
      const input = position[role];
      if (scale === undefined || input === undefined) throw new RetikzPlotError(`Missing link step role ${role}`);
      mapped[i] = mapPositionInput(input, scale, activeRow);
    }
    const projected = mapped.every(Number.isFinite) ? frame.projectPoint(mapped) : null;
    if (projected === null || !projected.every(Number.isFinite))
      throw new RetikzPlotError('Invalid link step projection');
    return projected;
  };

  const referenceMarkTarget = (value: IRPlotMarkTarget, slot: string): IRNodeTarget => {
    if (context?.targets === undefined) throw new RetikzPlotError('Mark target resolution requires a plot view');
    return context.targets.reference(value, activeInstance, {
      markType: mark.type,
      markId: mark.id,
      markIndex: context.markIndex,
      role: `steps.${activeStepIndex}.${slot}`,
      ...(activeInstance.kind === 'row'
        ? { kind: 'row', transformedIndex: activeInstance.transformedIndex }
        : { kind: 'single' }),
    });
  };

  const mappers = {
    target: (value: IRPlotLinkStepTarget, slot: PathStepTargetSlot): IRTarget => {
      if ('x' in value) return projectPosition(value);
      if ('mark' in value) return referenceMarkTarget(value, slot);
      return value;
    },
    control: (value: Position | IRPlotPositionEncoding): Position => ('x' in value ? projectPosition(value) : value),
    axisTarget: (value: IRAxisLineTarget | IRPlotPositionEncoding | IRPlotMarkTarget, slot: 'to'): IRAxisLineTarget => {
      if ('x' in value) return projectPosition(value);
      if ('mark' in value) return referenceMarkTarget(value, slot);
      return value;
    },
  };

  return (instance: MarkInstance): Array<IRStep> => {
    activeInstance = instance;
    activeRow = instance.kind === 'row' ? instance.row : undefined;
    const result = new Array<IRStep>(steps.length);

    for (activeStepIndex = 0; activeStepIndex < steps.length; activeStepIndex += 1) {
      try {
        result[activeStepIndex] = mapPathStepToIR(steps[activeStepIndex], mappers);
      } catch (cause) {
        throw new RetikzPlotError(
          `Link mark "${mark.id ?? context?.markIndex}" step ${activeStepIndex} row ${instance.kind === 'row' ? instance.transformedIndex : 'single'} failed`,
          { cause },
        );
      }
    }

    return result;
  };
};
