import { calculateBoundsOfPrimitives } from '@retikz/core';
import type { CanonicalDropShadow, Scene, ScenePrimitive, SceneResource } from '@retikz/core';

import { compactSvgAttrs } from '../_shared';
import type { SvgNode } from '../_shared';
import { buildPathD } from '../primitives';
import type { SvgPrimitiveBuildContext } from '../primitives';
import { buildPaintDefinition } from './paint';
import { buildShadowDefinition, shadowHash } from './shadow';

/** 收集单份 SVG 文档所需的裁剪、填充与去重投影定义，并在资源展开后汇总 `<defs>` 节点 */
export class SvgDefinitionCollector {
  private readonly definitions = new Map<string, () => SvgNode>();
  private readonly shadows = new Map<string, { shadow: CanonicalDropShadow; primitives: Array<ScenePrimitive> }>();
  private readonly animatedPatterns = new Map<string, boolean>();

  constructor(
    private readonly safeIdPrefix: string,
    private readonly resources: ReadonlyMap<string, SceneResource>,
    private readonly isStatic = false,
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
            attrs: compactSvgAttrs({
              d: buildPathD(resource.path.commands),
              'clip-rule': this.isStatic && resource.path.fillRule === 'nonzero' ? undefined : resource.path.fillRule,
            }),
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
