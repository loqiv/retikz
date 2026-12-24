import type { IRAxisLineTarget, IRStep, IRTarget } from '@retikz/core';
import type { Position } from '@retikz/math';

import type { CoordinateFrame, MarkInstance, MarkLoweringContext } from '../../../contract';
import { mapPositionInput } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotLinkMark, IRPlotLinkStepTarget, IRPlotPositionEncoding } from '../../../schemas';

/** 投影数据位置并将完整步骤交给 Core，构造参数保持绘图空间语义 */
export const lowerLinkSteps = (
  mark: IRPlotLinkMark,
  instance: MarkInstance,
  frame: CoordinateFrame,
  context?: MarkLoweringContext,
): Array<IRStep> => {
  const row = instance.kind === 'row' ? instance.row : undefined;
  const roles = frame.roles;
  const roleScales = frame.roleScales;

  const project = (position: IRPlotPositionEncoding): Position => {
    const mapped = new Array<number>(roles.length);
    for (let i = 0; i < roles.length; i += 1) {
      const role = roles[i];
      const scale = roleScales?.[role];
      const input = position[role as keyof IRPlotPositionEncoding];
      if (scale === undefined || input === undefined) throw new RetikzPlotError(`Missing link step role ${role}`);
      mapped[i] = mapPositionInput(input, scale, row);
    }
    const projected = mapped.every(Number.isFinite) ? frame.projectMappedRoles?.(mapped) : undefined;
    if (projected == null || !projected.every(Number.isFinite))
      throw new RetikzPlotError('Invalid link step projection');
    return projected;
  };

  const resolveTarget = (value: IRPlotLinkStepTarget, stepIndex: number, role: string): IRTarget => {
    if ('x' in value) return project(value);
    if (!('mark' in value)) return value;
    if (context?.targets === undefined) throw new RetikzPlotError('Mark target resolution requires a plot view');
    return context.targets.reference(value, instance, {
      markType: mark.type,
      markId: mark.id,
      markIndex: context.markIndex,
      role: `steps.${stepIndex}.${role}`,
      ...(instance.kind === 'row' ? { kind: 'row', transformedIndex: instance.transformedIndex } : { kind: 'single' }),
    });
  };

  const steps = 'steps' in mark.encodings ? mark.encodings.steps : [];
  const result = new Array<IRStep>(steps.length);
  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    try {
      switch (step.kind) {
        case 'cycle':
        case 'circlePath':
        case 'ellipsePath':
          result[index] = { type: 'step', ...step };
          break;
        case 'curve':
          result[index] = {
            type: 'step',
            ...step,
            to: resolveTarget(step.to, index, 'to'),
            control: 'x' in step.control ? project(step.control) : step.control,
          };
          break;
        case 'cubic':
          result[index] = {
            type: 'step',
            ...step,
            to: resolveTarget(step.to, index, 'to'),
            control1: 'x' in step.control1 ? project(step.control1) : step.control1,
            control2: 'x' in step.control2 ? project(step.control2) : step.control2,
          };
          break;
        case 'arc': {
          const { center, ...arc } = step;
          result[index] = {
            type: 'step',
            ...arc,
            ...(center === undefined ? {} : { center: resolveTarget(center, index, 'center') }),
          };
          break;
        }
        case 'rectangle':
          result[index] = {
            type: 'step',
            ...step,
            from: resolveTarget(step.from, index, 'from'),
            to: resolveTarget(step.to, index, 'to'),
          };
          break;
        case 'smooth':
          result[index] = {
            type: 'step',
            ...step,
            points: step.points.map((point, pointIndex) => resolveTarget(point, index, `points.${pointIndex}`)),
          };
          break;
        case 'axis-line':
          result[index] = {
            type: 'step',
            ...step,
            to: resolveTarget(step.to, index, 'to') as IRAxisLineTarget,
          };
          break;
        default:
          result[index] = { type: 'step', ...step, to: resolveTarget(step.to, index, 'to') };
          break;
      }
    } catch (cause) {
      throw new RetikzPlotError(
        `Link mark "${mark.id ?? context?.markIndex}" step ${index} row ${instance.kind === 'row' ? instance.transformedIndex : 'single'} failed`,
        { cause },
      );
    }
  }
  return result;
};
