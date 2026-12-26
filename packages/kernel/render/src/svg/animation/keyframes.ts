import type { IRAnimationTrack, Scene, ScenePrimitive } from '@retikz/core';
import { mergeDefinedProperties } from '@retikz/foundation';

import {
  animationSkipReason,
  calculateTransformOrigin,
  evaluateTrack,
  isAutoplayTrigger,
  isTransformTrack,
  sampleAnimationTrack,
} from '../../_animation';
import type { TransformAnimationTrack } from '../../_animation';
import type { SvgAttrs, SvgNode, SvgStyle } from '../types';
import { toSafeSvgToken } from '../utils';
import type { ExpandedTrack } from './shared';
import { expandTrack, iterationsToCss, transformValue } from './shared';
import type { WaapiDescriptor } from './waapi';
import { buildWaapiDescriptor } from './waapi';

/** 百分比保留至多 4 位小数（offset 升序、确定性） */
const pct = (offset: number): string => `${Math.round(offset * 1e6) / 1e4}%`;

/** 将展开轨道转换为 CSS 关键帧规则 */
const buildKeyframesRule = (name: string, expanded: ExpandedTrack): string => {
  const blocks = expanded.frames
    .map(frame => {
      const timing = frame.easing ? `;animation-timing-function:${frame.easing}` : '';
      return `${pct(frame.offset)}{${expanded.cssProperty}:${frame.value}${timing}}`;
    })
    .join('');
  return `@keyframes ${name}{${blocks}}`;
};

/** track timing → CSS `animation` shorthand（不含 name；name duration easing delay iter dir fill） */
const shorthandTiming = (track: IRAnimationTrack): string =>
  [
    `${track.duration}ms`,
    'linear',
    `${track.delay ?? 0}ms`,
    iterationsToCss(track.iterations),
    track.direction ?? 'normal',
    track.fill ?? 'forwards',
  ].join(' ');

/** scene 根 viewBox track + 静态 layout → transform 帧（把取景 [x,y,w,h] 折算成 group transform） */
const expandCameraTrack = (track: IRAnimationTrack, layout: Scene['layout']): ExpandedTrack | undefined => {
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

/** 合并 class 属性（保留既有） */
const mergeClass = (existing: string | undefined, added: string): string => (existing ? `${existing} ${added}` : added);

/** 给 SvgNode 叠加属性（过滤 undefined） */
const addAttrs = (node: SvgNode, attrs: SvgAttrs): SvgNode => {
  const merged: SvgAttrs = mergeDefinedProperties([node.attrs, attrs]);
  return { ...node, attrs: merged };
};

/** SVG 动画收集器选项 */
type SvgAnimationOptions = {
  /** 资源 id 前缀（keyframes / class 名共用，确保确定性 + 多实例隔离） */
  idPrefix: string;
  /** 降级诊断告警；缺省 console.warn */
  onWarn?: (message: string) => void;
  /**
   * 静态截帧时刻（毫秒）；给定时收集器不 emit `@keyframes` / WAAPI，而是把各 track 在该时刻的求值结果
   * **烘焙成静态属性 / transform**（定格一帧）。SSR 海报帧 / 缩略图 / 截图用。复用 `evaluateTrack` 引擎
   */
  snapshotAt?: number;
};

/** per-document 动画收集器 */
type SvgAnimationCollector = {
  /** 元素 prim → 装饰后的 SvgNode（挂 CSS 动画 class / WAAPI data；transform 通道包 `<g>`） */
  decorate: (node: SvgNode, prim: ScenePrimitive) => SvgNode;
  /** scene 根镜头：按 viewBox track 包裹一层（或多层）动画 `<g>` */
  wrapCamera: (children: Array<SvgNode>, scene: Scene) => Array<SvgNode>;
  /** 汇总所有 `@keyframes` + class 规则成 `<style>`（无规则返回 undefined） */
  styleNode: () => SvgNode | undefined;
};

/** 创建 per-document 动画收集器（动画启用时由 document builder 注入 buildPrimitive） */
export const createSvgAnimationCollector = (options: SvgAnimationOptions): SvgAnimationCollector => {
  const onWarn = options.onWarn ?? ((message: string) => console.warn(`[retikz/svg] ${message}`));
  const rules: Array<string> = [];
  let seq = 0;
  const idPrefix = toSafeSvgToken(options.idPrefix);
  const nextName = (kind: 'k' | 'c'): string => `retikz-${idPrefix}-${kind}${seq++}`;

  // 为每条 transform 轨道包一层 <g>（load 走 CSS class，交互走 WAAPI data），并写入 data-retikz-animation-owner 供按 id 控制定位
  const wrapTransform = (
    current: SvgNode,
    expanded: ExpandedTrack,
    track: IRAnimationTrack,
    ownerId: string | undefined,
  ): SvgNode => {
    const owner: SvgAttrs = ownerId !== undefined ? { 'data-retikz-animation-owner': ownerId } : {};
    if (isAutoplayTrigger(track)) {
      const kf = nextName('k');
      rules.push(buildKeyframesRule(kf, expanded));
      const cls = nextName('c');
      const originRule = expanded.transformOrigin
        ? `transform-box:view-box;transform-origin:${expanded.transformOrigin};`
        : '';
      rules.push(`.${cls}{${originRule}animation:${kf} ${shorthandTiming(track)}}`);

      return { tag: 'g', attrs: { class: cls, ...owner }, children: [current] };
    }

    const descriptor = buildWaapiDescriptor(expanded, track);

    return { tag: 'g', attrs: { 'data-retikz-anim': JSON.stringify([descriptor]), ...owner }, children: [current] };
  };

  const decorate = (node: SvgNode, prim: ScenePrimitive): SvgNode => {
    const tracks = prim.animations;
    if (!tracks || tracks.length === 0) return node;

    let current = node;

    // 1) 元素级通道（css 直属 + pathDraw）：load→class、交互→data；setup 属性写元素
    const loadEntries: Array<string> = [];
    const descriptors: Array<WaapiDescriptor> = [];
    let setupAttrs: SvgAttrs = {};

    for (const track of tracks) {
      if (isTransformTrack(track)) continue;

      const expanded = expandTrack(track, prim);
      if ('skip' in expanded) {
        onWarn(`SVG animation: skipped track on "${track.property}" (${expanded.skip}); rendering base.`);
        continue;
      }

      if (expanded.setupAttrs) setupAttrs = { ...setupAttrs, ...expanded.setupAttrs };
      if (isAutoplayTrigger(track)) {
        const kf = nextName('k');
        rules.push(buildKeyframesRule(kf, expanded));
        loadEntries.push(`${kf} ${shorthandTiming(track)}`);
      } else {
        descriptors.push(buildWaapiDescriptor(expanded, track));
      }
    }

    const nodeAttrs: SvgAttrs = { ...setupAttrs };
    if (loadEntries.length > 0) {
      const cls = nextName('c');
      rules.push(`.${cls}{animation:${loadEntries.join(',')}}`);
      nodeAttrs.class = mergeClass(current.attrs.class, cls);
    }

    if (descriptors.length > 0) nodeAttrs['data-retikz-anim'] = JSON.stringify(descriptors);
    if (Object.keys(nodeAttrs).length > 0) current = addAttrs(current, nodeAttrs);

    // 2) transform 通道：逆序包裹 `<g>`，使声明在前的轨道位于外层（与 Canvas 矩阵乘法顺序一致）
    for (let index = tracks.length - 1; index >= 0; index -= 1) {
      const track = tracks[index];
      if (!isTransformTrack(track)) continue;

      const expanded = expandTrack(track, prim);
      if ('skip' in expanded) {
        onWarn(`SVG animation: skipped track on "${track.property}" (${expanded.skip}); rendering base.`);
        continue;
      }

      current = wrapTransform(current, expanded, track, prim.id);
    }

    return current;
  };

  const wrapCamera = (children: Array<SvgNode>, scene: Scene): Array<SvgNode> => {
    const tracks = scene.animations;

    let current = children;

    for (let index = tracks.length - 1; index >= 0; index -= 1) {
      const track = tracks[index];
      if (track.property !== 'viewBox') continue;

      const expanded = expandCameraTrack(track, scene.layout);
      if (expanded === undefined) continue;
      if (isAutoplayTrigger(track)) {
        const kf = nextName('k');
        rules.push(buildKeyframesRule(kf, expanded));
        const cls = nextName('c');
        rules.push(`.${cls}{transform-box:view-box;transform-origin:0 0;animation:${kf} ${shorthandTiming(track)}}`);
        current = [{ tag: 'g', attrs: { class: cls }, children: current }];
      } else {
        const descriptor = buildWaapiDescriptor(expanded, track);
        current = [{ tag: 'g', attrs: { 'data-retikz-anim': JSON.stringify([descriptor]) }, children: current }];
      }
    }

    return current;
  };

  const styleNode = (): SvgNode | undefined =>
    rules.length > 0 ? { tag: 'style', attrs: {}, children: [rules.join('')] } : undefined;

  // ── 静态截帧模式（snapshotAt）：烘焙各 track 在该时刻的值为静态属性 / transform，不 emit 动画 ──
  const snapshotAt = options.snapshotAt;

  // transform 通道单值 + 支点 → CSS transform inline style（与动画路径同口径：transform-box:view-box）
  const snapshotTransformStyle = (track: TransformAnimationTrack, value: number, prim: ScenePrimitive): SvgStyle => {
    const origin = calculateTransformOrigin(prim, track.origin);
    const style: SvgStyle = { transform: transformValue(track.property, value), 'transform-box': 'view-box' };
    if (origin) style['transform-origin'] = `${origin[0]}px ${origin[1]}px`;

    return style;
  };

  const decorateSnapshot = (node: SvgNode, prim: ScenePrimitive): SvgNode => {
    const tracks = prim.animations;
    if (snapshotAt === undefined || !tracks || tracks.length === 0) return node;

    let current = node;

    // 1) 元素级通道（css 直属 + pathDraw）→ 静态属性（覆盖可能存在的 var() inline style）
    const staticAttrs: SvgAttrs = {};
    const clearedAttrs = new Set<'fill' | 'stroke'>();
    const staticStyle: SvgStyle = {};
    const clearedStyle = new Set<'fill' | 'stroke'>();

    for (const track of tracks) {
      if (!isAutoplayTrigger(track)) continue; // 仅自动播 track 参与截帧，交互触发的留 base（settled）
      if (isTransformTrack(track) || track.property === 'viewBox') continue;

      const reason = animationSkipReason(prim, track);
      if (reason !== undefined) {
        onWarn(`SVG snapshot: ${reason}; rendering base.`);
        continue;
      }

      const result = evaluateTrack(track, snapshotAt);
      if (!result) continue; // 该时刻 track 不活动 → 用 base
      switch (track.property) {
        case 'fill':
        case 'stroke': {
          const color = String(result.value);
          if (color.includes('var(')) {
            staticStyle[track.property] = color;
            clearedStyle.delete(track.property);
            delete staticAttrs[track.property];
            clearedAttrs.add(track.property);
          } else {
            staticAttrs[track.property] = color;
            clearedAttrs.delete(track.property);
            delete staticStyle[track.property];
            clearedStyle.add(track.property);
          }
          break;
        }
        case 'opacity':
          staticAttrs.opacity = Number(result.value);
          break;
        case 'fillOpacity':
          staticAttrs['fill-opacity'] = Number(result.value);
          break;
        case 'strokeOpacity':
          staticAttrs['stroke-opacity'] = Number(result.value);
          break;
        case 'strokeWidth':
          staticAttrs['stroke-width'] = Number(result.value);
          break;
        case 'dashOffset':
          staticAttrs['stroke-dashoffset'] = Number(result.value);
          break;
        case 'pathDraw':
          // pathDraw：value 0..1 → stroke-dashoffset 1−value（pathLength=1 归一化）
          staticAttrs.pathLength = 1;
          staticAttrs['stroke-dasharray'] = 1;
          staticAttrs['stroke-dashoffset'] = 1 - Number(result.value);
          break;
      }
    }

    if (Object.keys(staticAttrs).length > 0 || clearedAttrs.size > 0) {
      current = addAttrs(current, staticAttrs);
      if (clearedAttrs.size > 0) {
        const nextAttrs = { ...current.attrs };
        for (const key of clearedAttrs) delete nextAttrs[key];
        current = { ...current, attrs: nextAttrs };
      }
    }
    if (Object.keys(staticStyle).length > 0 || clearedStyle.size > 0) {
      const nextStyle: SvgStyle = { ...(current.style ?? {}), ...staticStyle };
      for (const key of clearedStyle) delete nextStyle[key];
      if (Object.keys(nextStyle).length > 0) {
        current = { ...current, style: nextStyle };
      } else if (current.style !== undefined) {
        const { style: _removed, ...rest } = current;
        current = rest;
      }
    }

    // 2) transform 通道：逆序包裹带静态 transform 的 `<g>`
    for (let index = tracks.length - 1; index >= 0; index -= 1) {
      const track = tracks[index];
      if (!isAutoplayTrigger(track)) continue;
      if (!isTransformTrack(track)) continue;

      const result = evaluateTrack(track, snapshotAt);
      if (!result) continue;

      current = {
        tag: 'g',
        attrs: {},
        style: snapshotTransformStyle(track, Number(result.value), prim),
        children: [current],
      };
    }

    return current;
  };

  const wrapCameraSnapshot = (children: Array<SvgNode>, scene: Scene): Array<SvgNode> => {
    const tracks = scene.animations;
    if (snapshotAt === undefined) return children;

    let current = children;

    for (let index = tracks.length - 1; index >= 0; index -= 1) {
      const track = tracks[index];
      if (track.property !== 'viewBox' || !isAutoplayTrigger(track)) continue;

      const result = evaluateTrack(track, snapshotAt);
      if (!result) continue;

      const [vx, vy, vw, vh] = result.value as Array<number>;
      if (!vw || !vh) continue;
      const sx = scene.layout.width / vw;
      const sy = scene.layout.height / vh;
      const tx = scene.layout.x - sx * vx;
      const ty = scene.layout.y - sy * vy;
      const style: SvgStyle = {
        transform: `translate(${tx}px, ${ty}px) scale(${sx}, ${sy})`,
        'transform-box': 'view-box',
        'transform-origin': '0px 0px',
      };
      current = [{ tag: 'g', attrs: {}, style, children: current }];
    }

    return current;
  };

  if (snapshotAt !== undefined) {
    return { decorate: decorateSnapshot, wrapCamera: wrapCameraSnapshot, styleNode: () => undefined };
  }

  return { decorate, wrapCamera, styleNode };
};
