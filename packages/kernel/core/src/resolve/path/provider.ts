import { formatPropertyPath } from '@retikz/foundation';

import type { CanonicalTheme } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import { requireProviderDefinition } from '../../providers';
import { DEFAULT_ARROW_SHAPE } from '../../schemas';
import { resolveMarkStyle } from './mark';
import type {
  CanonicalPath,
  CanonicalPathArrowGeometry,
  CanonicalPathArrow,
  MarkColorSource,
  CanonicalPathMark,
  PathColorSource,
  PathResolution,
  PathResolveContext,
} from './types';

/** 路径描边与箭头接触处的重叠量，以宿主线宽为单位 */
const ARROW_PATH_CONTACT_OVERLAP = 0.5;

type NormalizedPathResolveContext = PathResolveContext & Readonly<{ theme: CanonicalTheme }>;

/** 绑定箭头定义，确定外观、有效尺寸及端点接触与收缩参数 */
const resolveArrowMark = (
  mark: MarkColorSource,
  context: NormalizedPathResolveContext,
  side: 'start' | 'end',
): CanonicalPathArrow => {
  const shape = mark.shape ?? DEFAULT_ARROW_SHAPE;
  const definition = requireProviderDefinition(context.arrowRegistry, shape);
  const shared = resolveMarkStyle(mark, definition, context, {
    capability: 'arrow',
    irPath: [...(context.irPath ?? []), 'arrow', side],
  });
  const { mark: canonicalMark, geometry: sharedGeometry } = shared;
  const { baseSize, resolvedLength, resolvedWidth } = sharedGeometry;
  const tipX = definition.tipX ?? baseSize;
  const contactX = definition.isHollow
    ? definition.lineContactX - canonicalMark.strokeWidth / 2
    : definition.lineContactX;
  const rawOuterInset = definition.outerInset ?? (definition.isHollow ? canonicalMark.strokeWidth / 2 : 0);
  const visualBackX = definition.backX - rawOuterInset;
  const boundaryOuterInset = (rawOuterInset * resolvedLength) / baseSize;
  if (!Number.isFinite(boundaryOuterInset)) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      `Arrow '${shape}' resolved outerInset is non-finite; use smaller outerInset / length / scale values.`,
    );
  }

  if (!Number.isFinite(visualBackX)) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      `Arrow '${shape}' resolved visual back is non-finite; use smaller backX / outerInset values.`,
    );
  }

  const geometry: CanonicalPathArrowGeometry = {
    baseSize,
    tipX,
    visualBackX,
    contactX,
    resolvedLength,
    resolvedWidth,
    boundaryOuterInset,
    // 主路径用 butt cap 绘制；向 marker 内覆盖半个自身描边宽度，避免相切边界分别抗锯齿后出现缝隙
    shrink: ((tipX - contactX) * resolvedLength) / baseSize - ARROW_PATH_CONTACT_OVERLAP,
  };
  if (!Number.isFinite(geometry.shrink)) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      `Arrow '${shape}' resolved shrink is non-finite; use smaller tip/contact/length values.`,
    );
  }

  return { definition, mark: canonicalMark, geometry };
};

/** 解析已声明的起点、终点箭头，并以声明对象为键保存结果 */
const resolveEndpointArrowProviders = (
  arrow: PathColorSource['arrow'],
  context: NormalizedPathResolveContext,
): ReadonlyMap<NonNullable<NonNullable<PathColorSource['arrow']>['start']>, CanonicalPathArrow> => {
  // 按端点声明对象索引的箭头解析结果
  const resolutionMap = new Map<NonNullable<NonNullable<PathColorSource['arrow']>['start']>, CanonicalPathArrow>();
  for (const [side, endpoint] of [
    ['start', arrow?.start],
    ['end', arrow?.end],
  ] as const) {
    if (endpoint !== undefined) resolutionMap.set(endpoint, resolveArrowMark(endpoint, context, side));
  }
  return resolutionMap;
};

/** 绑定端点箭头与沿线标记，过短的路径没有装饰。 */
export const resolvePathDecorations = (
  path: CanonicalPath,
  context: NormalizedPathResolveContext,
): Pick<PathResolution, 'arrowMap' | 'markMap'> => {
  const { children } = path;
  if (children.length < 2 && children[0]?.kind !== 'rectangle') return { arrowMap: new Map(), markMap: new Map() };

  // 按标记声明对象索引的解析结果
  const markMap = new Map<NonNullable<typeof path.marks>[number], CanonicalPathMark>();
  for (const [index, placement] of (path.marks ?? []).entries()) {
    const shape = placement.shape ?? DEFAULT_ARROW_SHAPE;
    const definition = context.markRegistry?.get(shape);
    if (definition === undefined)
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Provider,
        `Unknown provider '${shape}' at ${formatPropertyPath(context.irPath ?? [])}.marks[${index}].shape; available: ${[...(context.markRegistry?.keys() ?? [])].sort().join(', ') || '(none registered)'}.`,
      );
    markMap.set(
      placement,
      resolveMarkStyle(placement, definition, context, {
        capability: 'mark',
        irPath: [...(context.irPath ?? []), 'marks', index],
      }),
    );
  }
  return { arrowMap: resolveEndpointArrowProviders(path.arrow, context), markMap };
};
