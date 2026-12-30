import { calculateBoundsOfPrimitives } from '@retikz/core';
import type {
  CanonicalDropShadow,
  ClipResource,
  PaintResource,
  Scene,
  ScenePrimitive,
  SceneResource,
} from '@retikz/core';

import { hasAnimatedPatternResource } from '../../../_shared';
import { compactSvgAttrs, toSafeSvgToken } from '../_shared';
import type { SvgNode } from '../_shared';
import { buildPathD, buildPrimitiveNode } from '../primitives';
import { buildPaintDefinition } from './paint';
import { buildShadowDefinition, formatShadowHash, isShadowEqual } from './shadow';

type DeferredDefinition =
  | Readonly<{ kind: 'clip'; resource: ClipResource }>
  | Readonly<{ kind: 'paint'; resource: PaintResource; hostId: string | undefined }>;

/** 收集单份 SVG 文档所需的裁剪、填充与去重投影定义，并在资源展开后汇总 `<defs>` 节点 */
export class SvgDefinitionCollector {
  private readonly definitions = new Map<string, DeferredDefinition>();
  private readonly shadows = new Map<string, { shadow: CanonicalDropShadow; primitives: Array<ScenePrimitive> }>();
  private readonly animatedPatterns = new Map<string, boolean>();
  /** ⚡缓存非宿主隔离资源的 `url(#...)` 引用，避免同资源数千次重复做 toSafeSvgToken 与模板拼接 */
  private readonly paintUrlCache = new Map<string, string>();
  private readonly clipUrlCache = new Map<string, string>();
  private readonly isStatic: boolean;
  private readonly isolateAnimatedPatterns: boolean;
  private readonly onPaintWarn?: (message: string) => void;

  constructor(
    private readonly safeIdPrefix: string,
    private readonly resources: ReadonlyMap<string, SceneResource>,
    options?: Readonly<{
      isStatic?: boolean;
      isolateAnimatedPatterns?: boolean;
      onPaintWarn?: (message: string) => void;
    }>,
  ) {
    this.isStatic = options?.isStatic ?? false;
    this.isolateAnimatedPatterns = options?.isolateAnimatedPatterns ?? !this.isStatic;
    this.onPaintWarn = options?.onPaintWarn;
  }

  /** 按需登记裁剪路径资源并返回 `url(#...)` 引用 */
  clipRefUrl(resourceId: string): string {
    const cached = this.clipUrlCache.get(resourceId);
    if (cached !== undefined) return cached;
    const id = `retikz-clip-${this.safeIdPrefix}-${toSafeSvgToken(resourceId)}`;
    const resource = this.resources.get(resourceId);
    if (resource?.kind === 'clip' && !this.definitions.has(id)) {
      this.definitions.set(id, { kind: 'clip', resource });
    }
    const url = `url(#${id})`;
    this.clipUrlCache.set(resourceId, url);
    return url;
  }

  /** 按需登记填充资源并返回带实例前缀的 `url(#...)` 引用；仅在实时水合动画开启时按宿主隔离含动画图案 */
  paintRefUrl(resourceId: string, hostId: string | undefined): string {
    const shouldIsolate =
      this.isolateAnimatedPatterns && hasAnimatedPatternResource(resourceId, this.resources, this.animatedPatterns);
    if (!shouldIsolate) {
      const cached = this.paintUrlCache.get(resourceId);
      if (cached !== undefined) return cached;
    }

    const resource = this.resources.get(resourceId);
    // ⚡仅在确实需要按宿主隔离动态图案时才计算 hostId 的 safe token
    const suffix = shouldIsolate && hostId !== undefined ? `-host-${toSafeSvgToken(hostId)}` : '';
    const id = `retikz-paint-${this.safeIdPrefix}-${toSafeSvgToken(resourceId)}${suffix}`;
    if (resource?.kind === 'paint' && !this.definitions.has(id)) {
      this.definitions.set(id, { kind: 'paint', resource, hostId });
    }
    const url = `url(#${id})`;
    if (!shouldIsolate) this.paintUrlCache.set(resourceId, url);
    return url;
  }

  /** 按投影内容去重登记引用图元并返回滤镜 ID；哈希碰撞时追加序号避免不同阴影混用 */
  shadowIdFor(shadow: CanonicalDropShadow, primitive: ScenePrimitive): string {
    const baseId = `retikz-shadow-${this.safeIdPrefix}-${formatShadowHash(shadow)}`;
    // userSpaceOnUse 在图元自身的坐标系中求值，不能套用父组变换或椭圆的 SVG rotate
    const local = primitive.type === 'ellipse' && primitive.rotate ? { ...primitive, rotate: 0 } : primitive;
    let id = baseId;
    let collisionIndex = 1;
    for (let entry = this.shadows.get(id); entry !== undefined; entry = this.shadows.get(id)) {
      if (isShadowEqual(entry.shadow, shadow)) {
        entry.primitives.push(local);
        return id;
      }
      id = `${baseId}-${collisionIndex++}`;
    }
    this.shadows.set(id, { shadow, primitives: [local] });
    return id;
  }

  /** 展开全部资源定义并汇总投影边界后生成 `<defs>` 节点；无定义时返回 `undefined` */
  buildDefsNode(
    scene: Scene,
    emitResourcePrimitive: (primitive: ScenePrimitive, hostId: string | undefined) => SvgNode = primitive =>
      buildPrimitiveNode(primitive),
  ): SvgNode | undefined {
    const definitionNodes: Array<SvgNode> = [];
    for (const [id, entry] of this.definitions) {
      if (entry.kind === 'clip') {
        definitionNodes.push({
          tag: 'clipPath',
          attrs: { id },
          children: [
            {
              tag: 'path',
              attrs: compactSvgAttrs({
                d: buildPathD(entry.resource.path.commands),
                'clip-rule':
                  this.isStatic && entry.resource.path.fillRule === 'nonzero'
                    ? undefined
                    : entry.resource.path.fillRule,
              }),
            },
          ],
        });
      } else {
        const capturedHostId = entry.hostId;
        definitionNodes.push(
          buildPaintDefinition(
            entry.resource,
            id,
            prim => emitResourcePrimitive(prim, capturedHostId),
            this.onPaintWarn,
          ),
        );
      }
    }
    // 图案资源也可能引用同一投影，等它们展开后再合并所有引用处的局部绘制边界
    for (const [id, { shadow, primitives }] of this.shadows) {
      const local = calculateBoundsOfPrimitives(primitives, scene.resources);
      definitionNodes.push(buildShadowDefinition(shadow, id, scene.layout, local));
    }
    return definitionNodes.length ? { tag: 'defs', attrs: {}, children: definitionNodes } : undefined;
  }
}
