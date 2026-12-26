import {
  DrawableInstanceSchema,
  NodeLayoutSchema,
  NodeStyleSchema,
  PathStyleSchema,
  PathTransformSchema,
} from '@retikz/core';
import { describe, expect, it } from 'vitest';

import * as plot from '../../src';
import {
  DRAWABLE_HOST_PROPERTY_KEYS,
  NODE_HOST_PROPERTY_KEYS,
  NODE_STATIC_LAYOUT_KEYS,
  NODE_STATIC_STYLE_KEYS,
  PATH_HOST_PROPERTY_KEYS,
  PATH_RIBBON_HOST_PROPERTY_KEYS,
  PATH_STATIC_STYLE_KEYS,
  PATH_STYLE_KEYS,
} from '../../src/schemas';

const PAINT_KEYS = new Set(['color', 'fill', 'stroke']);

describe('Mark 宿主键集合同源派生契约', () => {
  it('全部 8 组宿主键集合与 Core Schema 键集精确一致且不可变', () => {
    const expectedDrawableKeys = Object.keys(
      DrawableInstanceSchema.pick({
        animations: true,
        zIndex: true,
        paintOnly: true,
        pointerEvents: true,
      }).shape,
    );
    const expectedNodeHostKeys = ['cornerRadius', 'scale', 'boundary', 'rotate', ...expectedDrawableKeys];
    const expectedNodeStaticStyleKeys = Object.keys(NodeStyleSchema.shape).filter(key => !PAINT_KEYS.has(key));
    const expectedNodeStaticLayoutKeys = Object.keys(NodeLayoutSchema.shape);
    const expectedPathRibbonHostKeys = [...Object.keys(PathTransformSchema.shape), ...expectedDrawableKeys];
    const expectedPathHostKeys = ['cornerRadius', ...expectedPathRibbonHostKeys];
    const expectedPathStyleKeys = Object.keys(PathStyleSchema.shape);
    const expectedPathStaticStyleKeys = expectedPathStyleKeys.filter(key => !PAINT_KEYS.has(key));

    expect(DRAWABLE_HOST_PROPERTY_KEYS).toEqual(expectedDrawableKeys);
    expect(DRAWABLE_HOST_PROPERTY_KEYS).toHaveLength(4);
    expect(NODE_HOST_PROPERTY_KEYS).toEqual(expectedNodeHostKeys);
    expect(NODE_HOST_PROPERTY_KEYS).toHaveLength(8);
    expect(NODE_STATIC_STYLE_KEYS).toEqual(expectedNodeStaticStyleKeys);
    expect(NODE_STATIC_STYLE_KEYS).toHaveLength(13);
    expect(NODE_STATIC_LAYOUT_KEYS).toEqual(expectedNodeStaticLayoutKeys);
    expect(NODE_STATIC_LAYOUT_KEYS).toHaveLength(9);
    expect(PATH_RIBBON_HOST_PROPERTY_KEYS).toEqual(expectedPathRibbonHostKeys);
    expect(PATH_RIBBON_HOST_PROPERTY_KEYS).toHaveLength(6);
    expect(PATH_HOST_PROPERTY_KEYS).toEqual(expectedPathHostKeys);
    expect(PATH_HOST_PROPERTY_KEYS).toHaveLength(7);
    expect(PATH_STYLE_KEYS).toEqual(expectedPathStyleKeys);
    expect(PATH_STYLE_KEYS).toHaveLength(12);
    expect(PATH_STATIC_STYLE_KEYS).toEqual(expectedPathStaticStyleKeys);
    expect(PATH_STATIC_STYLE_KEYS).toHaveLength(9);

    for (const keys of [
      DRAWABLE_HOST_PROPERTY_KEYS,
      NODE_HOST_PROPERTY_KEYS,
      NODE_STATIC_STYLE_KEYS,
      NODE_STATIC_LAYOUT_KEYS,
      PATH_RIBBON_HOST_PROPERTY_KEYS,
      PATH_HOST_PROPERTY_KEYS,
      PATH_STYLE_KEYS,
      PATH_STATIC_STYLE_KEYS,
    ]) {
      expect(Object.isFrozen(keys)).toBe(true);
    }
  });

  it('宿主键集合常量仅用于包内，不泄漏至包根公开面', () => {
    for (const key of [
      'DRAWABLE_HOST_PROPERTY_KEYS',
      'NODE_HOST_PROPERTY_KEYS',
      'NODE_STATIC_STYLE_KEYS',
      'NODE_STATIC_LAYOUT_KEYS',
      'PATH_RIBBON_HOST_PROPERTY_KEYS',
      'PATH_HOST_PROPERTY_KEYS',
      'PATH_STYLE_KEYS',
      'PATH_STATIC_STYLE_KEYS',
    ]) {
      expect(plot).not.toHaveProperty(key);
    }
  });
});
