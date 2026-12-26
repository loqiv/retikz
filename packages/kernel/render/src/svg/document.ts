import type { PaintValue, Scene, ScenePrimitive } from '@retikz/core';
import type { PerformanceTraceSink } from '@retikz/foundation';

import { getSceneResourceMap, RenderTracePhase, RenderTraceUnit } from '../_shared';
import type { RenderWarning } from '../_shared';
import { toSafeSvgToken } from './_shared';
import type { SvgNode } from './_shared';
import { bakeCameraSnapshot, bakePrimitiveSnapshot, SvgAnimationCollector } from './animation';
import { SvgDefinitionCollector } from './defs';
import { buildPathArrowNodes, buildPrimitive, buildPrimitiveNodes } from './primitives';
import type { SvgPrimitiveBuildContext } from './primitives';

/** `buildSvgDocument` 的构建配置 */
export type SvgDocumentOptions = {
  /**
   * 资源 ID 前缀，用于隔离同一页面中多个图表实例的 `<defs>` 资源与 `url(#...)` 引用
   * @description 相同场景配合相同前缀会生成完全一致的 ID（用于 SSR 与客户端水合对齐）
   */
  idPrefix: string;
  /** 根 `<svg>` 的默认字体族；文本图元自身指定的字体族优先 */
  defaultFontFamily?: string;
  /**
   * 是否输出声明式动画；为 `false` 时不生成 `<style>` 或交互动画数据，仅渲染静态原貌
   * @default true
   */
  animate?: boolean;
  /** 统一渲染降级告警回调（优先于 `onAnimationWarn`）；省略时输出到 `console.warn` */
  onWarn?: (warning: RenderWarning) => void;
  /** 动画降级诊断回调（如无描边的 `pathDraw` 或未注册缓动）；省略时输出到 `console.warn` */
  onAnimationWarn?: (message: string) => void;
  /**
   * 静态截帧时刻（毫秒）；指定后将自动播放轨道在该时刻的取值烘焙为静态属性或变换（交互轨道保留静态原貌），覆盖 `animate`
   * @description 适用于 SSR 封面帧、缩略图或静态截图
   */
  snapshotAt?: number;
  /** 性能统计回调，记录完整 SVG 文档构建访问的场景图元数量 */
  trace?: PerformanceTraceSink;
};

/** 将场景构建为 SVG 内容节点列表（按 `<style>`、`<defs>`、场景图元顺序排布，不含外层 `<svg>`），同时统计主树访问图元数 */
const buildSvgFragment = (scene: Scene, options: SvgDocumentOptions): { children: Array<SvgNode>; visited: number } => {
  // 1. 准备资源收集器与动画模式（静态截帧优先，其次按 animate 开关收集实时动画）
  const safeIdPrefix = toSafeSvgToken(options.idPrefix);
  const defsCollector = new SvgDefinitionCollector(safeIdPrefix, getSceneResourceMap(scene));
  const snapshotAt = options.snapshotAt;
  const onAnimationWarn =
    options.onWarn !== undefined
      ? (message: string) => options.onWarn!({ backend: 'svg', feature: 'animation', message })
      : options.onAnimationWarn;
  const snapshotOptions = snapshotAt !== undefined ? { snapshotAt, onWarn: onAnimationWarn } : undefined;
  const animationCollector =
    snapshotOptions === undefined && options.animate !== false
      ? new SvgAnimationCollector({ idPrefix: safeIdPrefix, onWarn: onAnimationWarn })
      : undefined;
  const decorate =
    snapshotOptions !== undefined
      ? (node: SvgNode, prim: ScenePrimitive) => bakePrimitiveSnapshot(node, prim, snapshotOptions)
      : animationCollector !== undefined
        ? (node: SvgNode, prim: ScenePrimitive) => animationCollector.decorate(node, prim)
        : undefined;

  // 2. 构建图元树（按需向 defsCollector 与 animationCollector 登记资源和动画，并顺手累加主树访问计数）
  let visited = 0;
  const contextFor = (
    hostId?: string,
    isResourceContent = false,
    contextStroke?: PaintValue,
  ): SvgPrimitiveBuildContext => {
    const suffix = hostId === undefined ? '' : `-host-${toSafeSvgToken(hostId)}`;
    const resourceContext = (): SvgPrimitiveBuildContext => contextFor(hostId, true, 'currentColor');
    const ctx: SvgPrimitiveBuildContext = {
      hostId,
      contextStroke,
      isResourceContent,
      forPrimitive: isResourceContent
        ? undefined
        : primitive => {
            visited += 1;
            return primitive.id === undefined || primitive.id === hostId ? ctx : contextFor(primitive.id);
          },
      decorate,
      clipRefUrl: id => defsCollector.clipRefUrl(id),
      paintRefUrl: resourceId => defsCollector.paintRefUrl(resourceId, suffix, resourceContext),
      shadowIdFor: (shadow, primitive) => defsCollector.shadowIdFor(shadow, primitive),
      arrowContentFor: primitive => {
        const arrowHostId = isResourceContent ? hostId : (primitive.id ?? hostId);
        return buildPathArrowNodes(primitive, {
          contextStroke,
          animate: options.animate !== false,
          snapshotAt,
          buildMarkerNode: (child, stroke) => buildPrimitive(child, contextFor(arrowHostId, true, stroke)),
        });
      },
    };
    return ctx;
  };
  let primitives = buildPrimitiveNodes(scene.primitives, contextFor());

  // 3. 应用镜头动画或截帧
  if (snapshotAt !== undefined) primitives = bakeCameraSnapshot(primitives, scene, snapshotAt);
  else if (animationCollector !== undefined) primitives = animationCollector.wrapCamera(primitives, scene);

  // 4. 按 <style> → <defs> → 图元正文拼装文档片段
  const head: Array<SvgNode> = [];
  const style = animationCollector?.styleNode();
  const defs = defsCollector.buildDefsNode(scene);
  if (style) head.push(style);
  if (defs) head.push(defs);

  return { children: [...head, ...primitives], visited };
};

/**
 * 将场景构建为完整的 `<svg>` 描述树（含 `viewBox`、`<defs>` 与全部图元）
 * @description 返回的根节点不包含 `width`、`height` 或类名等宿主属性，由上层渲染器或序列化器按需补充
 * @param scene 待渲染的场景对象
 * @param options ID 前缀、字体、动画与性能追踪等构建配置
 * @returns 根 `<svg>` 描述节点
 */
export const buildSvgDocument = (scene: Scene, options: SvgDocumentOptions): SvgNode => {
  const { layout } = scene;
  const { children, visited } = buildSvgFragment(scene, options);
  const document: SvgNode = {
    tag: 'svg',
    attrs: {
      viewBox: `${layout.x} ${layout.y} ${layout.width} ${layout.height}`,
      ...(options.defaultFontFamily ? { 'font-family': options.defaultFontFamily } : {}),
    },
    children,
  };
  if (options.trace !== undefined) {
    try {
      options.trace({
        owner: 'kernel/render/svg',
        phase: RenderTracePhase.Commit,
        unit: RenderTraceUnit.ScenePrimitive,
        outcome: 'full',
        visited,
        reused: 0,
        changed: visited,
      });
    } catch {
      /* 观测失败不影响绘制结果 */
    }
  }

  return document;
};
