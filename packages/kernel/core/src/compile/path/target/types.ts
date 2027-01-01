import type { PropertyPath } from '@retikz/foundation';

import type { Transform } from '../../../contract';
import type { CanonicalNodeBoundary, PathResolution } from '../../../resolve';
import type { IRPosition, IRTarget } from '../../../schemas';
import type { CompiledBoundaryGeometry } from '../../boundary';

/** 基于已绑定目标提供的坐标查询与边界裁剪能力 */
export type PathTargetView = {
  /** 读取目标的局部坐标，无法定位时返回 null */
  pointOfTarget: (target: IRTarget, scopeChain: ReadonlyArray<Transform>) => IRPosition | null;
  /** 沿局部坐标 toward 的方向求节点连接面上的点，返回局部坐标 */
  clipTarget: (target: IRTarget, toward: IRPosition, scopeChain: ReadonlyArray<Transform>) => IRPosition | null;
  /** 移除以自动节点目标为起点的折线内部前缀；空数组表示没有外部可见部分 */
  clipPolylineTarget: (
    target: IRTarget,
    points: ReadonlyArray<IRPosition>,
    scopeChain: ReadonlyArray<Transform>,
  ) => Array<IRPosition>;
};

/** 路径目标查询所需的能力绑定和当前坐标系 */
export type PathTargetContext = {
  /** 当前变换链 */
  scopeChain: ReadonlyArray<Transform>;
  /** 当前编译绑定的目标查询能力 */
  targetView: PathTargetView;
};

/** 单个路径目标的坐标与节点绑定结果 */
export type TargetResolution = {
  /** 参与绑定的目标，可能已由相对偏移转换为坐标 */
  target: IRTarget;
  /** 当前作用域中的局部坐标，无法定位时为 null */
  point: IRPosition | null;
  /** 直接引用的节点或作用域边界查询上下文，坐标目标不设置 */
  geometry?: CompiledBoundaryGeometry;
  /** 目标引用的声明来源 */
  irPath?: PropertyPath;
  /** 节点目标选用的连接面，普通坐标目标不设置 */
  canonicalBoundary?: CanonicalNodeBoundary;
};

/** 路径解析所需的目标坐标与节点绑定查询能力 */
export type PathTargetResolver = {
  /** 查询目标在当前作用域中的局部坐标，无法定位时返回 null */
  pointOfTarget: (target: IRTarget, scopeChain: ReadonlyArray<Transform>) => IRPosition | null;
  /** 查询目标坐标及所引用的节点与连接面，返回空值时改用坐标查询 */
  bindTarget?: (target: IRTarget, scopeChain: ReadonlyArray<Transform>) => TargetResolution | null;
};

/** 完成声明解析和目标几何绑定的路径 */
export type BoundPathResolution = PathResolution & {
  /** 按目标来源路径索引的绑定 */
  targetMap: ReadonlyMap<string, TargetResolution>;
};
