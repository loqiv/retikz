import type { IRPlotLinkStep, IRPlotLinkStepTarget } from '../../schemas';

/** 枚举单个连接步骤消费的位置目标槽；无目标槽的闭合或圆弧简写步骤返回空数组 */
export const linkStepTargets = (step: IRPlotLinkStep): Array<{ role: string; target: IRPlotLinkStepTarget }> => {
  switch (step.kind) {
    case 'cycle':
    case 'circlePath':
    case 'ellipsePath':
      return [];
    case 'arc':
      return step.center === undefined ? [] : [{ role: 'center', target: step.center }];
    case 'smooth':
      return step.points.map((target, index) => ({ role: `points.${index}`, target }));
    case 'curve':
      return [
        { role: 'to', target: step.to },
        { role: 'control', target: step.control },
      ];
    case 'cubic':
      return [
        { role: 'to', target: step.to },
        { role: 'control1', target: step.control1 },
        { role: 'control2', target: step.control2 },
      ];
    case 'rectangle':
      return [
        { role: 'from', target: step.from },
        { role: 'to', target: step.to },
      ];
    default:
      return [{ role: 'to', target: step.to }];
  }
};
