import { LayoutAxisProposalKind } from '@retikz/core';
import type {
  CompositeChildHandle,
  CompositeDefinition,
  CompositeLayoutResult,
  CompositeOutputContext,
  CompositeOutput,
  CompositeOutputChild,
  IRNode,
  LayoutChildHandle,
  LayoutProposal,
  LayoutContribution,
} from '@retikz/core';

import { axisPadding, childProposal, surfaceAxisSize, positionSurfaceContent } from './frame';
import type { SurfaceFrame } from './frame';
import type { CanonicalSurface } from './resolve';
import { resolveSurface } from './resolve';
import type { IRSurface } from './schema';

type SurfaceLayoutOutput = { content: LayoutChildHandle; frame: SurfaceFrame };

type Box = Omit<CanonicalSurface, 'namespace' | 'type' | 'child'>;

/** Surface `prepare` 阶段产出的面板配置与唯一内容子项句柄 */
export type SurfaceStructure = { surface: Box; child: CompositeChildHandle };

/** 外观的真实 Scope 层级由 Surface 和具名字段共用 */
export const buildSurfaceLayers = (
  nextContext: Pick<CompositeOutputContext, 'createScope'>,
  surface: Box,
  frame: SurfaceFrame,
  children: ReadonlyArray<CompositeOutputChild>,
  reference?: IRNode,
): CompositeOutput => {
  const { allocationBounds, translation, background, border, clip } = frame;
  const { width, height } = allocationBounds;
  const content = nextContext.createScope(
    {
      zIndex: 0,
      ...(reference && surface.localNamespace ? { localNamespace: true } : {}),
      ...(clip ? { clip } : {}),
    },
    [nextContext.createScope({ transforms: [{ kind: 'translate', ...translation }] }, children)],
  );

  const {
    padding: _padding,
    overflow: _overflow,
    background: _background,
    border: _border,
    cornerRadius: _cornerRadius,
    ...scopeProps
  } = surface;
  void _padding;
  void _overflow;
  void _background;
  void _border;
  void _cornerRadius;

  // 路径外观不参与作用域的命名锚点包络，这里用私有坐标系将内边距与空白分配区纳入具名面板的几何边界
  const envelope =
    scopeProps.id === undefined || reference
      ? []
      : [
          nextContext.createScope({ localNamespace: true }, [
            { type: 'coordinate', id: 'min', position: [0, 0] },
            { type: 'coordinate', id: 'max', position: [width, height] },
          ]),
        ];

  const { id: _id, localNamespace: _localNamespace, ...placement } = scopeProps;
  void _id;
  void _localNamespace;

  return {
    children: [
      nextContext.createScope(reference ? placement : scopeProps, [
        ...(background ? [background] : []),
        ...envelope,
        content,
        ...(border ? [border] : []),
        ...(reference
          ? [
              nextContext.createScope({ defaults: { reset: true } }, [
                {
                  ...reference,
                  shape: reference.shape ?? 'rectangle',
                  rotate: reference.rotate ?? 0,
                  scale: reference.scale ?? 1,
                  layout: { padding: 0, margin: 0, ...reference.layout },
                  style: { fill: 'none', stroke: 'none', ...reference.style },
                },
              ]),
            ]
          : []),
      ]),
    ],
  };
};
type Contribution = Extract<CompositeLayoutResult<never>, { kind: 'contribution' }>;

/** 精确轴短路，其他轴只向子项索取扣除内边距后的尺寸 */
export const surfaceContribution = (
  surface: Box,
  outer: LayoutProposal,
  axis: LayoutContribution['axis'],
  measure: (proposal: LayoutProposal, axis: LayoutContribution['axis']) => LayoutContribution,
): Contribution => {
  const proposal = childProposal(surface.padding, outer);
  const exactX = outer.x.kind === LayoutAxisProposalKind.Exact;
  const exactY = outer.y.kind === LayoutAxisProposalKind.Exact;
  // ⚡父级精确提案已完全决定所查轴尺寸，校验内边距契约后直接返回，跳过子项测量
  if (axis === 'x' && exactX) {
    return { kind: 'contribution', contribution: { axis: 'x', width: outer.x.value } };
  }
  if (axis === 'y' && exactY) {
    return { kind: 'contribution', contribution: { axis: 'y', height: outer.y.value } };
  }
  if (axis === 'both' && exactX && exactY) {
    return {
      kind: 'contribution',
      contribution: { axis: 'both', width: outer.x.value, height: outer.y.value },
    };
  }
  const measureAxis = axis === 'both' ? (exactX ? 'y' : exactY ? 'x' : 'both') : axis;
  const result = measure(proposal, measureAxis);
  if (axis === 'x') {
    return {
      kind: 'contribution',
      contribution: {
        axis: 'x',
        width: surfaceAxisSize(outer.x, result.axis === 'x' ? result.width : 0, axisPadding(surface.padding, 'x')),
      },
    };
  }
  if (axis === 'y') {
    return {
      kind: 'contribution',
      contribution: {
        axis: 'y',
        height: surfaceAxisSize(outer.y, result.axis === 'y' ? result.height : 0, axisPadding(surface.padding, 'y')),
      },
    };
  }
  return {
    kind: 'contribution',
    contribution: {
      axis: 'both',
      width:
        outer.x.kind === LayoutAxisProposalKind.Exact
          ? outer.x.value
          : (result.axis === 'y' ? 0 : result.width) + axisPadding(surface.padding, 'x'),
      height:
        outer.y.kind === LayoutAxisProposalKind.Exact
          ? outer.y.value
          : (result.axis === 'x' ? 0 : result.height) + axisPadding(surface.padding, 'y'),
    },
  };
};

type SurfaceComposite = CompositeDefinition<IRSurface, SurfaceStructure, SurfaceLayoutOutput>;

/** 解析面板配置并准备唯一内容子项的结构句柄 */
export const prepareSurface: SurfaceComposite['prepare'] = (source, context) => {
  const {
    namespace: _namespace,
    type: _type,
    child: _child,
    ...surface
  } = resolveSurface(source, context.theme.tokens.spacing);
  const next = context.withScope(surface);
  return { surface, child: next.getOrCreateChild('content', () => next.selectSourceChild(['child'])) };
};

/** 计算承托面板的尺寸贡献或最终布局与内容平移 */
export const layoutSurface: SurfaceComposite['layout'] = ({ surface, child }, request, context) => {
  const { proposal } = request;
  if (request.kind === 'contribution')
    return surfaceContribution(surface, proposal, request.axis, (inner, axis) => {
      const probe = context.tryMeasureChild(child, inner, axis);
      return probe.kind === 'failed' ? context.raise(probe.failure) : probe.result;
    });
  const result = context.tryLayoutChild(child, childProposal(surface.padding, proposal));
  if (result.kind === 'failed') return context.raise(result.failure);
  const content = result.result;
  const frame = positionSurfaceContent(
    surface,
    proposal,
    context.getAllocationBounds(content),
    context.getSlotSize(content),
  );
  return {
    kind: 'layout',
    layout: {
      allocationBounds: frame.allocationBounds,
      placements: [
        { layout: content, environment: { scopes: [{ transforms: [{ kind: 'translate', ...frame.translation }] }] } },
      ],
      outputInput: { content, frame },
    },
  };
};

/** 按已选定的外框与内容布局组装承托面板的最终 Scope 输出 */
export const composeSurface: SurfaceComposite['compose'] = (
  { surface },
  { outputInput: { content, frame } },
  context,
) => buildSurfaceLayers(context.withScope(surface), surface, frame, [context.placeChild(content)]);
