import type { Position } from '@retikz/math';
import { DEG_TO_RAD, RAD_TO_DEG, normalizeDegrees } from '@retikz/math';

import type { CanonicalNodeLabel, CanonicalNodeLabelSidePosition } from '../../../resolve';
import type { IRNodeLabel } from '../../../schemas';
import { anchorUnitVectorByAnchor } from '../../../shared';
import { evaluateAnchorReference, evaluateNamedBoundaryAnchor, evaluateAngleBoundaryPoint } from '../../boundary';
import type { BoundaryState, CompiledBoundaryGeometry } from '../../boundary';
import { layoutTextBlock } from '../../text';
import type {
  CompiledNodeLayout,
  MeasuredNodeLabel,
  NodeLabelLayout,
  CompiledNodeLabelPlacement,
  NodeCompileContext,
} from '../types';

/** 节点标签布局输入，向量均为节点局部单位轴 */
type InputLabelBox = {
  /** 决定内外放置、对齐及旋转的边界标签配置 */
  label: Pick<IRNodeLabel, 'rotate' | 'keepUpright' | 'placement' | 'align'>;
  /** 节点局部坐标中的边界采样点 */
  point: Position;
  /** 采样点处朝外的单位法向量 */
  outward: Position;
  /** 采样点处沿边界的单位切向量 */
  tangent: Position;
  /** 已测量的标签文字框宽度 */
  width: number;
  /** 已测量的标签文字框高度 */
  height: number;
  /** 标签文字框与节点边界之间的净距离 */
  distance: number;
};

/** 节点标签边附着方向对应的单位法向量 */
const LABEL_BOUNDARY_DIRECTION = {
  top: [0, -1],
  right: [1, 0],
  bottom: [0, 1],
  left: [-1, 0],
} satisfies Record<CanonicalNodeLabelSidePosition['side'], Position>;

const isLabelSidePosition = (position: CanonicalNodeLabel['position']): position is CanonicalNodeLabelSidePosition =>
  typeof position === 'object';

/** 从 attachment 直接解析 label 放置单位向量 */
const calculateLabelPlacementVector = (position: CanonicalNodeLabel['position']): Position => {
  if (position === 'center') return [1, 0];
  if (isLabelSidePosition(position)) return LABEL_BOUNDARY_DIRECTION[position.side];
  if (typeof position === 'number') {
    const rad = position * DEG_TO_RAD;
    return [Math.cos(rad), Math.sin(rad)];
  }

  return anchorUnitVectorByAnchor[position];
};

/** 从 label 附着方向取得稳定的切线正向 */
const calculateLabelTangentVector = (position: CanonicalNodeLabel['position']): Position => {
  if (isLabelSidePosition(position)) {
    return position.side === 'top' || position.side === 'bottom' ? [1, 0] : [0, 1];
  }

  if (position === 'top' || position === 'bottom') return [1, 0];
  if (position === 'left' || position === 'right') return [0, 1];
  if (position === 'center') return [1, 0];

  const radial = calculateLabelPlacementVector(position);

  return [-radial[1], radial[0]];
};

/** 根据节点外向轴和正向阅读设置计算标签旋转角 */
const calculateLabelRotation = (
  rotate: IRNodeLabel['rotate'],
  keepUpright: boolean | undefined,
  outward: Position,
): number => {
  if (rotate === undefined || rotate === 'none') return 0;

  let degrees =
    typeof rotate === 'number'
      ? rotate
      : Math.atan2(outward[1], outward[0]) * RAD_TO_DEG + (rotate === 'tangent' ? 90 : 0);
  const normalized = normalizeDegrees(degrees);
  if (keepUpright && normalized > 90 && normalized < 270) degrees += 180;

  return degrees;
};

/** 旋转文字布局框沿单位向量的半投影长度 */
const calculateLabelProjectedHalfExtent = (
  vector: Position,
  width: number,
  height: number,
  degrees: number,
): number => {
  const angle = degrees * DEG_TO_RAD;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  return (
    (Math.abs(vector[0] * cos + vector[1] * sin) * width) / 2 +
    (Math.abs(-vector[0] * sin + vector[1] * cos) * height) / 2
  );
};

/** 将已测量文字框放在边界内外，位置和旋转独立计算 */
const placeLabelBox = ({
  label,
  point,
  outward,
  tangent,
  width,
  height,
  distance,
}: InputLabelBox): { center: Position; rotateDeg: number } => {
  const rotateDeg = calculateLabelRotation(label.rotate, label.keepUpright, outward);
  const extent = calculateLabelProjectedHalfExtent(outward, width, height, rotateDeg);
  const offset = (label.placement === 'inside' ? -1 : 1) * (distance + extent);
  const alignment =
    (label.align === 'start' ? 1 : label.align === 'end' ? -1 : 0) *
    calculateLabelProjectedHalfExtent(tangent, width, height, rotateDeg);

  return {
    center: [
      point[0] + outward[0] * offset + tangent[0] * alignment,
      point[1] + outward[1] * offset + tangent[1] * alignment,
    ],
    rotateDeg,
  };
};

/** label 在 node 边界上的附着点 */
export const calculateNodeLabelBorderPoint = (
  layout: CompiledBoundaryGeometry,
  position: CanonicalNodeLabel['position'],
  boundaryState?: BoundaryState,
): Position => {
  if (position === 'center') return [layout.geometry.rect.x, layout.geometry.rect.y];

  // ⚡旋转已为规范化零值时直接消费布局，省去附着点查询的三层对象复制
  const aaLayout: CompiledBoundaryGeometry = Object.is(layout.geometry.rect.rotate, 0)
    ? layout
    : {
        ...layout,
        geometry: { ...layout.geometry, rect: { ...layout.geometry.rect, rotate: 0 } },
      };
  if (isLabelSidePosition(position)) {
    return evaluateAnchorReference(aaLayout, position);
  }

  const options = boundaryState === undefined ? undefined : { state: boundaryState };
  if (typeof position === 'number') {
    return evaluateAngleBoundaryPoint(aaLayout, position, options);
  }

  return evaluateNamedBoundaryAnchor(aaLayout, position, options);
};

/** 将标签相对节点中心的偏移换算为当前布局坐标中的中心点 */
export const calculateNodeLabelCenter = (
  layout: Pick<CompiledNodeLayout, 'geometry'>,
  label: Pick<NodeLabelLayout, 'centerOffset'>,
): Position => [layout.geometry.rect.x + label.centerOffset[0], layout.geometry.rect.y + label.centerOffset[1]];

/** 把已测量 label 解析为相对最终 Node rect 的局部几何 */
export const placeNodeLabel = (
  layout: CompiledBoundaryGeometry,
  label: MeasuredNodeLabel,
  canon: CanonicalNodeLabel,
  boundaryState?: BoundaryState,
): CompiledNodeLabelPlacement => {
  if (canon.position === 'center') {
    return {
      rotateDeg: calculateLabelRotation(canon.rotate, canon.keepUpright, calculateLabelPlacementVector(canon.position)),
      centerOffset: [0, 0],
    };
  }

  const placed = placeLabelBox({
    label: canon,
    point: calculateNodeLabelBorderPoint(layout, canon.position, boundaryState),
    outward: calculateLabelPlacementVector(canon.position),
    tangent: calculateLabelTangentVector(canon.position),
    width: label.lineLayout.width,
    height: label.lineLayout.height,
    distance: canon.distance,
  });

  return {
    rotateDeg: placed.rotateDeg,
    centerOffset: [placed.center[0] - layout.geometry.rect.x, placed.center[1] - layout.geometry.rect.y],
  };
};

/** 计算节点标签的外接四角点，供顶层包围盒与 viewBox 汇总使用 */
export const calculateNodeLabelExtentPoints = (
  layout: Pick<CompiledNodeLayout, 'geometry' | 'labels'>,
): Array<Position> => {
  if (!layout.labels || layout.labels.length === 0) return [];

  const cx = layout.geometry.rect.x;
  const cy = layout.geometry.rect.y;
  const rad = layout.geometry.rect.rotate ?? 0;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const points: Array<Position> = [];

  for (const label of layout.labels) {
    // ⚡以标量中心和角点符号直接生成包络，省去中心坐标与四角偏移的临时数组
    const lx = cx + label.centerOffset[0];
    const ly = cy + label.centerOffset[1];
    const halfW = label.lineLayout.width / 2;
    const halfH = label.lineLayout.height / 2;
    const labelRad = label.rotateDeg * DEG_TO_RAD;
    const labelCos = Math.cos(labelRad);
    const labelSin = Math.sin(labelRad);
    for (let corner = 0; corner < 4; corner++) {
      const offsetX = (corner & 1) === 0 ? -halfW : halfW;
      const offsetY = (corner & 2) === 0 ? -halfH : halfH;
      const px = lx + offsetX * labelCos - offsetY * labelSin;
      const py = ly + offsetX * labelSin + offsetY * labelCos;
      if (rad === 0) {
        points.push([px, py]);
      } else {
        const dx = px - cx;
        const dy = py - cy;
        points.push([cx + dx * cos - dy * sin, cy + dx * sin + dy * cos]);
      }
    }
  }

  return points;
};

/** 测量单个节点附属标签，不读取主体几何或附着配置 */
export const measureNodeLabel = (
  canon: CanonicalNodeLabel,
  context: Pick<NodeCompileContext, 'measureText' | 'texLowering'>,
): MeasuredNodeLabel => {
  const { measureText, texLowering } = context;
  return {
    lineLayout: layoutTextBlock(canon.text.lines, canon.text, {
      measureText,
      lowerTex: texLowering?.lowerTex,
      font: canon.text.font,
      warn: texLowering?.warn,
    }),
  };
};
