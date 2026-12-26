import type { Scene, ScenePrimitive } from '@retikz/core';

import {
  animationSkipReason,
  calculateTransformOrigin,
  evaluateTrack,
  isAutoplayTrigger,
  isTransformTrack,
} from '../../_animation';
import type { TransformAnimationTrack } from '../../_animation';
import type { SvgAttrs, SvgNode, SvgStyle } from '../types';
import { addSvgNodeAttrs, defaultSvgAnimationWarn, transformValue } from './shared';

/** 静态截帧烘焙选项 */
type SvgSnapshotOptions = {
  /** 静态截帧时刻（毫秒） */
  snapshotAt: number;
  /** 动画降级告警回调，省略时输出到 `console.warn` */
  onWarn?: (message: string) => void;
};

/** 将变换通道的单帧取值与支点构造成内联样式，口径与实时动画保持一致 */
const snapshotTransformStyle = (track: TransformAnimationTrack, value: number, prim: ScenePrimitive): SvgStyle => {
  const origin = calculateTransformOrigin(prim, track.origin);
  const style: SvgStyle = { transform: transformValue(track.property, value), 'transform-box': 'view-box' };
  if (origin) style['transform-origin'] = `${origin[0]}px ${origin[1]}px`;

  return style;
};

/** 将图元上的自动播放轨道在指定时刻的取值烘焙为静态属性、内联样式或变换分组 */
export const bakePrimitiveSnapshot = (node: SvgNode, prim: ScenePrimitive, options: SvgSnapshotOptions): SvgNode => {
  const tracks = prim.animations;
  if (!tracks || tracks.length === 0) return node;

  const { snapshotAt } = options;
  const onWarn = options.onWarn ?? defaultSvgAnimationWarn;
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
    current = addSvgNodeAttrs(current, staticAttrs);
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

  // 变换通道：逆序包裹带静态变换的 `<g>`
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

/** 按场景根自动播放 `viewBox` 轨道在指定时刻的取值包裹静态镜头变换分组 */
export const bakeCameraSnapshot = (children: Array<SvgNode>, scene: Scene, snapshotAt: number): Array<SvgNode> => {
  const tracks = scene.animations;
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
