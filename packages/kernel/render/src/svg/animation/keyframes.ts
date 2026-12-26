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

/** 将 0 到 1 的偏移量格式化为至多保留 4 位小数的百分比字符串 */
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

/** 将轨道时序字段格式化为 CSS `animation` 简写参数（不含关键帧名称） */
const shorthandTiming = (track: IRAnimationTrack): string =>
  [
    `${track.duration}ms`,
    'linear',
    `${track.delay ?? 0}ms`,
    iterationsToCss(track.iterations),
    track.direction ?? 'normal',
    track.fill ?? 'forwards',
  ].join(' ');

/** 将场景镜头 `viewBox` 动画轨道换算为等效的分组变换帧序列 */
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

/** 向已有类名列表追加新类名 */
const mergeClass = (existing: string | undefined, added: string): string => (existing ? `${existing} ${added}` : added);

/** 合并节点的已有属性与新增属性，忽略值为 `undefined` 的字段 */
const addAttrs = (node: SvgNode, attrs: SvgAttrs): SvgNode => {
  const merged: SvgAttrs = mergeDefinedProperties([node.attrs, attrs]);
  return { ...node, attrs: merged };
};

/** SVG 动画收集器选项 */
type SvgAnimationOptions = {
  /** 资源与样式名称前缀，用于保证确定性输出与多实例隔离 */
  idPrefix: string;
  /** 动画降级告警回调，省略时输出到 `console.warn` */
  onWarn?: (message: string) => void;
  /** 静态截帧时刻（毫秒）；指定后直接烘焙该时刻的静态属性与变换，不生成动画规则 */
  snapshotAt?: number;
};

/** 单文档级 SVG 动画收集器 */
type SvgAnimationCollector = {
  /** 为图元节点附加 CSS 动画类名、交互动画数据属性或外层变换分组 */
  decorate: (node: SvgNode, prim: ScenePrimitive) => SvgNode;
  /** 按场景 `viewBox` 轨道为根节点列表包裹镜头变换分组 */
  wrapCamera: (children: Array<SvgNode>, scene: Scene) => Array<SvgNode>;
  /** 汇总全部 `@keyframes` 与类名规则生成 `<style>` 节点；无规则时返回 `undefined` */
  styleNode: () => SvgNode | undefined;
};

/** 创建单文档级 SVG 动画收集器，按是否提供 `snapshotAt` 切换实时动画或静态截帧模式 */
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

    // 元素级通道（直属 CSS 属性与 pathDraw）：自动播放写 class，交互触发写 data 属性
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

  // 静态截帧模式：将各自动播放轨道在该时刻的取值烘焙为静态属性或变换，不生成动画规则
  const snapshotAt = options.snapshotAt;

  // 将变换通道的单帧取值与支点构造成内联样式，口径与实时动画保持一致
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

    // 元素级通道：将求值结果写入静态属性或内联样式，覆盖可能存在的 CSS 变量样式
    const staticAttrs: SvgAttrs = {};
    const clearedAttrs = new Set<'fill' | 'stroke'>();
    const staticStyle: SvgStyle = {};
    const clearedStyle = new Set<'fill' | 'stroke'>();

    for (const track of tracks) {
      if (!isAutoplayTrigger(track)) continue; // 仅自动播放轨道参与截帧，交互轨道保留静态原貌
      if (isTransformTrack(track) || track.property === 'viewBox') continue;

      const reason = animationSkipReason(prim, track);
      if (reason !== undefined) {
        onWarn(`SVG snapshot: ${reason}; rendering base.`);
        continue;
      }

      const result = evaluateTrack(track, snapshotAt);
      if (!result) continue; // 该时刻轨道未激活，保留静态原貌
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
          // 归一化弧长 pathLength=1 下，0 到 1 的进度对应 stroke-dashoffset 从 1 递减到 0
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
