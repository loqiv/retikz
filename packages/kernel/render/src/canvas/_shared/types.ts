import type { PaintValue, ScenePrimitive, SceneResource } from '@retikz/core';
import type { PerformanceTraceSink } from '@retikz/foundation';

import type { RenderWarning, RenderWarningFeature } from '../../_shared';

/** Canvas 降级告警所涉及的功能类别 */
export type CanvasFeature = RenderWarningFeature;

/** Canvas renderer 降级告警（与 SVG 共享统一 `RenderWarning` 契约） */
export type CanvasWarning = RenderWarning;

/**
 * 单个图元的动画求值指示
 * @description `mode: 'skip'` 时跳过该图元的全部动画并按静态外观绘制；`mode: 'at'` 时按指定时刻求值，`includeNonAutoplay` 决定是否同时应用手动、可见或事件触发的非自动播放轨道
 */
export type PrimitiveAnimationResolution =
  | {
      /** 动画求值模式：跳过动画并绘制静态外观 */
      mode: 'skip';
    }
  | {
      /** 动画求值模式：按指定时刻采样动画 */
      mode: 'at';
      /** 采样时刻（毫秒） */
      time: number;
      /** 是否同时采样非自动播放轨道（`manual` / `visible` / `{ onEvent }`） */
      includeNonAutoplay: boolean;
    };

/** Canvas 场景绘制选项 */
export type DrawOptions = {
  /** 可选的性能追踪回调，在一次完整绘制后报告访问到的图元数量 */
  trace?: PerformanceTraceSink;
  /** 接收渲染降级告警（统一契约，优先于 `warnUnsupported`）；省略时写入 `console.warn` */
  onWarn?: (warning: RenderWarning) => void;
  /** 接收不支持能力的诊断告警；省略时写入 `console.warn` */
  warnUnsupported?: (warning: CanvasWarning) => void;
  /** 文本图元未指定字体族时使用的默认 CSS `font-family` */
  defaultFontFamily?: string;
  /**
   * 用来解析 `currentColor` 的实际颜色值
   * @description Canvas 无法自动继承 DOM 的 CSS `color`；省略时保留 `currentColor` 原值
   */
  currentColor?: string;
  /**
   * 按图片地址同步读取已解码图片的回调，用于绘制图片填充
   * @description 返回 `null` 时本帧跳过该图片填充，待图片加载完成后由宿主触发重绘；省略时跳过绘制并报告 `'paint'` 告警
   */
  getImage?: (href: string) => CanvasImageSource | null;
  /**
   * 创建指定尺寸离屏 2D 绘图上下文的工厂，用于绘制图案填充和非均匀渐变描边
   * @description 省略或返回 `null` 时，图案填充会跳过并告警，非均匀渐变描边会告警并退回原生近似
   */
  createOffscreen?: (width: number, height: number) => CanvasRenderingContext2D | null;
  /**
   * 将无法静态解析的 CSS 颜色（如 CSS 变量或系统色）归一化为静态颜色的回调，用于合成独立透明度
   * @description 省略或无法归一化时保留原色串
   */
  resolveCssColor?: (color: string) => string;
  /**
   * 动画绘制时刻（毫秒）
   * @description 传入时绘制该时刻的动画帧；省略时绘制静态外观
   */
  time?: number;
  /** 场景根镜头动画的独立绘制时刻（毫秒）；省略时复用 `time` */
  rootAnimationTime?: number;
  /**
   * 按元素 ID 解析单个图元的动画模式与时刻，用于支持按元素独立控制的播放时钟
   * @description 省略时统一使用 `time` 且仅播放自动触发轨道
   */
  resolvePrimitiveAnimation?: (id: string | undefined) => PrimitiveAnimationResolution;
};

/** 内部场景绘制选项，补充资源嵌套渲染时继承的宿主与描边上下文 */
export type SceneDrawOptions = DrawOptions & {
  hostId?: string;
  isResourceContent?: boolean;
  contextStroke?: PaintValue;
};

/** 单次 Canvas 绘制的共享运行时，组合只读上下文、递归绘制能力与可变 pattern 缓存 */
export type CanvasDrawRuntime = {
  context2d: CanvasRenderingContext2D;
  options: SceneDrawOptions;
  resources: ReadonlyMap<string, SceneResource>;
  gradientPatternCache: Map<string, CanvasPattern>;
  tilePatternCache: Map<string, CanvasPattern | undefined>;
  drawPrimitive: (runtime: CanvasDrawRuntime, primitive: ScenePrimitive) => void;
};
