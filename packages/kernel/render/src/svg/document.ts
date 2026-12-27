import type { PaintValue, Scene, ScenePrimitive } from '@retikz/core';
import type { PerformanceTraceSink } from '@retikz/foundation';

import { getSceneResourceMap, RenderTracePhase, RenderTraceUnit } from '../_shared';
import type { RenderWarning } from '../_shared';
import { SvgOutputMode, toSafeSvgToken } from './_shared';
import type { SvgNode } from './_shared';
import { bakeCameraSnapshot, bakePrimitiveSnapshot, SvgAnimationCollector } from './animation';
import { SvgDefinitionCollector } from './defs';
import { buildPathArrowNodes, buildPrimitive, buildPrimitiveNodes } from './primitives';
import type { SvgPrimitiveBuildContext } from './primitives';
import { optimizeStaticGroups, shareSvgPaths, SvgStaticFontCollector } from './static';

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
  /** 统一渲染降级告警回调（如无描边的 `pathDraw`、未注册缓动或静态模式交互轨道降级）；省略时仅在开发环境输出到 `console.warn` */
  onWarn?: (warning: RenderWarning) => void;
  /**
   * 静态截帧时刻（毫秒）；指定后将自动播放轨道在该时刻的取值烘焙为静态属性或变换（交互轨道保留静态原貌），覆盖 `animate`
   * @description 适用于 SSR 封面帧、缩略图或静态截图
   */
  snapshotAt?: number;
  /** 性能统计回调，记录完整 SVG 文档构建访问的场景图元数量 */
  trace?: PerformanceTraceSink;
  /**
   * SVG 输出模式；需要客户端水合或保留式增量对账时使用默认 `'hydratable'`，导出离线独立文件时使用 `'static'`
   * @default SvgOutputMode.Hydratable
   */
  mode?: SvgOutputMode;
};

/** 将场景构建为 SVG 内容节点列表（按 `<style>`、`<defs>`、场景图元顺序排布，不含外层 `<svg>`），同时统计主树访问图元数与静态提升字体 */
const buildSvgFragment = (
  scene: Scene,
  options: SvgDocumentOptions,
): { children: Array<SvgNode>; visited: number; rootFontFamily: string | undefined } => {
  // 1. 准备模式、资源收集器、动画收集器与静态主字体收集器（静态截帧优先，其次按 animate 开关收集实时动画）
  const mode = options.mode ?? SvgOutputMode.Hydratable;
  const isStatic = mode === SvgOutputMode.Static;
  const safeIdPrefix = toSafeSvgToken(options.idPrefix);
  const snapshotAt = options.snapshotAt;
  const defsCollector = new SvgDefinitionCollector(safeIdPrefix, getSceneResourceMap(scene), {
    isStatic,
    isolateAnimatedPatterns: !isStatic && snapshotAt === undefined && options.animate !== false,
  });
  const { onWarn } = options;
  const onAnimationWarn =
    onWarn !== undefined ? (message: string) => onWarn({ backend: 'svg', feature: 'animation', message }) : undefined;
  const snapshotOptions = snapshotAt !== undefined ? { snapshotAt, onWarn: onAnimationWarn } : undefined;
  const animationCollector =
    snapshotOptions === undefined && options.animate !== false
      ? new SvgAnimationCollector({ idPrefix: safeIdPrefix, onWarn: onAnimationWarn, isStatic })
      : undefined;
  const decorate =
    snapshotOptions !== undefined
      ? (node: SvgNode, prim: ScenePrimitive) => bakePrimitiveSnapshot(node, prim, snapshotOptions)
      : animationCollector !== undefined
        ? (node: SvgNode, prim: ScenePrimitive) => animationCollector.decorate(node, prim)
        : undefined;
  const fontCollector = isStatic && !options.defaultFontFamily ? new SvgStaticFontCollector() : undefined;
  const onTextFont =
    fontCollector !== undefined
      ? (node: SvgNode, fontFamily: string | undefined, blocksAutoHoist: boolean) =>
          fontCollector.record(node, fontFamily, blocksAutoHoist)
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
      mode,
      defaultFontFamily: options.defaultFontFamily,
      animate: options.animate,
      snapshotAt,
      onTextFont,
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
          isStatic,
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

  // 4. 先展开全部资源定义（触发图案子图元的动画与字体收集），再读取完整 <style>，按 <style> → <defs> → 正文拼装
  const defs = defsCollector.buildDefsNode(scene);
  const style = animationCollector?.styleNode();
  const head: Array<SvgNode> = [];
  if (style) head.push(style);
  if (defs) head.push(defs);

  // 5. 静态模式后处理：安全主字体提升 → 分组不动点优化（含图案 motif）→ 正文路径 <defs>/<use> 共享
  const rootFontFamily = options.defaultFontFamily ?? fontCollector?.apply();
  if (isStatic) {
    primitives = optimizeStaticGroups(primitives);
    if (defs?.children !== undefined) {
      for (const defChild of defs.children) {
        if (typeof defChild !== 'string' && defChild.tag === 'pattern' && defChild.children !== undefined) {
          defChild.children = optimizeStaticGroups(
            defChild.children.filter((child): child is SvgNode => typeof child !== 'string'),
          );
        }
      }
    }
  }

  const children = head.length > 0 ? [...head, ...primitives] : primitives;
  if (isStatic) shareSvgPaths(children, safeIdPrefix, defs);

  return { children, visited, rootFontFamily };
};

/**
 * 将场景构建为完整的 `<svg>` 描述树（含 `viewBox`、`<defs>` 与全部图元）
 * @description 返回的根节点不包含 `width`、`height` 或类名等宿主属性，由上层渲染器或序列化器按需补充
 * @param scene 待渲染的场景对象
 * @param options ID 前缀、输出模式、字体、动画与性能追踪等构建配置
 * @returns 根 `<svg>` 描述节点
 */
export const buildSvgDocument = (scene: Scene, options: SvgDocumentOptions): SvgNode => {
  const { layout } = scene;
  const { children, visited, rootFontFamily } = buildSvgFragment(scene, options);
  const document: SvgNode = {
    tag: 'svg',
    attrs: {
      viewBox: `${layout.x} ${layout.y} ${layout.width} ${layout.height}`,
      ...(rootFontFamily ? { 'font-family': rootFontFamily } : {}),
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
