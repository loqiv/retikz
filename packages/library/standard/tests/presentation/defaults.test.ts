import { pathClipDefinition } from '@retikz/extension';
import { trackLayoutDefinition } from '@retikz/layout';
import { describe, expect, it } from 'vitest';

import { createLegend, createSurface, legendDefinition, surfaceDefinition } from '../../src/presentation';
import {
  StandardPathBorderStyleSchema,
  StandardPathStrokeStyleSchema,
} from '../../src/presentation/_shared/path-style';
import { resolveGrid } from '../../src/presentation/grid/resolve';
import { resolveLegend } from '../../src/presentation/legend/resolve';
import { resolveSurface } from '../../src/presentation/surface/resolve';
import { compileTestResultWithArtifacts } from '../helpers/compilation';
import { compileMeasured } from '../helpers/compile-measured';

describe('Presentation 输入默认补全、样式边界与局部 defaults 生效', () => {
  it('Surface 局部内边距按缺边规则展开并保留显式零值', () => {
    const child = { type: 'node', text: 'A' } as const;
    const surface = resolveSurface({ namespace: 'standard', type: 'surface', child, padding: { x: 3, left: 0 } });
    expect(surface.padding).toEqual({ top: 0, right: 3, bottom: 0, left: 0 });
  });

  it('Grid 补齐双向默认与 major 偏移，保留显式零值与关闭策略', () => {
    const grid = resolveGrid({
      namespace: 'standard',
      type: 'grid',
      bounds: { start: [0, 0], end: [20, 20] },
      line: { spacing: 5, origin: 0, major: { every: 2 } },
      border: { padding: 0, extendLines: false },
    });

    expect(grid.line).toEqual({
      vertical: { spacing: 5, origin: 0, includeBoundary: false, major: { every: 2, offset: 0 } },
      horizontal: { spacing: 5, origin: 0, includeBoundary: false, major: { every: 2, offset: 0 } },
    });
    expect(grid.border).toMatchObject({ padding: 0, extendLines: false, order: 'front' });
  });

  it('Legend 离散与连续模式均补齐排列默认并保留显式零间距', () => {
    const items = resolveLegend({
      namespace: 'standard',
      type: 'legend',
      content: { kind: 'items', items: [], gap: 0 },
    });
    const ramp = resolveLegend({
      namespace: 'standard',
      type: 'legend',
      content: { kind: 'ramp', sample: { type: 'node', text: 'sample' }, ticks: [] },
    });

    expect(items.content).toMatchObject({
      direction: 'vertical',
      wrap: 'nowrap',
      gap: { row: 0, column: 0 },
      sampleGap: 8,
      sampleAlign: 'center',
    });
    expect(ramp.content).toMatchObject({ direction: 'vertical', sampleGap: 8 });
  });

  it('呈现路径描边样式禁止填充与圆角，边框样式在此基础上仅扩展填充语义', () => {
    expect(StandardPathStrokeStyleSchema.safeParse({ stroke: '#111827', strokeWidth: 2 }).success).toBe(true);
    expect(StandardPathStrokeStyleSchema.safeParse({ fill: 'blue' }).success).toBe(false);
    expect(StandardPathStrokeStyleSchema.safeParse({ cornerRadius: 2 }).success).toBe(false);
    expect(StandardPathBorderStyleSchema.safeParse({ fill: 'red', fillRule: 'evenodd' }).success).toBe(true);
    expect(StandardPathBorderStyleSchema.safeParse({ rotate: 15 }).success).toBe(false);
  });

  const defaults = { node: { layout: { minimumSize: { width: 180, height: 95 } } } };
  const node = { type: 'node', text: 'X' } as const;

  it.each([
    createSurface({ child: node, defaults, overflow: 'clip' }),
    createLegend({ defaults, content: { kind: 'items', items: [{ key: 'k', sample: node }] } }),
    createLegend({ defaults, content: { kind: 'ramp', sample: node, ticks: [] } }),
  ])('局部 defaults 尺寸在 $type 分配、裁剪与产物计算前生效，与外层 Scope 等价', source => {
    const result = compileMeasured(
      source,
      { composites: [surfaceDefinition, trackLayoutDefinition, legendDefinition], clips: [pathClipDefinition] },
      { shouldCaptureArtifacts: true },
    );
    const { defaults: localDefaults, ...unstyled } = source;
    const inherited = compileTestResultWithArtifacts(
      { version: 1, type: 'scene', children: [{ type: 'scope', defaults: localDefaults, children: [unstyled] }] },
      { composites: [surfaceDefinition, trackLayoutDefinition, legendDefinition], clips: [pathClipDefinition] },
    );

    expect(result.scene.resources.clips.map(clip => clip.path)).toEqual(
      inherited.scene.resources.clips.map(clip => clip.path),
    );
    expect((result.artifacts ?? []).map(artifact => artifact.value)).toEqual(
      inherited.artifacts.map(artifact => artifact.value),
    );
    expect(result.allocationBounds.width).toBeGreaterThanOrEqual(180);
    expect(result.allocationBounds.height).toBeGreaterThanOrEqual(95);
  });
});
