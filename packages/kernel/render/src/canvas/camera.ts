import type { Scene } from '@retikz/core';

import { evaluateTrack, isAutoplayTrigger } from '../animation/_internal';

/** 在绘制全部图元前按数组序叠加场景根的自动播放 `viewBox` 镜头变换（须处于调用方 `save` / `restore` 内）；非自动播放镜头交由 per-id 激活路径 */
export const applySceneCamera = (ctx: CanvasRenderingContext2D, scene: Scene, time: number): void => {
  const { x: lx, y: ly, width: lw, height: lh } = scene.layout;

  for (const track of scene.animations) {
    if (track.property !== 'viewBox' || !isAutoplayTrigger(track)) continue;

    const result = evaluateTrack(track, time);
    if (!result || !Array.isArray(result.value)) continue;

    const [vx, vy, vw, vh] = result.value as Array<number>;
    if (!vw || !vh) continue;

    const sx = lw / vw;
    const sy = lh / vh;
    ctx.translate(lx - sx * vx, ly - sy * vy);
    ctx.scale(sx, sy);
  }
};
