export type { DrawOptions, InternalDrawOptions, PrimitiveAnimationResolution } from './_shared';
export { createHostStyleReader, hitTestCanvasElement, renderCanvasElement } from './dom-render';
export { drawScene } from './draw-scene';
export { drawScene as publicDrawScene, hitTest as publicHitTest } from './facade';
export { hitTest } from './hit-test';
export type { HitPoint, HitTestOptions, InternalHitTestOptions } from './hit-test';
export { resolveColor, warnUnsupported } from './paint';
