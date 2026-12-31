import { DEFAULT_EPSILON } from '../constants';
import type { Position, Vector2 } from '../primitives';
import {
  basisToSteps,
  cardinalToCubic,
  CurveInterpolation,
  expandStepPoints,
  interpolateCurve,
  monotoneToCubic,
  naturalToCubic,
} from './curve-interpolation';
import type { CurveInterpolationOptions, InterpolatedCurveStep, StepCurveInterpolation } from './curve-interpolation';
import {
  calculateArcSweep,
  catmullRomToCubic,
  createLengthMeasure,
  normalizeIterationCount,
  projectedCurveRange,
  sampleCurveSegmentAt,
  sliceCurveSegment,
} from './curve-ops';

const DEFAULT_CURVE_SAMPLE_COUNT = 32;

const DEFAULT_CURVE_BISECTION_STEPS = 32;

/** 直线曲线段 */
export type LineCurveSegment = {
  /** 曲线种类 */
  kind: 'line';
  /** 起点 */
  from: Position;
  /** 终点 */
  to: Position;
};

/** 二次贝塞尔曲线段 */
export type QuadraticBezierCurveSegment = {
  /** 曲线种类 */
  kind: 'quadraticBezier';
  /** 起点 */
  from: Position;
  /** 控制点 */
  control: Position;
  /** 终点 */
  to: Position;
};

/** 三次贝塞尔曲线段 */
export type CubicBezierCurveSegment = {
  /** 曲线种类 */
  kind: 'cubicBezier';
  /** 起点 */
  from: Position;
  /** 第一个控制点 */
  control1: Position;
  /** 第二个控制点 */
  control2: Position;
  /** 终点 */
  to: Position;
};

/** 连续三次贝塞尔链中的单段数据（不含起点，起点由上一段终点或首点提供） */
export type CubicSegment = {
  /** 第一个控制点 */
  control1: Position;
  /** 第二个控制点 */
  control2: Position;
  /** 终点 */
  to: Position;
};

/** 圆弧曲线段 */
export type CircularArcCurveSegment = {
  /** 曲线种类 */
  kind: 'arc';
  /** 圆心 */
  center: Position;
  /** 半径 */
  radius: number;
  /** 起始参数角（度） */
  startAngleDeg: number;
  /** 终止参数角（度） */
  endAngleDeg: number;
  /** 是否逆时针扫描；省略时由起止角大小关系决定 */
  counterClockwise?: boolean;
};

/** 椭圆弧曲线段 */
export type EllipseArcCurveSegment = {
  /** 曲线种类 */
  kind: 'ellipseArc';
  /** 椭圆中心 */
  center: Position;
  /** 本地 x 半轴 */
  radiusX: number;
  /** 本地 y 半轴 */
  radiusY: number;
  /**
   * 椭圆相对世界坐标系的旋转角（度）
   * @default 0
   */
  rotationDeg?: number;
  /** 起始参数角（度） */
  startAngleDeg: number;
  /** 终止参数角（度） */
  endAngleDeg: number;
  /** 是否逆时针扫描；省略时由起止角大小关系决定 */
  counterClockwise?: boolean;
};

/** 可参数化采样与切片的曲线段联合类型 */
export type CurveSegment =
  | LineCurveSegment
  | QuadraticBezierCurveSegment
  | CubicBezierCurveSegment
  | CircularArcCurveSegment
  | EllipseArcCurveSegment;

/** 曲线参数采样结果 */
export type CurveSegmentSample = {
  /** 参数位置对应的坐标点 */
  point: Position;
  /** 沿曲线前进方向的单位切线；零导数时回退为 `[1, 0]` */
  tangent: Vector2;
};

/** 曲线长度近似配置 */
export type CurveApproximationOptions = {
  /**
   * 贝塞尔曲线与椭圆弧的等参数折线采样数。向下取整后至少为 1，非安全整数使用默认值，每次折线测量至少分 4 段
   * @default 32
   */
  sampleCount?: number;
};

/** 曲线距离到参数反解的配置 */
export type CurveParameterAtDistanceOptions = CurveApproximationOptions & {
  /** 已按相同 `sampleCount` 计算好的完整曲线长度；省略时即时计算 */
  totalLength?: number;
  /**
   * 二分反解的最大迭代次数。向下取整后至少为 1，非安全整数使用默认值
   * @default 32
   */
  bisectionSteps?: number;
};

/** 圆弧扫描的对齐起止角度 */
export type ArcSweep = Readonly<{
  /** 对齐后的起始角（度） */
  start: number;
  /** 对齐后的终止角（度） */
  end: number;
}>;

export { calculateArcSweep, CurveInterpolation };
export type { CurveInterpolationOptions, InterpolatedCurveStep, StepCurveInterpolation };

/** 可参数化曲线的几何运算集 */
export const curve = {
  /**
   * 计算曲线沿给定向量的精确标量投影极值范围（`min` 与 `max`）
   * @param segment 待投影的曲线段
   * @param axis 投影方向向量，无需单位化
   * @returns 曲线上所有点与 `axis` 点积的最小值和最大值
   * @remarks 复杂度：时间 O(1)，空间 O(1)
   */
  projectedRange: projectedCurveRange,
  /**
   * 用向心 Catmull-Rom 样条（`α = 0.5`）穿过给定控制点序列，转换为连续三次贝塞尔段链
   * @description 输入少于 2 个点时返回空数组；每段终点严格经过下一个输入点
   * @param knots 曲线需依次穿过的控制点序列
   * @param tension 张力系数，用于缩放各段切线长度（典型值为 `1`，值越小曲线越紧绷）
   * @returns 长度为 `knots.length - 1` 的三次贝塞尔段数组
   * @remarks 复杂度：时间 O(n)，空间 O(n)，n 为输入点数
   */
  catmullRomToCubic,
  /**
   * 用基数样条（Cardinal spline）穿过给定控制点序列，转换为连续三次贝塞尔段链
   * @description 输入少于 2 个点时返回空数组；`tension` 默认 `0`（`k = (1 - tension) / 6`，`1` 退化为折线）
   * @param knots 曲线需依次穿过的控制点序列
   * @param tension 张力系数，默认 `0`
   * @returns 长度为 `knots.length - 1` 的三次贝塞尔段数组
   * @remarks 复杂度：时间 O(n)，空间 O(n)，n 为输入点数
   */
  cardinalToCubic,
  /**
   * 用三次均匀 B 样条拟合给定控制点序列，转换为连续直线与三次贝塞尔步列
   * @description 输入少于 2 个点时返回空数组；首尾经过两端点，中间逼近控制多边形
   * @param knots 控制点序列
   * @returns 连续曲线步列（隐式以首点为起点）
   * @remarks 复杂度：时间 O(n)，空间 O(n)，n 为输入点数
   */
  basisToSteps,
  /**
   * 用 Fritsch-Carlson 单调三次插值沿指定主轴拟合给定点列，转换为连续三次贝塞尔段链
   * @description 输入少于 2 个点时返回空数组；保持相邻采样点间的局部单调性
   * @param knots 曲线需依次穿过的控制点序列
   * @param axis 保持单调性的主轴方向（`'x'` 或 `'y'`）
   * @returns 长度为 `knots.length - 1` 的三次贝塞尔段数组
   * @remarks 复杂度：时间 O(n)，空间 O(n)，n 为输入点数
   */
  monotoneToCubic,
  /**
   * 用自然三次样条（两端二阶导数为零）穿过给定控制点序列，转换为连续三次贝塞尔段链
   * @description 输入少于 2 个点时返回空数组；按均匀索引参数求解三对角线性系统
   * @param knots 曲线需依次穿过的控制点序列
   * @returns 长度为 `knots.length - 1` 的三次贝塞尔段数组
   * @remarks 复杂度：时间 O(n)，空间 O(n)，n 为输入点数
   */
  naturalToCubic,
  /**
   * 在二维点列中按指定阶梯模式展开正交转折顶点
   * @description 输入少于 2 个点时返回点列拷贝；`closed` 为 `true` 时追加末点回连首点的中间转折点而不重复首点
   * @param points 原始有序二维点列
   * @param mode 阶梯转折模式（`step`、`stepBefore` 或 `stepAfter`）
   * @param closed 是否展开末点回连首点的闭合阶梯段，默认 `false`
   * @returns 展开后的有序顶点数组
   * @remarks 复杂度：时间 O(n)，空间 O(n)，n 为输入点数
   */
  expandStepPoints,
  /**
   * 按指定插值模式将有序二维点列转换为连续曲线步列
   * @description 输入少于 2 个点时返回空数组；隐式以首点为起点，`closed` 为 `true` 时末步回到首点
   * @param points 有序二维点列
   * @param mode 插值模式，默认 `CurveInterpolation.Linear`
   * @param options 闭合与张力选项
   * @returns 连续直线与三次贝塞尔步列
   * @remarks 复杂度：时间 O(n)，空间 O(n)，n 为输入点数
   */
  interpolate: interpolateCurve,
  /**
   * 在指定归一化参数位置采样曲线坐标与前进方向切线
   * @description 参数会自动夹紧到 `[0, 1]`；零导数时切线回退为 `[1, 0]`
   * @param segment 待采样的曲线段
   * @param parameter 归一化参数（`0` 为起点，`1` 为终点）
   * @returns 采样点与单位切线向量
   * @remarks 复杂度：时间 O(1)，空间 O(1)
   */
  sampleAt: sampleCurveSegmentAt,
  /**
   * 估算曲线段的弧长
   * @description 直线与圆弧直接返回解析长度；贝塞尔曲线与椭圆弧按 `sampleCount` 等参数折线近似；需要高精度或多次复用查询时请使用 `curveMetrics`
   * @param segment 待测量的曲线段
   * @param options 采样配置；默认 `{}`（`sampleCount` 默认 `32`）
   * @returns 曲线估算长度
   * @remarks 复杂度：时间 O(n)，空间 O(1)，n 为有效采样数量
   */
  approximateLength: (segment: CurveSegment, options: CurveApproximationOptions = {}): number =>
    createLengthMeasure(segment, normalizeIterationCount(options.sampleCount, DEFAULT_CURVE_SAMPLE_COUNT))(1),
  /**
   * 将沿曲线的距离反解为归一化参数 `t`
   * @description 与 `approximateLength` 使用一致的离散长度模型；传入 `totalLength` 时须与相同 `sampleCount` 匹配。当二分中点长度与目标距离之差不超过 `DEFAULT_EPSILON` 时提前返回
   * @param segment 用于距离反解的曲线段
   * @param distance 沿曲线的距离，超出范围时自动夹紧到 `[0, totalLength]`
   * @param options 反解配置；默认 `{}`，采用各字段默认值
   * @returns `[0, 1]` 范围内的曲线参数；完整长度非有限或不大于 `DEFAULT_EPSILON` 时返回 `0`
   * @remarks 复杂度：最坏时间 O(b·n)，空间 O(1)，b 为最大二分次数，n 为有效采样数量
   */
  parameterAtDistance: (
    segment: CurveSegment,
    distance: number,
    options: CurveParameterAtDistanceOptions = {},
  ): number => {
    if (distance <= DEFAULT_EPSILON) return 0;

    const sampleCount = normalizeIterationCount(options.sampleCount, DEFAULT_CURVE_SAMPLE_COUNT);
    let measureLength: ((parameter: number) => number) | undefined;
    let totalLength = options.totalLength;
    if (totalLength === undefined) {
      measureLength = createLengthMeasure(segment, sampleCount);
      totalLength = measureLength(1);
    }
    if (!Number.isFinite(totalLength) || totalLength <= DEFAULT_EPSILON) return 0;

    const clampedDistance = Math.max(0, Math.min(totalLength, distance));
    if (totalLength - clampedDistance <= DEFAULT_EPSILON) return 1;
    if (segment.kind === 'line' || segment.kind === 'arc') return clampedDistance / totalLength;

    measureLength ??= createLengthMeasure(segment, sampleCount);
    let lowerParameter = 0;
    let upperParameter = 1;

    const bisectionSteps = normalizeIterationCount(options.bisectionSteps, DEFAULT_CURVE_BISECTION_STEPS);
    for (let index = 0; index < bisectionSteps; index += 1) {
      const middleParameter = (lowerParameter + upperParameter) / 2;
      if (middleParameter === lowerParameter || middleParameter === upperParameter) return middleParameter;
      const middleLength = measureLength(middleParameter);
      if (Math.abs(middleLength - clampedDistance) <= DEFAULT_EPSILON) return middleParameter;
      if (middleLength < clampedDistance) {
        lowerParameter = middleParameter;
      } else {
        upperParameter = middleParameter;
      }
    }

    return (lowerParameter + upperParameter) / 2;
  },
  /**
   * 截取曲线在参数区间 `[fromParameter, toParameter]` 内的保形子段
   * @description 两个参数会先夹紧到 `[0, 1]` 并按升序排列；贝塞尔曲线使用 De Casteljau 精确分割，圆弧与椭圆弧保留原扫描方向
   * @param segment 原始曲线段
   * @param fromParameter 区间一端参数
   * @param toParameter 区间另一端参数
   * @returns 截取后的同类型新曲线段
   * @remarks 复杂度：时间 O(1)，空间 O(1)
   */
  slice: sliceCurveSegment,
};
