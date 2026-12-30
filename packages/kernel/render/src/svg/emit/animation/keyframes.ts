import type { CanonicalAnimationTrack, Scene, ScenePrimitive } from '@retikz/core';

import { isAutoplayTrigger, isTransformTrack, sampleAnimationTrack } from '../../../_animation';
import { toSafeSvgToken } from '../_shared';
import type { SvgAttrs, SvgNode } from '../_shared';
import type { ExpandedTrack } from './shared';
import { addSvgNodeAttrs, expandTrack, iterationsToCss, warnSvgAnimationDefault } from './shared';
import type { WaapiDescriptor } from './waapi';
import { buildWaapiDescriptor } from './waapi';

/** 实时 SVG 动画收集器的初始化选项 */
type SvgAnimationCollectorOptions = {
  /** 资源与样式名称前缀，用于保证确定性输出与多实例隔离 */
  idPrefix: string;
  /** 动画降级告警回调，省略时仅在开发环境输出到 `console.warn` */
  onWarn?: (message: string) => void;
  /** 是否处于独立静态输出模式；开启后跳过需要运行时 WAAPI 绑定的交互/手动轨道并发出告警 */
  isStatic?: boolean;
  /** 可选记录每个变换动画外层节点实际包裹的 `<g>` 层数（供包内运行时直接复用，避免逆向推算） */
  wrapperCounts?: WeakMap<SvgNode, number>;
  /** 可选记录挂有实时 CSS 动画类名的 `SvgNode` 集合（供包内运行时免 `querySelectorAll('[class]')`） */
  cssAnimatedNodes?: WeakSet<SvgNode>;
};

/** 将轨道时序字段格式化为 CSS `animation` 简写参数（不含关键帧名称） */
const formatAnimationShorthandTiming = (track: CanonicalAnimationTrack): string =>
  [
    `${track.duration}ms`,
    'linear',
    `${track.delay ?? 0}ms`,
    iterationsToCss(track.iterations),
    track.direction ?? 'normal',
    track.fill ?? 'forwards',
  ].join(' ');

/** 将场景镜头 `viewBox` 动画轨道换算为等效的分组变换帧序列 */
const expandCameraTrack = (track: CanonicalAnimationTrack, layout: Scene['layout']): ExpandedTrack | undefined => {
  const frames: ExpandedTrack['frames'] = [];
  for (const kf of sampleAnimationTrack(track)) {
    const [vx, vy, vw, vh] = kf.value as Array<number>;
    if (!vw || !vh) continue;
    const sx = layout.width / vw;
    const sy = layout.height / vh;
    const tx = layout.x - sx * vx;
    const ty = layout.y - sy * vy;
    frames.push({ offset: kf.offset, value: `translate(${tx}px, ${ty}px) scale(${sx}, ${sy})`, easing: 'linear' });
  }
  if (frames.length === 0) return undefined;
  return { cssProperty: 'transform', frames, transformOrigin: '0px 0px' };
};

/** 单文档级实时 SVG 动画收集器，负责收集并去重 CSS `@keyframes` 规则与交互动画描述符 */
export class SvgAnimationCollector {
  private readonly idPrefix: string;
  private readonly onWarn: (message: string) => void;
  private readonly isStatic: boolean;
  private readonly wrapperCounts: WeakMap<SvgNode, number> | undefined;
  private readonly cssAnimatedNodes: WeakSet<SvgNode> | undefined;
  private readonly rules: Array<string> = [];
  private readonly keyframeNames = new Map<string, string>();
  private readonly classNames = new Map<string, string>();
  private hasWaapiDescriptors = false;
  private seq = 0;

  /** 是否已收集到任意实时 CSS 动画规则或 WAAPI 交互描述符 */
  get hasAnimations(): boolean {
    return this.rules.length > 0 || this.hasWaapiDescriptors;
  }

  constructor(options: SvgAnimationCollectorOptions) {
    this.idPrefix = toSafeSvgToken(options.idPrefix);
    this.onWarn = options.onWarn ?? warnSvgAnimationDefault;
    this.isStatic = options.isStatic === true;
    this.wrapperCounts = options.wrapperCounts;
    this.cssAnimatedNodes = options.cssAnimatedNodes;
  }

  /** 为图元节点附加 CSS 动画类名、交互动画数据属性或外层变换分组 */
  decorate(node: SvgNode, prim: ScenePrimitive): SvgNode {
    const tracks = prim.animations;
    if (!tracks || tracks.length === 0) return node;

    const effectivePrim = this.isStatic ? { ...prim, animations: tracks.filter(isAutoplayTrigger) } : prim;
    let current = node;

    // 元素级通道（直属 CSS 属性与 pathDraw）：自动播放写 class，交互触发写 data 属性
    const loadEntries: Array<string> = [];
    const descriptors: Array<WaapiDescriptor> = [];
    let setupAttrs: SvgAttrs = {};

    for (const track of tracks) {
      if (isTransformTrack(track)) continue;
      if (this.shouldSkipStaticTrack(track)) continue;

      const expanded = expandTrack(track, effectivePrim);
      if ('skip' in expanded) {
        const { onWarn } = this;
        onWarn(`SVG animation: skipped track on "${track.property}" (${expanded.skip}); rendering base.`);
        continue;
      }

      if (expanded.setupAttrs) setupAttrs = { ...setupAttrs, ...expanded.setupAttrs };
      if (isAutoplayTrigger(track)) {
        const kf = this.registerKeyframes(expanded);
        loadEntries.push(`${kf} ${formatAnimationShorthandTiming(track)}`);
      } else {
        descriptors.push(buildWaapiDescriptor(expanded, track));
      }
    }

    const nodeAttrs: SvgAttrs = { ...setupAttrs };
    if (loadEntries.length > 0) {
      const cls = this.registerClass(`animation:${loadEntries.join(',')}`);
      nodeAttrs.class = current.attrs.class ? `${current.attrs.class} ${cls}` : cls;
    }

    if (descriptors.length > 0) {
      nodeAttrs['data-retikz-anim'] = JSON.stringify(descriptors);
      this.hasWaapiDescriptors = true;
    }
    if (Object.keys(nodeAttrs).length > 0) current = addSvgNodeAttrs(current, nodeAttrs);
    if (loadEntries.length > 0) this.cssAnimatedNodes?.add(current);

    // 变换通道：逆序包裹 `<g>`，使声明在前的轨道位于外层（与 Canvas 矩阵乘法顺序一致）
    let wrapperCount = 0;
    for (let index = tracks.length - 1; index >= 0; index -= 1) {
      const track = tracks[index];
      if (!isTransformTrack(track)) continue;
      if (this.shouldSkipStaticTrack(track)) continue;

      const expanded = expandTrack(track, effectivePrim);
      if ('skip' in expanded) {
        const { onWarn } = this;
        onWarn(`SVG animation: skipped track on "${track.property}" (${expanded.skip}); rendering base.`);
        continue;
      }

      current = this.wrapTransform(current, expanded, track, prim.id);
      wrapperCount += 1;
    }

    if (wrapperCount > 0) this.wrapperCounts?.set(current, wrapperCount);
    return current;
  }

  /** 按场景 `viewBox` 轨道为根节点列表包裹镜头变换分组 */
  wrapCamera(children: Array<SvgNode>, scene: Scene): Array<SvgNode> {
    const tracks = scene.animations;
    let current = children;

    for (let index = tracks.length - 1; index >= 0; index -= 1) {
      const track = tracks[index];
      if (track.property !== 'viewBox') continue;
      if (this.shouldSkipStaticTrack(track)) continue;

      const expanded = expandCameraTrack(track, scene.layout);
      if (expanded === undefined) continue;
      if (isAutoplayTrigger(track)) {
        const kf = this.registerKeyframes(expanded);
        const cls = this.registerClass(
          `transform-box:view-box;transform-origin:0 0;animation:${kf} ${formatAnimationShorthandTiming(track)}`,
        );
        const wrapped: SvgNode = { tag: 'g', attrs: { class: cls }, children: current };
        this.cssAnimatedNodes?.add(wrapped);
        current = [wrapped];
      } else {
        const descriptor = buildWaapiDescriptor(expanded, track);
        this.hasWaapiDescriptors = true;
        current = [
          {
            tag: 'g',
            attrs: { 'data-retikz-anim': JSON.stringify([descriptor]) },
            style: { 'transform-box': 'view-box', 'transform-origin': expanded.transformOrigin ?? '0px 0px' },
            children: current,
          },
        ];
      }
    }

    return current;
  }

  /** 汇总全部 `@keyframes` 与类名规则生成 `<style>` 节点；无规则时返回 `undefined` */
  buildStyleNode(): SvgNode | undefined {
    return this.rules.length > 0 ? { tag: 'style', attrs: {}, children: [this.rules.join('')] } : undefined;
  }

  private shouldSkipStaticTrack(track: CanonicalAnimationTrack): boolean {
    if (!this.isStatic || isAutoplayTrigger(track)) return false;
    const { onWarn } = this;
    onWarn(`SVG animation: skipped interactive/manual track on "${track.property}" in static mode; rendering base.`);
    return true;
  }

  private nextName(kind: 'k' | 'c'): string {
    return `retikz-${this.idPrefix}-${kind}${this.seq++}`;
  }

  private registerKeyframes(expanded: ExpandedTrack): string {
    const body = expanded.frames
      .map(frame => {
        const timing = frame.easing ? `;animation-timing-function:${frame.easing}` : '';
        return `${Math.round(frame.offset * 1e6) / 1e4}%{${expanded.cssProperty}:${frame.value}${timing}}`;
      })
      .join('');
    const existing = this.keyframeNames.get(body);
    if (existing !== undefined) return existing;

    const name = this.nextName('k');
    this.keyframeNames.set(body, name);
    this.rules.push(`@keyframes ${name}{${body}}`);
    return name;
  }

  private registerClass(declaration: string): string {
    const existing = this.classNames.get(declaration);
    if (existing !== undefined) return existing;

    const name = this.nextName('c');
    this.classNames.set(declaration, name);
    this.rules.push(`.${name}{${declaration}}`);
    return name;
  }

  // 为每条 transform 轨道包一层 <g>（load 走 CSS class，交互走 WAAPI data），并写入 data-retikz-animation-owner 供按 id 控制定位
  private wrapTransform(
    current: SvgNode,
    expanded: ExpandedTrack,
    track: CanonicalAnimationTrack,
    ownerId: string | undefined,
  ): SvgNode {
    const owner: SvgAttrs = !this.isStatic && ownerId !== undefined ? { 'data-retikz-animation-owner': ownerId } : {};
    if (isAutoplayTrigger(track)) {
      const kf = this.registerKeyframes(expanded);
      const originRule = expanded.transformOrigin
        ? `transform-box:view-box;transform-origin:${expanded.transformOrigin};`
        : '';
      const cls = this.registerClass(`${originRule}animation:${kf} ${formatAnimationShorthandTiming(track)}`);
      const wrapped: SvgNode = { tag: 'g', attrs: { class: cls, ...owner }, children: [current] };
      this.cssAnimatedNodes?.add(wrapped);

      return wrapped;
    }

    const descriptor = buildWaapiDescriptor(expanded, track);
    this.hasWaapiDescriptors = true;

    return {
      tag: 'g',
      attrs: { 'data-retikz-anim': JSON.stringify([descriptor]), ...owner },
      ...(expanded.transformOrigin
        ? { style: { 'transform-box': 'view-box', 'transform-origin': expanded.transformOrigin } }
        : {}),
      children: [current],
    };
  }
}
