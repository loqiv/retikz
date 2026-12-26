import {
  AnimationProperty,
  calculateArrowMarkerTransforms,
  calculateBoundsOfPrimitives,
  getPathArrowPlacement,
} from '@retikz/core';
import type {
  CanonicalDropShadow,
  IRAnimationTrack,
  PaintValue,
  Scene,
  ScenePrimitive,
  SceneResource,
} from '@retikz/core';
import type { PerformanceTraceSink } from '@retikz/foundation';

import { evaluateTrack, isAutoplayTrigger } from '../../_animation';
import { getSceneResourceMap, countScenePrimitiveOccurrences, RenderTracePhase, RenderTraceUnit } from '../../_shared';
import { bakeCameraSnapshot, bakePrimitiveSnapshot, SvgAnimationCollector } from '../animation';
import { buildPathD } from '../path-d-builder';
import { buildTransform } from '../transform-builder';
import type { SvgNode } from '../types';
import { formatViewBox, toSafeSvgToken } from '../utils';
import { buildPaintDefinition } from './paint-defs';
import type { SvgPrimitiveBuildContext } from './prim';
import { buildPrimitive, buildPrimitiveNodes } from './prim';
import { buildShadowDefinition, shadowHash } from './shadow-defs';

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

/** 收集单份 SVG 文档所需的裁剪、填充与去重投影定义，并在资源展开后汇总 `<defs>` 节点 */
class SvgDefinitionCollector {
  private readonly definitions = new Map<string, () => SvgNode>();
  private readonly shadows = new Map<string, { shadow: CanonicalDropShadow; primitives: Array<ScenePrimitive> }>();
  private readonly animatedPatterns = new Map<string, boolean>();

  constructor(
    private readonly safeIdPrefix: string,
    private readonly resources: ReadonlyMap<string, SceneResource>,
  ) {}

  /** 按需登记裁剪路径资源并返回 `url(#...)` 引用 */
  clipRefUrl(resourceId: string): string {
    const id = `retikz-clip-${this.safeIdPrefix}-${resourceId}`;
    const resource = this.resources.get(resourceId);
    if (resource?.kind === 'clip' && !this.definitions.has(id)) {
      this.definitions.set(id, () => ({
        tag: 'clipPath',
        attrs: { id },
        children: [
          {
            tag: 'path',
            attrs: { d: buildPathD(resource.path.commands), 'clip-rule': resource.path.fillRule },
          },
        ],
      }));
    }
    return `url(#${id})`;
  }

  /** 按需登记填充资源并返回带实例前缀的 `url(#...)` 引用；含动画的图案按宿主隔离 */
  paintRefUrl(resourceId: string, suffix: string, resourceContext: () => SvgPrimitiveBuildContext): string {
    const resource = this.resources.get(resourceId);
    const id = `retikz-paint-${this.safeIdPrefix}-${resourceId}${this.patternHasAnimations(resourceId) ? suffix : ''}`;
    if (resource?.kind === 'paint' && !this.definitions.has(id)) {
      this.definitions.set(id, () => buildPaintDefinition(resource, id, resourceContext()));
    }
    return `url(#${id})`;
  }

  /** 按投影内容去重登记引用图元并返回滤镜 ID */
  shadowIdFor(shadow: CanonicalDropShadow, primitive: ScenePrimitive): string {
    const id = `retikz-shadow-${this.safeIdPrefix}-${shadowHash(shadow)}`;
    // userSpaceOnUse 在图元自身的坐标系中求值，不能套用父组变换或椭圆的 SVG rotate
    const local = primitive.type === 'ellipse' && primitive.rotate ? { ...primitive, rotate: 0 } : primitive;
    const entry = this.shadows.get(id);
    if (entry) entry.primitives.push(local);
    else this.shadows.set(id, { shadow, primitives: [local] });
    return id;
  }

  /** 展开全部资源定义并汇总投影边界后生成 `<defs>` 节点；无定义时返回 `undefined` */
  buildDefsNode(scene: Scene): SvgNode | undefined {
    const definitionNodes: Array<SvgNode> = [];
    for (const build of this.definitions.values()) definitionNodes.push(build());
    // 图案资源也可能引用同一投影，等它们展开后再合并所有引用处的局部绘制边界
    for (const [id, { shadow, primitives }] of this.shadows) {
      const local = calculateBoundsOfPrimitives(primitives, scene.resources);
      definitionNodes.push(buildShadowDefinition(shadow, id, scene.layout, local));
    }
    return definitionNodes.length ? { tag: 'defs', attrs: {}, children: definitionNodes } : undefined;
  }

  private patternHasAnimations(resourceId: string): boolean {
    const cached = this.animatedPatterns.get(resourceId);
    if (cached !== undefined) return cached;
    const resource = this.resources.get(resourceId);
    if (resource?.kind !== 'paint' || !('tile' in resource)) return false;
    this.animatedPatterns.set(resourceId, false);
    const has = resource.tile.motif.some(child => this.primitiveHasAnimations(child));
    this.animatedPatterns.set(resourceId, has);
    return has;
  }

  private primitiveHasAnimations(primitive: ScenePrimitive): boolean {
    if (primitive.animations !== undefined && primitive.animations.length > 0) return true;
    if (primitive.type === 'group') return primitive.children.some(child => this.primitiveHasAnimations(child));
    if (primitive.type === 'text') return false;
    if (
      typeof primitive.fill === 'object' &&
      primitive.fill.kind === 'resourceRef' &&
      this.patternHasAnimations(primitive.fill.id)
    ) {
      return true;
    }
    if (
      typeof primitive.stroke === 'object' &&
      primitive.stroke.kind === 'resourceRef' &&
      this.patternHasAnimations(primitive.stroke.id)
    ) {
      return true;
    }
    if (primitive.type === 'path') {
      return (
        (primitive.arrowStart?.marker.some(child => this.primitiveHasAnimations(child)) ?? false) ||
        (primitive.arrowEnd?.marker.some(child => this.primitiveHasAnimations(child)) ?? false)
      );
    }
    return false;
  }
}

/** 将场景构建为 SVG 内容节点列表（含可选 `<style>`、`<defs>` 与图元，不含外层 `<svg>`） */
const buildSvgFragment = (scene: Scene, options: SvgDocumentOptions): Array<SvgNode> => {
  const safeIdPrefix = toSafeSvgToken(options.idPrefix);
  const defsCollector = new SvgDefinitionCollector(safeIdPrefix, getSceneResourceMap(scene));

  // 给定 snapshotAt 时烘焙静态截帧，否则按 animate 开关决定是否收集实时动画
  const snapshotAt = options.snapshotAt;
  const snapshotOptions = snapshotAt !== undefined ? { snapshotAt, onWarn: options.onAnimationWarn } : undefined;
  const collector =
    snapshotOptions === undefined && options.animate !== false
      ? new SvgAnimationCollector({ idPrefix: safeIdPrefix, onWarn: options.onAnimationWarn })
      : undefined;
  const decorate =
    snapshotOptions !== undefined
      ? (node: SvgNode, prim: ScenePrimitive) => bakePrimitiveSnapshot(node, prim, snapshotOptions)
      : collector !== undefined
        ? (node: SvgNode, prim: ScenePrimitive) => collector.decorate(node, prim)
        : undefined;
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
        : primitive => (primitive.id === undefined || primitive.id === hostId ? ctx : contextFor(primitive.id)),
      decorate,
      clipRefUrl: id => defsCollector.clipRefUrl(id),
      arrowContentFor: primitive => {
        const children: Array<SvgNode> = [];
        let effectiveStrokeWidth = primitive.strokeWidth ?? 1;
        let effectiveStroke: PaintValue | undefined =
          typeof primitive.stroke === 'object' && primitive.stroke.kind === 'contextStroke'
            ? contextStroke
            : primitive.stroke;

        // 静态截帧时与 Canvas 一致：先求值路径的 stroke / strokeWidth 轨道，使箭头颜色与缩放同步
        if (options.snapshotAt !== undefined && primitive.animations?.length) {
          for (const track of primitive.animations) {
            if (!isAutoplayTrigger(track)) continue;
            if (track.property !== AnimationProperty.Stroke && track.property !== AnimationProperty.StrokeWidth)
              continue;
            const evaluated = evaluateTrack(track, options.snapshotAt);
            if (!evaluated) continue;
            if (track.property === AnimationProperty.Stroke) effectiveStroke = String(evaluated.value);
            else effectiveStrokeWidth = Number(evaluated.value);
          }
        }

        // 实时动画时将路径的 stroke 动画同步投影到使用 contextStroke 的箭头图元
        const liveStrokeTracks: Array<IRAnimationTrack> =
          options.snapshotAt === undefined && options.animate !== false && primitive.animations?.length
            ? primitive.animations.filter(track => track.property === AnimationProperty.Stroke)
            : [];

        const syncArrowAnimations = (child: ScenePrimitive): ScenePrimitive => {
          if (liveStrokeTracks.length === 0) return child;
          if (child.type === 'group') return { ...child, children: child.children.map(syncArrowAnimations) };
          if (child.type === 'text') return child;
          const inherited: Array<IRAnimationTrack> = [];
          if (typeof child.fill === 'object' && child.fill.kind === 'contextStroke') {
            for (const track of liveStrokeTracks) {
              inherited.push({ ...track, property: AnimationProperty.Fill } as IRAnimationTrack);
            }
          }
          if (typeof child.stroke === 'object' && child.stroke.kind === 'contextStroke') {
            inherited.push(...liveStrokeTracks);
          }
          if (inherited.length === 0) return child;
          return { ...child, animations: [...(child.animations ?? []), ...inherited] };
        };

        const arrowHostId = isResourceContent ? hostId : (primitive.id ?? hostId);
        for (const [spec, end] of [
          [primitive.arrowStart, 'start'],
          [primitive.arrowEnd, 'end'],
        ] as const) {
          if (!spec) continue;
          const placement = getPathArrowPlacement(primitive.commands, end);
          if (!placement) continue;
          children.push({
            tag: 'g',
            attrs: {
              transform: buildTransform(calculateArrowMarkerTransforms(spec, placement, effectiveStrokeWidth), n => n),
              ...(spec.opacity === undefined ? {} : { opacity: spec.opacity }),
            },
            children: spec.marker.map(child =>
              buildPrimitive(syncArrowAnimations(child), contextFor(arrowHostId, true, effectiveStroke ?? 'none')),
            ),
          });
        }
        return children;
      },
      paintRefUrl: resourceId => defsCollector.paintRefUrl(resourceId, suffix, resourceContext),
      shadowIdFor: (shadow, primitive) => defsCollector.shadowIdFor(shadow, primitive),
    };
    return ctx;
  };
  const context = contextFor();
  let prims = buildPrimitiveNodes(scene.primitives, context);
  if (snapshotAt !== undefined) prims = bakeCameraSnapshot(prims, scene, snapshotAt);
  else if (collector !== undefined) prims = collector.wrapCamera(prims, scene);
  const defs = defsCollector.buildDefsNode(scene);
  const style = collector?.styleNode();

  // 子节点顺序：先 <style>（动画样式），再 <defs>（共享资源），最后场景图元
  const head: Array<SvgNode> = [];
  if (style) head.push(style);
  if (defs) head.push(defs);

  return [...head, ...prims];
};

/**
 * 将场景构建为完整的 `<svg>` 描述树（含 `viewBox`、`<defs>` 与全部图元）
 * @description 返回的根节点不包含 `width`、`height` 或类名等宿主属性，由上层渲染器或序列化器按需补充
 * @param scene 待渲染的场景对象
 * @param options ID 前缀、字体、动画与性能追踪等构建配置
 * @returns 根 `<svg>` 描述节点
 */
export const buildSvgDocument = (scene: Scene, options: SvgDocumentOptions): SvgNode => {
  const document: SvgNode = {
    tag: 'svg',
    attrs: {
      viewBox: formatViewBox(scene.layout),
      ...(options.defaultFontFamily ? { 'font-family': options.defaultFontFamily } : {}),
    },
    children: buildSvgFragment(scene, options),
  };
  if (options.trace !== undefined) {
    const visited = countScenePrimitiveOccurrences(scene.primitives);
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
