import { calculatePathBounds, DrawableInstanceSchema } from '@retikz/core';
import type { CompositeDefinition, IRPath, IRScope, IRStep, IRTransform, LayoutChildHandle } from '@retikz/core';
import { pickDefined } from '@retikz/foundation';
import { centerOfBounds, isFiniteBoundsRect, rectToBounds } from '@retikz/math';
import type { Position } from '@retikz/math';

import { layoutSingleChild } from '../_shared/child';
import { buildOutline, buildSections, buildSpine, buildWidths, capCommands, edgeCommands } from './geometry';
import type { RibbonOutline } from './geometry';
import { layoutRibbonLabel } from './label';
import type { RibbonLabelGeometry } from './label';
import { resolveRibbon } from './resolve';
import { ribbonError } from './shared';
import type { CanonicalRibbon, ParsedRibbon, RibbonLabel } from './types';

const HOST_KEYS = Object.keys(DrawableInstanceSchema.shape) as Array<keyof typeof DrawableInstanceSchema.shape>;

/** 布局请求之间复用几何及路径，测量推迟到子项声明时 */
type RibbonStructure = {
  host: IRScope;
  annotations?: RibbonLabelGeometry & { labels: Array<RibbonLabel> };
};

type RibbonComposite = CompositeDefinition<ParsedRibbon, RibbonStructure, LayoutChildHandle>;

const pathStep = (command: RibbonOutline['commands'][number]): IRStep =>
  command.kind === 'close' ? { type: 'step', kind: 'cycle' } : { type: 'step', ...command };

const isFinitePosition = ([x, y]: Position): boolean => Number.isFinite(x) && Number.isFinite(y);

const hasFiniteCommands = (commands: RibbonOutline['commands']): boolean => {
  for (const command of commands) {
    switch (command.kind) {
      case 'close':
        break;
      case 'move':
      case 'line':
        if (!isFinitePosition(command.to)) return false;
        break;
      case 'cubic':
        if (!isFinitePosition(command.to) || !isFinitePosition(command.control1) || !isFinitePosition(command.control2))
          return false;
        break;
      case 'arc':
        if (
          !isFinitePosition(command.center) ||
          !Number.isFinite(command.radius) ||
          !Number.isFinite(command.startAngle) ||
          !Number.isFinite(command.endAngle)
        )
          return false;
        break;
    }
  }
  return commands.length > 0;
};

const ribbonPaths = ({ style, strokeSides }: CanonicalRibbon, outline: RibbonOutline): Array<IRPath> => {
  const split = strokeSides !== 'all' && style.stroke !== 'none';
  const paths: Array<IRPath> = [
    {
      type: 'path',
      children: outline.commands.map(pathStep),
      style: split ? { ...style, stroke: 'none' } : style,
    },
  ];
  if (!split) return paths;
  const strokeOnly = { ...style, fill: 'none' } as const;
  if (strokeSides === 'edges') {
    for (const side of ['left', 'right'] as const) {
      paths.push({
        type: 'path',
        children: edgeCommands(outline.edges, side).map(pathStep),
        style: strokeOnly,
      });
    }
  } else {
    for (const key of ['start', 'end'] as const) {
      paths.push({
        type: 'path',
        children: capCommands(outline, key).map(pathStep),
        style: strokeOnly,
      });
    }
  }
  return paths;
};

/** 与 Core Path 共用先缩放再旋转的顺序，显式 pivot 排除标签和描边 */
const hostTransforms = ({ rotate, scale }: CanonicalRibbon, pivot: Position): Array<IRTransform> => {
  const transforms: Array<IRTransform> = [];
  if (rotate !== undefined) transforms.push({ kind: 'rotate', degrees: rotate, pivot });
  if (scale !== undefined) transforms.push({ kind: 'scale', ...scale, pivot });
  return transforms;
};

/** 一次性构造路径子树，保持宿主身份和交互属性只出现在外层作用域 */
export const prepareRibbon: RibbonComposite['prepare'] = (source, context) => {
  // Core 单独传递复合组件的类名，并在放置时向宿主应用 paintOnly 和 pointerEvents
  const props = pickDefined(source, HOST_KEYS);
  if (context.classes.length) props.class = [...context.classes];
  const { ribbon, labels } = resolveRibbon(source, context.withScope(props).defaults.path?.style);
  const spine = buildSpine(ribbon);
  const geometry = buildSections(ribbon, spine, buildWidths(ribbon, spine));
  const outline = buildOutline(ribbon, geometry);
  let transforms: Array<IRTransform> = [];
  if (ribbon.rotate !== undefined || ribbon.scale !== undefined) {
    const bounds = calculatePathBounds(outline.commands);
    if (!bounds || !isFiniteBoundsRect(bounds))
      throw ribbonError(['end'], 'The ribbon must have finite outline bounds.');
    transforms = hostTransforms(ribbon, centerOfBounds(rectToBounds(bounds)));
  } else if (!hasFiniteCommands(outline.commands)) {
    throw ribbonError(['end'], 'The ribbon must have finite outline bounds.');
  }
  const host: IRScope = {
    type: 'scope',
    ...props,
    ...(transforms.length ? { transforms } : {}),
    children: ribbonPaths(ribbon, outline),
  };
  return labels.length ? { host, annotations: { ribbon, geometry, outline, labels } } : { host };
};

/** 所有提案共用一个宿主句柄，只有实际声明标签时才发起测量 */
export const layoutRibbon: RibbonComposite['layout'] = (input, request, context) => {
  const { host, annotations } = input;
  const child = context.getOrCreateChild('body', () => {
    if (!annotations) return host;
    const scoped = context.withScope(host);
    const nodes = annotations.labels.map(label => layoutRibbonLabel(annotations, label, scoped));
    return { ...host, children: [...host.children, ...nodes] };
  });
  return layoutSingleChild(child, request, context);
};
