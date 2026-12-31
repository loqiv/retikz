import { describe, expect, it } from 'vitest';
import type { ZodIssue } from 'zod';
import { toJSONSchema } from 'zod';

import {
  AxisTickLabelAvoidKind,
  AxisTickLabelAvoidStrategySchema,
  AxisTickLabelBoundsSchema,
  AxisTickLabelEllipsisStrategySchema,
  AxisTickLabelHideStrategySchema,
  AxisTickLabelLayoutSchema,
  AxisTickLabelRotateStrategySchema,
  AxisTickLabelStaggerStrategySchema,
  AxisTickLabelWrapStrategySchema,
  PlotSchema,
} from '../../src/schemas';

const minimalPlotWithAxisLayout = (layout: unknown) => ({
  namespace: 'plot',
  type: 'plot',
  data: { reference: 'rows' },
  scales: [],
  coordinate: { type: 'cartesian2D' },
  marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
  guides: [{ type: 'axis', dimension: 'x', tickLabels: { layout } }],
});

const collectLeafIssues = (
  issues: ReadonlyArray<ZodIssue>,
  prefix: ReadonlyArray<PropertyKey> = [],
): Array<{ code: string; path: ReadonlyArray<PropertyKey>; keys?: ReadonlyArray<string> }> =>
  issues.flatMap(issue => {
    const fullPath = [...prefix, ...issue.path];
    if (issue.code === 'invalid_union' && 'errors' in issue) {
      return issue.errors.flatMap(branch => collectLeafIssues(branch, fullPath));
    }
    return [
      {
        code: issue.code,
        path: fullPath,
        ...('keys' in issue && Array.isArray(issue.keys) ? { keys: issue.keys } : {}),
      },
    ];
  });

describe('AxisTickLabelLayoutSchema 与避让策略 Schema（Step 1A）', () => {
  it('接受 false、auto 与五类避让策略及组合链', () => {
    expect(AxisTickLabelLayoutSchema.parse(false)).toBe(false);
    expect(AxisTickLabelLayoutSchema.parse('auto')).toBe('auto');
    expect(AxisTickLabelLayoutSchema.parse({})).toEqual({});
    expect(AxisTickLabelLayoutSchema.parse({ avoid: false, bounds: 'auto' })).toEqual({
      avoid: false,
      bounds: 'auto',
    });

    const chain = {
      avoid: [
        { kind: AxisTickLabelAvoidKind.Rotate, angles: [0, -30, -60], recoverWhenFailed: false },
        { kind: AxisTickLabelAvoidKind.Stagger, rows: 3, gap: 6 },
        { kind: AxisTickLabelAvoidKind.Ellipsis, maxLines: 2, gap: 4 },
        { kind: AxisTickLabelAvoidKind.Wrap, gap: 8 },
        { kind: AxisTickLabelAvoidKind.Hide, strategy: 'parity', preserveEnds: false, gap: 2 },
      ],
      bounds: { overflow: 'hide', tolerance: 3 },
    };
    expect(AxisTickLabelLayoutSchema.parse(chain)).toEqual(chain);
    expect(AxisTickLabelAvoidStrategySchema.parse({ kind: 'rotate', angles: [-45] })).toEqual({
      kind: 'rotate',
      angles: [-45],
    });
  });

  it('将 angles 与 avoid 导出为带 minItems: 1、prefixItems 与 items 的非空 rest-tuple JSON Schema', () => {
    const rotateJson = toJSONSchema(AxisTickLabelRotateStrategySchema) as {
      description?: string;
      properties?: Record<string, { type?: string; minItems?: number; prefixItems?: Array<unknown>; items?: unknown }>;
    };
    expect(rotateJson.description).toBeTruthy();
    expect(rotateJson.properties?.angles).toMatchObject({
      type: 'array',
      minItems: 1,
      prefixItems: [{ type: 'number' }],
      items: { type: 'number' },
    });

    const layoutJson = toJSONSchema(AxisTickLabelLayoutSchema) as {
      description?: string;
      anyOf?: Array<{
        type?: string;
        properties?: {
          avoid?: {
            anyOf?: Array<{ type?: string; minItems?: number; prefixItems?: Array<unknown>; items?: unknown }>;
          };
        };
      }>;
    };
    expect(layoutJson.description).toBeTruthy();
    const configBranch = layoutJson.anyOf?.find(branch => branch.type === 'object');
    const avoidTupleBranch = configBranch?.properties?.avoid?.anyOf?.find(branch => branch.type === 'array');
    expect(avoidTupleBranch).toMatchObject({
      type: 'array',
      minItems: 1,
    });
    expect(avoidTupleBranch?.prefixItems).toHaveLength(1);
    expect(avoidTupleBranch?.items).toBeDefined();

    // 确认 5 类独立策略与 bounds 均可导出带 description 的 JSON Schema
    for (const schema of [
      AxisTickLabelStaggerStrategySchema,
      AxisTickLabelEllipsisStrategySchema,
      AxisTickLabelWrapStrategySchema,
      AxisTickLabelHideStrategySchema,
      AxisTickLabelAvoidStrategySchema,
      AxisTickLabelBoundsSchema,
    ]) {
      const exported = toJSONSchema(schema) as { description?: string };
      expect(exported.description).toBeTruthy();
    }
  });

  it('拒绝空数组 avoid / angles、wrap.maxLines、非法数值域及旧平铺键，并保留精确嵌套路径', () => {
    // 旧键：layout.rotate / hide / sampleSize
    const legacyResult = PlotSchema.safeParse(minimalPlotWithAxisLayout({ rotate: false }));
    expect(legacyResult.success).toBe(false);
    if (!legacyResult.success) {
      const leafIssues = collectLeafIssues(legacyResult.error.issues);
      expect(leafIssues).toContainEqual({
        code: 'unrecognized_keys',
        path: ['guides', 0, 'tickLabels', 'layout'],
        keys: ['rotate'],
      });
    }

    // 空 avoid 数组
    const emptyAvoid = PlotSchema.safeParse(minimalPlotWithAxisLayout({ avoid: [] }));
    expect(emptyAvoid.success).toBe(false);
    if (!emptyAvoid.success) {
      const leafIssues = collectLeafIssues(emptyAvoid.error.issues);
      expect(leafIssues.some(issue => issue.path.join('.') === 'guides.0.tickLabels.layout.avoid.0')).toBe(true);
    }

    // 空 angles 数组与非有限角度
    expect(AxisTickLabelRotateStrategySchema.safeParse({ kind: 'rotate', angles: [] }).success).toBe(false);
    expect(AxisTickLabelRotateStrategySchema.safeParse({ kind: 'rotate', angles: [Number.NaN] }).success).toBe(false);
    expect(
      AxisTickLabelRotateStrategySchema.safeParse({ kind: 'rotate', angles: [Number.POSITIVE_INFINITY] }).success,
    ).toBe(false);
    expect(AxisTickLabelRotateStrategySchema.safeParse({ kind: 'rotate', sampleSize: 4 }).success).toBe(false);

    // stagger / ellipsis / hide 数值约束
    expect(AxisTickLabelStaggerStrategySchema.safeParse({ kind: 'stagger', rows: 1 }).success).toBe(false);
    expect(AxisTickLabelStaggerStrategySchema.safeParse({ kind: 'stagger', gap: -1 }).success).toBe(false);
    expect(AxisTickLabelEllipsisStrategySchema.safeParse({ kind: 'ellipsis', maxLines: 0 }).success).toBe(false);
    expect(AxisTickLabelEllipsisStrategySchema.safeParse({ kind: 'ellipsis', gap: -0.5 }).success).toBe(false);
    expect(AxisTickLabelHideStrategySchema.safeParse({ kind: 'hide', gap: -1 }).success).toBe(false);
    expect(AxisTickLabelEllipsisStrategySchema.safeParse({ kind: 'ellipsis', separation: 4 }).success).toBe(false);
    expect(AxisTickLabelHideStrategySchema.safeParse({ kind: 'hide', separation: 0 }).success).toBe(false);

    // wrap 严格拒绝 maxLines
    const wrapMaxLines = PlotSchema.safeParse(minimalPlotWithAxisLayout({ avoid: [{ kind: 'wrap', maxLines: 2 }] }));
    expect(wrapMaxLines.success).toBe(false);
    if (!wrapMaxLines.success) {
      const leafIssues = collectLeafIssues(wrapMaxLines.error.issues);
      expect(leafIssues).toContainEqual({
        code: 'unrecognized_keys',
        path: ['guides', 0, 'tickLabels', 'layout', 'avoid', 0],
        keys: ['maxLines'],
      });
    }
  });
});
