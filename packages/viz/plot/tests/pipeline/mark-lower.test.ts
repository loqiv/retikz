import type { IRChild, IRCoordinate, IRNode, IRNodeLabel, IRPath, IRPathLabel, IRScope } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import { describe, expect, it, vi } from 'vitest';

import type {
  AnyMarkLowerDefinition,
  IRPlot,
  MarkLowerContext,
  MarkLowerPathPatchContext,
  PlotLowerOptions,
} from '../../src';
import {
  BUILTIN_MARK_LOWERS,
  resolveMarkLowerRegistry,
  createPlotLocator,
  defineChannel,
  defineMarkLower,
  PlotSchema,
  PlotWarningCode,
  RetikzPlotError,
  RetikzPlotErrorCode,
} from '../../src';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import { measureLabel } from '../helpers/text-measurement';

const collectNodes = (child: IRChild): Array<IRNode> =>
  child.type === 'node'
    ? child.id?.endsWith('.plotArea')
      ? []
      : [child as IRNode]
    : child.type === 'scope'
      ? (child as IRScope).children.flatMap(collectNodes)
      : [];

const collectPaths = (child: IRChild): Array<IRPath> =>
  child.type === 'path'
    ? [child as IRPath]
    : child.type === 'scope'
      ? (child as IRScope).children.flatMap(collectPaths)
      : [];

const collectCoordinates = (child: IRChild): Array<IRCoordinate> =>
  child.type === 'coordinate'
    ? [child as IRCoordinate]
    : child.type === 'scope'
      ? (child as IRScope).children.flatMap(collectCoordinates)
      : [];

const collectScopes = (child: IRChild): Array<IRScope> =>
  child.type === 'scope' ? [child as IRScope, ...(child as IRScope).children.flatMap(collectScopes)] : [];

const lowerOf = (spec: IRPlot, rows: Array<DataRecord>, options: PlotLowerOptions = {}) =>
  lowerPlotCandidate(
    spec,
    { d: rows },
    { layout: { width: 200, height: 100 }, ...options, textMeasurer: measureLabel },
  );

const baseCartesianSpec = (marks: Array<unknown>, extra: Record<string, unknown> = {}): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    id: 'ml-plot',
    data: { reference: 'd' },
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    scales: [
      { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
      { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
    ],
    marks,
    ...extra,
  });

describe('ADR-040 统一 MarkLowerDefinition 协议', () => {
  it('TC-05: BUILTIN_MARK_LOWERS 包含 4 类内置定义；省略 lower 与显式引用内置名产出独立预期具体值且彼此等价', () => {
    expect(BUILTIN_MARK_LOWERS.map(def => def.name)).toEqual(['point', 'interval', 'path', 'link']);

    // 1. Point
    const pointRows = [
      { x: 0, y: 0 },
      { x: 10, y: 10 },
    ];
    const pointImplicit = baseCartesianSpec([
      {
        type: 'point',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        properties: { autoPadding: false, color: '#112233' },
      },
    ]);
    const pointExplicit = baseCartesianSpec([
      {
        type: 'point',
        lower: 'point',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        properties: { autoPadding: false, color: '#112233' },
      },
    ]);
    const pRes1 = lowerOf(pointImplicit, pointRows);
    const pRes2 = lowerOf(pointExplicit, pointRows);
    expect(pRes1.child).toEqual(pRes2.child);
    const pNodes = collectNodes(pRes2.child);
    expect(pNodes).toHaveLength(2);
    expect(pNodes[0].position).toEqual([0, 100]);
    expect(pNodes[1].position).toEqual([200, 0]);
    expect(collectScopes(pRes2.child).some(s => s.defaults?.node?.style?.fill === '#112233')).toBe(true);
    const pLoc1 = createPlotLocator(
      pointImplicit,
      { d: pointRows },
      { layout: { width: 200, height: 100 }, environment: {} },
    );
    const pLoc2 = createPlotLocator(
      pointExplicit,
      { d: pointRows },
      { layout: { width: 200, height: 100 }, environment: {} },
    );
    expect(pLoc1.datum(0)?.position).toEqual([0, 100]);
    expect(pLoc2.datum(1)?.position).toEqual([200, 0]);

    // 2. Interval
    const intervalRows = [
      { c: 'A', v: 4 },
      { c: 'B', v: 8 },
    ];
    const makeInterval = (lower?: string) =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        id: 'iv-plot',
        data: { reference: 'd' },
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        scales: [
          { type: 'band', name: 'x' },
          { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        ],
        marks: [
          {
            type: 'interval',
            ...(lower === undefined ? {} : { lower }),
            encodings: { position: { x: { field: 'c' }, y: { field: 'v' } } },
            properties: { fill: '#225588' },
          },
        ],
      });
    const iRes1 = lowerOf(makeInterval(), intervalRows);
    const iRes2 = lowerOf(makeInterval('interval'), intervalRows);
    expect(iRes1.child).toEqual(iRes2.child);
    const iNodes = collectNodes(iRes2.child);
    expect(iNodes).toHaveLength(2);
    expect(collectScopes(iRes2.child).some(s => s.defaults?.node?.style?.fill === '#225588')).toBe(true);
    // 200x100，x: band(['A','B']) 默认 paddingInner=0.1/paddingOuter=0.1 -> step = 200/2.1，中心 110/2.1 与 310/2.1；y: [0,10] -> v=4 中心 80，v=8 中心 60
    const bandCenterA = (0.55 * 200) / 2.1;
    const bandCenterB = (1.55 * 200) / 2.1;
    expect(iNodes[0].position).toEqual([expect.closeTo(bandCenterA, 6), expect.closeTo(80, 6)]);
    expect(iNodes[1].position).toEqual([expect.closeTo(bandCenterB, 6), expect.closeTo(60, 6)]);
    const iLoc1 = createPlotLocator(
      makeInterval(),
      { d: intervalRows },
      { layout: { width: 200, height: 100 }, environment: {} },
    );
    const iLoc2 = createPlotLocator(
      makeInterval('interval'),
      { d: intervalRows },
      { layout: { width: 200, height: 100 }, environment: {} },
    );
    expect(iLoc2.datum(0)?.position).toEqual([expect.closeTo(bandCenterA, 6), expect.closeTo(80, 6)]);
    expect(iLoc2.datum(1)?.position).toEqual([expect.closeTo(bandCenterB, 6), expect.closeTo(60, 6)]);
    expect(iLoc2.datum(0)?.position).toEqual(iLoc1.datum(0)?.position);
    expect(iLoc2.datum(1)?.position).toEqual(iLoc1.datum(1)?.position);

    // 3. Path
    const pathRows = [
      { x: 0, y: 2 },
      { x: 5, y: 8 },
      { x: 10, y: 4 },
    ];
    const path1 = baseCartesianSpec([
      {
        type: 'path',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        properties: { stroke: '#aa3300' },
      },
    ]);
    const path2 = baseCartesianSpec([
      {
        type: 'path',
        lower: 'path',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        properties: { stroke: '#aa3300' },
      },
    ]);
    const paRes1 = lowerOf(path1, pathRows);
    const paRes2 = lowerOf(path2, pathRows);
    expect(paRes1.child).toEqual(paRes2.child);
    const paPath = collectPaths(paRes2.child)[0];
    expect(paPath.style?.stroke).toBe('#aa3300');
    expect(collectScopes(paRes2.child).some(s => s.defaults?.path?.style?.strokeWidth === 2)).toBe(true);
    expect(paPath.children.map(s => s.kind)).toEqual(['move', 'line', 'line']);
    expect(paPath.children[0]).toMatchObject({ kind: 'move', to: [expect.closeTo(0, 6), expect.closeTo(80, 6)] });
    expect(paPath.children[1]).toMatchObject({ kind: 'line', to: [expect.closeTo(100, 6), expect.closeTo(20, 6)] });
    expect(paPath.children[2]).toMatchObject({ kind: 'line', to: [expect.closeTo(200, 6), expect.closeTo(60, 6)] });
    const paLoc1 = createPlotLocator(path1, { d: pathRows }, { layout: { width: 200, height: 100 }, environment: {} });
    const paLoc2 = createPlotLocator(path2, { d: pathRows }, { layout: { width: 200, height: 100 }, environment: {} });
    expect(paLoc2.datum(1)?.position).toEqual([expect.closeTo(100, 6), expect.closeTo(20, 6)]);
    expect(paLoc2.datum(1)?.position).toEqual(paLoc1.datum(1)?.position);

    // 4. Link
    const linkRows = [{ x1: 1, y1: 2, x2: 9, y2: 8 }];
    const link1 = baseCartesianSpec([
      {
        type: 'link',
        encodings: {
          from: { x: { field: 'x1' }, y: { field: 'y1' } },
          to: { x: { field: 'x2' }, y: { field: 'y2' } },
        },
        properties: { stroke: '#006644' },
      },
    ]);
    const link2 = baseCartesianSpec([
      {
        type: 'link',
        lower: 'link',
        encodings: {
          from: { x: { field: 'x1' }, y: { field: 'y1' } },
          to: { x: { field: 'x2' }, y: { field: 'y2' } },
        },
        properties: { stroke: '#006644' },
      },
    ]);
    const lRes1 = lowerOf(link1, linkRows);
    const lRes2 = lowerOf(link2, linkRows);
    expect(lRes1.child).toEqual(lRes2.child);
    const lPath = collectPaths(lRes2.child)[0];
    expect(lPath.style?.stroke).toBe('#006644');
    expect(lPath.children[0]).toMatchObject({ kind: 'move', to: [expect.closeTo(20, 6), expect.closeTo(80, 6)] });
    expect(lPath.children[1]).toMatchObject({ kind: 'line', to: [expect.closeTo(180, 6), expect.closeTo(20, 6)] });
    const lLoc1 = createPlotLocator(link1, { d: linkRows }, { layout: { width: 200, height: 100 }, environment: {} });
    const lLoc2 = createPlotLocator(link2, { d: linkRows }, { layout: { width: 200, height: 100 }, environment: {} });
    expect(lLoc2.datum(0)?.position).toEqual([expect.closeTo(20, 6), expect.closeTo(80, 6)]);
    expect(lLoc2.datum(0)?.position).toEqual(lLoc1.datum(0)?.position);
  });

  it('TC-06: resolveMarkLowerRegistry 拒绝与内置保留名冲突及自定义彼此重名', () => {
    const collideBuiltin = defineMarkLower({
      name: 'point',
      mode: 'patch',
      marks: ['point'],
      patch: { node: () => {} },
    });
    expect(() => resolveMarkLowerRegistry([collideBuiltin])).toThrow(
      expect.objectContaining({
        code: RetikzPlotErrorCode.ProviderDuplicate,
        details: expect.objectContaining({ providerKey: 'point' }),
      }),
    );

    const custom = defineMarkLower({
      name: 'dup-lower',
      mode: 'patch',
      marks: ['point'],
      patch: { node: () => {} },
    });
    expect(() => resolveMarkLowerRegistry([custom, custom])).toThrow(
      expect.objectContaining({
        code: RetikzPlotErrorCode.ProviderDuplicate,
        details: expect.objectContaining({ providerKey: 'dup-lower' }),
      }),
    );
  });

  it('TC-07: 声明级引用与参数校验在正常数据与空数据 / 空几何下均 fail-loud，且空几何下零调用 evaluator/patch', () => {
    const evalSpy = vi.fn(() => 1);
    const patchSpy = vi.fn();
    const probeChannel = defineChannel<number>({
      channel: 'probe',
      bind: () => ({ evaluate: evalSpy }),
    });
    const pathOnlyReplace = defineMarkLower({
      name: 'path-only-replace',
      mode: 'replace',
      mark: 'path',
      lower: () => null,
    });
    const pathOnlyPatch = defineMarkLower({
      name: 'path-only-patch',
      mode: 'patch',
      marks: ['path'],
      patch: {
        path: () => {
          patchSpy();
        },
      },
    });
    const nodeOnlyPatch = defineMarkLower({
      name: 'node-only-patch',
      mode: 'patch',
      patch: {
        node: () => {
          patchSpy();
        },
      },
    });

    const datasetsToCheck: Array<Array<DataRecord>> = [[{ x: 2, y: 3, p: 1 }], [], [{ x: null, y: null, p: 1 }]];

    for (const rows of datasetsToCheck) {
      // 1. 未知 name -> ProviderUnknown (含 available)
      expect(() =>
        lowerOf(
          baseCartesianSpec([
            {
              type: 'point',
              lower: 'missing-lower',
              encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, channels: { probe: 'p' } },
            },
          ]),
          rows,
          { definitions: { channels: [probeChannel] } },
        ),
      ).toThrow(
        expect.objectContaining({
          code: RetikzPlotErrorCode.ProviderUnknown,
          details: expect.objectContaining({
            providerKey: 'missing-lower',
            available: expect.arrayContaining(['interval', 'link', 'path', 'point']),
          }),
        }),
      );

      // 2. 内置保留名带 params -> LayoutInvalid
      expect(() =>
        lowerOf(
          baseCartesianSpec([
            {
              type: 'point',
              lower: { name: 'point', params: { a: 1 } },
              encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
            },
          ]),
          rows,
        ),
      ).toThrow(expect.objectContaining({ code: RetikzPlotErrorCode.LayoutInvalid }));

      // 3. replace mark 不匹配 -> LayoutInvalid
      expect(() =>
        lowerOf(
          baseCartesianSpec([
            {
              type: 'point',
              lower: 'path-only-replace',
              encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
            },
          ]),
          rows,
          { definitions: { markLowers: [pathOnlyReplace] } },
        ),
      ).toThrow(expect.objectContaining({ code: RetikzPlotErrorCode.LayoutInvalid }));

      // 4. patch marks 不匹配 -> LayoutInvalid
      expect(() =>
        lowerOf(
          baseCartesianSpec([
            {
              type: 'point',
              lower: 'path-only-patch',
              encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
            },
          ]),
          rows,
          { definitions: { markLowers: [pathOnlyPatch] } },
        ),
      ).toThrow(expect.objectContaining({ code: RetikzPlotErrorCode.LayoutInvalid }));

      // 5. patch 宿主槽位不匹配 -> LayoutInvalid
      expect(() =>
        lowerOf(
          baseCartesianSpec([
            {
              type: 'path',
              lower: 'node-only-patch',
              encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
            },
          ]),
          rows,
          { definitions: { markLowers: [nodeOnlyPatch] } },
        ),
      ).toThrow(expect.objectContaining({ code: RetikzPlotErrorCode.LayoutInvalid }));
    }

    expect(evalSpy).not.toHaveBeenCalled();
    expect(patchSpy).not.toHaveBeenCalled();
  });

  it('TC-08: parseParams 按图元单次解析、原样透传、异常包装/透传与静态类型防错守卫', () => {
    const parsePatchSpy = vi.fn((raw: Readonly<Record<string, unknown>> | undefined) => ({
      radius: typeof raw?.radius === 'number' ? raw.radius : 4,
    }));
    const parsedPatch = defineMarkLower({
      name: 'parsed-patch',
      mode: 'patch',
      marks: ['point'],
      parseParams: parsePatchSpy,
      patch: {
        node: (node, ctx) => {
          node.layout = { ...node.layout, minimumSize: ctx.params.radius * 2 };
        },
      },
    });

    const parseReplaceSpy = vi.fn((raw: Readonly<Record<string, unknown>> | undefined) => ({
      radius: typeof raw?.radius === 'number' ? raw.radius : 5,
    }));
    const parsedReplace = defineMarkLower({
      name: 'parsed-replace',
      mode: 'replace',
      mark: 'point',
      parseParams: parseReplaceSpy,
      lower: ctx =>
        ctx.compiled.items.map((item, itemIndex) => ({
          itemIndex,
          children: { type: 'node', position: item.position, layout: { minimumSize: ctx.params.radius * 3 } },
        })),
    });

    const observedRawParams: Array<unknown> = [];
    const rawParamsPatch = defineMarkLower({
      name: 'raw-params-patch',
      mode: 'patch',
      marks: ['point'],
      patch: {
        node: (_node, ctx) => {
          observedRawParams.push(ctx.params);
        },
      },
    });

    // 静态防错守卫（由 tsc --noEmit 校验，不运行）：证明无法通过裸对象、展开复制或错配参数绕过静态关联
    const _staticNegativeChecks = () => {
      const validReplace = defineMarkLower({
        name: 'valid-replace',
        mode: 'replace',
        mark: 'point',
        parseParams: () => ({ radius: 1 }),
        lower: ctx => {
          ctx.params.radius.toFixed();
          return null;
        },
      });
      const validPatch = defineMarkLower({
        name: 'valid-patch',
        mode: 'patch',
        marks: ['point'],
        parseParams: () => ({ radius: 1 }),
        patch: {
          node: (_node, ctx) => {
            ctx.params.radius.toFixed();
          },
        },
      });

      const _badRawReplace: AnyMarkLowerDefinition = {
        name: 'bad-raw-replace',
        mode: 'replace',
        mark: 'point',
        parseParams: () => ({ color: 'red' }),
        // @ts-expect-error raw object cannot pass narrow params to AnyMarkLowerDefinition
        lower: (ctx: MarkLowerContext<'point', { radius: number }>) => {
          ctx.params.radius.toFixed();
          return null;
        },
      };

      const _badRawPatch: AnyMarkLowerDefinition = {
        name: 'bad-raw-patch',
        mode: 'patch',
        marks: ['point'],
        parseParams: () => ({ color: 'red' }),
        patch: {
          // @ts-expect-error raw object cannot pass narrow params to AnyMarkLowerDefinition
          node: (_node: IRNode, ctx: { params: { radius: number } }) => {
            ctx.params.radius.toFixed();
          },
        },
      };

      const _badSpreadReplace: AnyMarkLowerDefinition = {
        ...validReplace,
        // @ts-expect-error spread cannot inject/replace parseParams on AnyMarkLowerDefinition
        parseParams: () => ({ radius: 'invalid' }),
      };

      const _badSpreadPatch: AnyMarkLowerDefinition = {
        ...validPatch,
        // @ts-expect-error spread cannot inject/replace parseParams on AnyMarkLowerDefinition
        parseParams: () => ({ radius: 'invalid' }),
      };

      defineMarkLower({
        name: 'mismatch-in-define',
        mode: 'replace',
        mark: 'point',
        // @ts-expect-error mismatched parseParams return type vs lower ctx.params
        parseParams: () => ({ color: 'red' }),
        lower: (ctx: MarkLowerContext<'point', { radius: number }>) => {
          ctx.params.radius.toFixed();
          return null;
        },
      });

      // @ts-expect-error without parseParams, params is locked to RawMarkLowerParams
      defineMarkLower({
        name: 'narrow-without-parse',
        mode: 'replace',
        mark: 'point',
        lower: (ctx: MarkLowerContext<'point', { radius: number }>) => {
          ctx.params.radius.toFixed();
          return null;
        },
      });

      // CR-01: 中间对象结构赋值夹带不兼容对侧宿主处理器须被互斥 `?: never` 拒收
      const unsafeNodePlusPath = {
        node: () => {},
        path: (_: IRPath, ctx: { params: { radius: number } }) => ctx.params.radius.toFixed(),
      };
      const _badStructuralPatch: AnyMarkLowerDefinition = {
        name: 'unsafe-structural',
        mode: 'patch',
        // @ts-expect-error opposite-host handler with incompatible params cannot bypass exclusive union branches
        patch: unsafeNodePlusPath,
      };
      const unsafePathPlusNode = {
        path: () => {},
        node: (_: IRNode, ctx: { params: { radius: number } }) => ctx.params.radius.toFixed(),
      };
      const _badStructuralPathPatch: AnyMarkLowerDefinition = {
        name: 'unsafe-structural-path',
        mode: 'patch',
        marks: ['path'],
        // @ts-expect-error node handler with incompatible params cannot pass path-only branch
        patch: unsafePathPlusNode,
      };

      void [
        _badRawReplace,
        _badRawPatch,
        _badSpreadReplace,
        _badSpreadPatch,
        _badStructuralPatch,
        _badStructuralPathPatch,
      ];
    };
    void _staticNegativeChecks;

    // CR-02: 对象展开副本 `{ ...parsedPatch, name: 'copy' }` 在多行 + 多处理器（node & nodeLabel）下仍仅执行一次 parseParams，且解析异常原样传播
    const spreadParseSpy = vi.fn((raw: Readonly<JsonObject> | undefined) => {
      if (raw?.fail === true) throw new Error('spread-parse-boom');
      return { radius: typeof raw?.radius === 'number' ? raw.radius : 3 };
    });
    const baseMultiHandlerPatch = defineMarkLower({
      name: 'base-multi-handler',
      mode: 'patch',
      marks: ['point'],
      parseParams: spreadParseSpy,
      patch: {
        node: (node, ctx) => {
          node.layout = { ...node.layout, minimumSize: ctx.params.radius * 2 };
        },
        nodeLabel: (label, ctx) => {
          label.opacity = ctx.params.radius / 10;
        },
      },
    });
    const spreadCopyPatch = { ...baseMultiHandlerPatch, name: 'spread-copy-patch' };
    const spreadRows = [
      { x: 1, y: 1 },
      { x: 5, y: 5 },
      { x: 9, y: 9 },
    ];
    const spreadRes = lowerOf(
      baseCartesianSpec([
        {
          type: 'point',
          lower: { name: 'spread-copy-patch', params: { radius: 8 } },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { label: { text: 'L' } },
        },
      ]),
      spreadRows,
      { definitions: { markLowers: [spreadCopyPatch] } },
    );
    expect(spreadParseSpy).toHaveBeenCalledTimes(1);
    expect(collectNodes(spreadRes.child).map(n => n.layout?.minimumSize)).toEqual([16, 16, 16]);
    expect(collectNodes(spreadRes.child).map(n => (n.label as { opacity?: number } | undefined)?.opacity)).toEqual([
      0.8, 0.8, 0.8,
    ]);
    expect(() =>
      lowerOf(
        baseCartesianSpec([
          {
            type: 'point',
            lower: { name: 'spread-copy-patch', params: { fail: true } },
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          },
        ]),
        spreadRows,
        { definitions: { markLowers: [spreadCopyPatch] } },
      ),
    ).toThrow(expect.objectContaining({ cause: expect.objectContaining({ message: 'spread-parse-boom' }) }));

    // R2-01: 嵌套展开 `{ ...def, name: 'nested', patch: { ...def.patch } }` 在多行 + 多处理器下同样仅解析一次
    spreadParseSpy.mockClear();
    const nestedSpreadCopyPatch = {
      ...baseMultiHandlerPatch,
      name: 'nested-spread-copy-patch',
      patch: { ...baseMultiHandlerPatch.patch },
    } as AnyMarkLowerDefinition;
    const nestedSpreadRes = lowerOf(
      baseCartesianSpec([
        {
          type: 'point',
          lower: { name: 'nested-spread-copy-patch', params: { radius: 5 } },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { label: { text: 'L' } },
        },
      ]),
      spreadRows,
      { definitions: { markLowers: [nestedSpreadCopyPatch] } },
    );
    expect(spreadParseSpy).toHaveBeenCalledTimes(1);
    expect(collectNodes(nestedSpreadRes.child).map(n => n.layout?.minimumSize)).toEqual([10, 10, 10]);
    expect(
      collectNodes(nestedSpreadRes.child).map(n => (n.label as { opacity?: number } | undefined)?.opacity),
    ).toEqual([0.5, 0.5, 0.5]);

    const multiRows = [
      { x: 1, y: 1 },
      { x: 5, y: 5 },
      { x: 9, y: 9 },
    ];
    const parsedPatchRes = lowerOf(
      baseCartesianSpec([
        {
          type: 'point',
          lower: { name: 'parsed-patch', params: { radius: 7 } },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ]),
      multiRows,
      { definitions: { markLowers: [parsedPatch] } },
    );
    expect(parsePatchSpy).toHaveBeenCalledTimes(1);
    expect(collectNodes(parsedPatchRes.child).map(n => n.layout?.minimumSize)).toEqual([14, 14, 14]);

    const parsedReplaceRes = lowerOf(
      baseCartesianSpec([
        {
          type: 'point',
          lower: { name: 'parsed-replace', params: { radius: 6 } },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ]),
      multiRows,
      { definitions: { markLowers: [parsedReplace] } },
    );
    expect(parseReplaceSpy).toHaveBeenCalledTimes(1);
    expect(collectNodes(parsedReplaceRes.child).map(n => n.layout?.minimumSize)).toEqual([18, 18, 18]);

    // 无 parseParams：原样透传 params 与省略时 undefined
    lowerOf(
      baseCartesianSpec([
        {
          type: 'point',
          lower: { name: 'raw-params-patch', params: { tag: 'v1' } },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
        {
          type: 'point',
          lower: 'raw-params-patch',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ]),
      [{ x: 2, y: 2 }],
      { definitions: { markLowers: [rawParamsPatch] } },
    );
    expect(observedRawParams).toEqual([{ tag: 'v1' }, undefined]);

    // 异常：RetikzPlotError 原样透传，普通 Error 包装保留 cause 与图元位置
    const domainError = new RetikzPlotError('custom domain error', { code: RetikzPlotErrorCode.LayoutInvalid });
    const rawCause = new Error('raw boom');
    const throwingDomain = defineMarkLower({
      name: 'throw-domain',
      mode: 'patch',
      marks: ['point'],
      parseParams: () => {
        throw domainError;
      },
      patch: { node: () => {} },
    });
    const throwingRaw = defineMarkLower({
      name: 'throw-raw',
      mode: 'replace',
      mark: 'point',
      lower: () => {
        throw rawCause;
      },
    });

    let caughtDomain: unknown;
    try {
      lowerOf(
        baseCartesianSpec([
          {
            id: 'mErr1',
            type: 'point',
            lower: 'throw-domain',
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          },
        ]),
        [{ x: 1, y: 1 }],
        { definitions: { markLowers: [throwingDomain] } },
      );
    } catch (e) {
      caughtDomain = e;
    }
    expect(caughtDomain).toBe(domainError);

    let caughtRaw: unknown;
    try {
      lowerOf(
        baseCartesianSpec([
          {
            id: 'mErr2',
            type: 'point',
            lower: 'throw-raw',
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          },
        ]),
        [{ x: 1, y: 1 }],
        { definitions: { markLowers: [throwingRaw] } },
      );
    } catch (e) {
      caughtRaw = e;
    }
    expect(caughtRaw).toBeInstanceOf(RetikzPlotError);
    expect((caughtRaw as Error).message).toMatch(/Mark "mErr2" lower "throw-raw"/);
    expect((caughtRaw as Error & { cause?: unknown }).cause).toBe(rawCause);
  });

  it('TC-09: patch.node 多通道联合计算 + mergeGraphicStyle + 保留未改内置属性 + post-patch locator.datum 坐标', () => {
    const chA = defineChannel<number>({
      channel: 'alphaA',
      bind: ctx => ({ evaluate: row => (typeof ctx.read(row) === 'number' ? (ctx.read(row) as number) : undefined) }),
    });
    const chB = defineChannel<number>({
      channel: 'shiftX',
      bind: ctx => ({ evaluate: row => (typeof ctx.read(row) === 'number' ? (ctx.read(row) as number) : undefined) }),
    });
    const combinedPatch = defineMarkLower({
      name: 'combined-node-patch',
      mode: 'patch',
      marks: ['point'],
      patch: {
        node: (node, ctx) => {
          const a = ctx.channel('alphaA');
          const dx = ctx.channel('shiftX');
          if (typeof a === 'number') {
            node.style = ctx.mergeGraphicStyle(node.style, { opacity: { fill: a } });
          }
          if (typeof dx === 'number' && Array.isArray(node.position)) {
            node.position = [node.position[0] + dx, node.position[1]];
          }
        },
      },
    });

    const spec = baseCartesianSpec([
      {
        type: 'point',
        lower: 'combined-node-patch',
        encodings: {
          position: { x: { field: 'x' }, y: { field: 'y' } },
          size: 'sz',
          channels: { alphaA: 'a', shiftX: 'dx' },
        },
        properties: { autoPadding: false, opacity: 0.8 },
      },
    ]);
    const rows = [{ x: 5, y: 5, sz: 10, a: 0.5, dx: 25 }];
    const baseSpec = baseCartesianSpec([
      {
        type: 'point',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, size: 'sz' },
        properties: { autoPadding: false, opacity: 0.8 },
      },
    ]);

    const baseNode = collectNodes(lowerOf(baseSpec, rows).child)[0];
    const patchedNode = collectNodes(
      lowerOf(spec, rows, { definitions: { channels: [chA, chB], markLowers: [combinedPatch] } }).child,
    )[0];

    expect(patchedNode.layout?.minimumSize).toBe(baseNode.layout?.minimumSize);
    expect(patchedNode.style?.opacity).toEqual({ overall: 0.8, fill: 0.5 });

    const loc = createPlotLocator(
      spec,
      { d: rows },
      {
        layout: { width: 200, height: 100 },
        definitions: { channels: [chA, chB], markLowers: [combinedPatch] },
        environment: {},
      },
    );
    expect(loc.datum(0)?.position).toEqual([
      (baseNode.position as [number, number])[0] + 25,
      (baseNode.position as [number, number])[1],
    ]);
  });

  it('TC-10: patch.nodeLabel / patch.pathLabel 保留原始标签索引、支持 Ribbon kindOptions.label 与事务回滚', () => {
    const tagChannel = defineChannel<string>({
      channel: 'tag',
      bind: ctx => ({ evaluate: row => (typeof ctx.read(row) === 'string' ? (ctx.read(row) as string) : undefined) }),
    });
    const observedIndices: Array<number> = [];
    const labelPatch = defineMarkLower({
      name: 'label-index-patch',
      mode: 'patch',
      patch: {
        nodeLabel: (label, ctx) => {
          observedIndices.push(ctx.labelIndex);
          const tag = ctx.labelChannel(ctx.labelIndex, 'tag');
          if (typeof tag === 'string') {
            label.text = `${String(label.text)}:${tag}`;
            delete label.distance;
          }
        },
        pathLabel: (label, ctx) => {
          observedIndices.push(ctx.labelIndex);
          const tag = ctx.labelChannel(ctx.labelIndex, 'tag');
          if (typeof tag === 'string') {
            label.text = `${String(label.text)}:${tag}`;
          }
        },
      },
    });

    // ① 双标签 [缺失文本, 有效文本] 压缩后仍以 labelIndex: 1 调用补丁并读取 labelChannel(1, 'tag')
    const pointSpec = baseCartesianSpec([
      {
        type: 'point',
        lower: 'label-index-patch',
        encodings: {
          position: { x: { field: 'x' }, y: { field: 'y' } },
          label: [{ text: 'missing' }, { text: 'valid', channels: { tag: 't' } }],
        },
        properties: { label: [{}, { distance: 10 }] },
      },
    ]);
    const pointNode = collectNodes(
      lowerOf(pointSpec, [{ x: 5, y: 5, missing: null, valid: 'OK', t: 'VIP' }], {
        definitions: { channels: [tagChannel], markLowers: [labelPatch] },
      }).child,
    )[0];
    expect(observedIndices).toEqual([1]);
    expect(pointNode.label).toEqual({ text: 'OK:VIP' });
    expect(pointNode.label as IRNodeLabel).not.toHaveProperty('distance');

    // ② Ribbon Link 的 kindOptions.label 触发 patch.pathLabel
    observedIndices.length = 0;
    const ribbonSpec = baseCartesianSpec([
      {
        type: 'link',
        lower: 'label-index-patch',
        encodings: {
          from: { x: { field: 'x1' }, y: { field: 'y1' } },
          to: { x: { field: 'x2' }, y: { field: 'y2' } },
          label: { text: 'lbl', channels: { tag: 't' } },
        },
        properties: { kind: 'ribbon', ribbon: { width: { kind: 'fixed', value: 8 } } },
      },
    ]);
    const ribbonPath = collectPaths(
      lowerOf(ribbonSpec, [{ x1: 1, y1: 2, x2: 9, y2: 8, lbl: 'Flow', t: 'R1' }], {
        definitions: { channels: [tagChannel], markLowers: [labelPatch] },
      }).child,
    )[0];
    expect(observedIndices).toEqual([0]);
    expect((ribbonPath as unknown as { kindOptions?: { label?: IRPathLabel } }).kindOptions?.label).toMatchObject({
      text: 'Flow:R1',
    });
  });

  it('TC-11: patch.path 区分 Path 分段与 Link 实例上下文、精确代表行游标与未读取通道零求值', () => {
    const unusedSpy = vi.fn(() => undefined);
    const unusedChannel = defineChannel<number>({
      channel: 'unusedCustom',
      bind: () => ({ evaluate: unusedSpy }),
    });
    const dirtyChannel = defineChannel<number>({
      channel: 'dirtyMetric',
      bind: ctx => ({ evaluate: row => (typeof ctx.read(row) === 'number' ? (ctx.read(row) as number) : undefined) }),
    });

    const observedContexts: Array<{
      kind: 'path' | 'link';
      segmentIndex?: number;
      itemIndex?: number;
      series?: unknown;
      rows?: ReadonlyArray<DataRecord>;
      row?: DataRecord;
      instance?: unknown;
    }> = [];
    const inspectPathPatch = defineMarkLower({
      name: 'inspect-path-patch',
      mode: 'patch',
      marks: ['path', 'link'],
      patch: {
        path: (_path, ctx: MarkLowerPathPatchContext) => {
          ctx.channel('dirtyMetric');
          if ('segmentIndex' in ctx) {
            observedContexts.push({
              kind: 'path',
              segmentIndex: ctx.segmentIndex,
              series: ctx.series,
              rows: ctx.rows,
              row: ctx.row,
            });
          } else {
            observedContexts.push({
              kind: 'link',
              itemIndex: ctx.itemIndex,
              instance: ctx.instance,
              row: ctx.row,
            });
          }
        },
      },
    });

    const sharedStart: DataRecord = { x: 0, y: 1, s: 'S1', m: null, u: 1 };
    const seg0Second: DataRecord = { x: 1, y: 2, s: 'S1', m: 1, u: 1 };
    const seg1Second: DataRecord = { x: 3, y: 4, s: 'S1', m: 1, u: 1 };
    const pathRows: Array<DataRecord> = [
      sharedStart,
      seg0Second,
      { x: Number.NaN, y: 3, s: 'S1', m: 1, u: 1 },
      sharedStart,
      seg1Second,
    ];
    const pathRes = lowerOf(
      baseCartesianSpec([
        {
          type: 'path',
          lower: 'inspect-path-patch',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            series: 's',
            channels: { dirtyMetric: 'm', unusedCustom: 'u' },
          },
        },
      ]),
      pathRows,
      { definitions: { channels: [dirtyChannel, unusedChannel], markLowers: [inspectPathPatch] } },
    );

    expect(observedContexts).toEqual([
      {
        kind: 'path',
        segmentIndex: 0,
        series: 'S1',
        rows: [expect.objectContaining({ x: 0, y: 1, s: 'S1' }), expect.objectContaining({ x: 1, y: 2, s: 'S1' })],
        row: expect.objectContaining({ x: 0, y: 1, s: 'S1' }),
      },
      {
        kind: 'path',
        segmentIndex: 1,
        series: 'S1',
        rows: [expect.objectContaining({ x: 0, y: 1, s: 'S1' }), expect.objectContaining({ x: 3, y: 4, s: 'S1' })],
        row: expect.objectContaining({ x: 0, y: 1, s: 'S1' }),
      },
    ]);
    // 同一 DataRecord 作为索引 0 与 3 的代表行 -> 精确报告 count: 2, sampleRowIndices: [0, 3]
    expect(pathRes.warnings).toEqual([
      expect.objectContaining({
        code: PlotWarningCode.MissingChannelValue,
        channel: 'dirtyMetric',
        count: 2,
        sampleRowIndices: [0, 3],
      }),
    ]);
    // 未通过 ctx.channel('unusedCustom') 读取 -> 零求值、零行级告警
    expect(unusedSpy).not.toHaveBeenCalled();

    // Link 上下文提供 itemIndex & 完整 instance
    observedContexts.length = 0;
    const linkRow: DataRecord = { x1: 1, y1: 1, x2: 8, y2: 8, m: 2 };
    lowerOf(
      baseCartesianSpec([
        {
          type: 'link',
          lower: 'inspect-path-patch',
          encodings: {
            from: { x: { field: 'x1' }, y: { field: 'y1' } },
            to: { x: { field: 'x2' }, y: { field: 'y2' } },
            channels: { dirtyMetric: 'm' },
          },
        },
      ]),
      [linkRow],
      { definitions: { channels: [dirtyChannel], markLowers: [inspectPathPatch] } },
    );
    expect(observedContexts).toEqual([
      {
        kind: 'link',
        itemIndex: 0,
        row: linkRow,
        instance: expect.objectContaining({ kind: 'row', row: linkRow, transformedIndex: 0 }),
      },
    ]);
  });

  it('TC-12: Point replace 复用投影、jitter 与分面偏移：支持 1 对多复合图形坐标锚点、显式 anchorTarget 与下游 LinkMark 引用', () => {
    const compositePoint = defineMarkLower({
      name: 'composite-badge',
      mode: 'replace',
      mark: 'point',
      lower: ctx =>
        ctx.compiled.items.map((item, itemIndex) => ({
          itemIndex,
          locatorPosition: item.position,
          children: [
            { type: 'node', position: item.position, shape: 'rectangle' },
            { type: 'node', position: [item.position[0] + 4, item.position[1]], shape: 'circle' },
          ],
        })),
    });

    const anchorTargetPoint = defineMarkLower({
      name: 'anchor-target-badge',
      mode: 'replace',
      mark: 'point',
      lower: ctx =>
        ctx.compiled.items.map((item, itemIndex) => {
          const primary: IRNode = { type: 'node', position: item.position, shape: 'circle' };
          const halo: IRNode = { type: 'node', position: item.position, shape: 'rectangle' };
          return {
            itemIndex,
            anchorTarget: primary,
            children: [halo, primary],
          };
        }),
    });

    // 1. 复合 1 对多 + jitter + 下游 LinkMark + 分面面板偏移
    const facetSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'fc-plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      view: {
        defaultView: 'root',
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            view: 'root',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
            column: { field: 'panel' },
          },
        ],
      },
      marks: [
        {
          id: 'pts',
          type: 'point',
          lower: 'composite-badge',
          anchorId: { field: 'k' },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: {
            autoPadding: false,
            placement: { adjustments: [{ kind: 'jitter', seed: 1 }] },
          },
        },
        {
          id: 'links',
          type: 'link',
          encodings: {
            from: { mark: 'pts', key: { field: 'k' } },
            to: { x: { value: 'G1' }, y: { value: 5 } },
          },
        },
      ],
    });
    const facetRows = [
      { panel: 'P1', k: 'a', x: 'G1', y: 3 },
      { panel: 'P2', k: 'b', x: 'G1', y: 3 },
    ];
    const lowered = lowerOf(facetSpec, facetRows, {
      provenance: true,
      datumProvenance: true,
      definitions: { markLowers: [compositePoint] },
    });
    // 2 panels * 2 composite nodes = 4 nodes + coordinate anchors registered for LinkMark + wrapper provenance meta
    const compositeNodes = collectNodes(lowered.child);
    const coordAnchors = collectCoordinates(lowered.child);
    const linkPaths = collectPaths(lowered.child);
    expect(compositeNodes).toHaveLength(4);
    expect(coordAnchors).toHaveLength(2);
    expect(linkPaths).toHaveLength(2);
    const wrapperScopes = collectScopes(lowered.child).filter(
      s => s.meta?.mark === 'point' && s.meta.transformedIndex === 0,
    );
    expect(wrapperScopes).toHaveLength(2);
    expect(linkPaths[0].children[0]).toMatchObject({ kind: 'move', to: { id: coordAnchors[0].id } });
    expect(linkPaths[1].children[0]).toMatchObject({ kind: 'move', to: { id: coordAnchors[1].id } });

    // 验证精确分面面板偏移：P2 坐标 = P2 局部坐标 + panel translateX
    const panelScopes = collectScopes(lowered.child).filter(s => s.meta?.layer === 'facetPanel');
    const p2Panel = panelScopes.find(s => s.meta?.column === 'P2')!;
    const p2Translate = p2Panel.transforms?.find(t => t.kind === 'translate');
    const p2OffsetX = p2Translate && 'x' in p2Translate ? p2Translate.x : 0;
    expect(p2OffsetX).toBeGreaterThan(0);

    const locator = createPlotLocator(
      facetSpec,
      { d: facetRows },
      {
        layout: { width: 200, height: 100 },
        definitions: { markLowers: [compositePoint] },
        environment: {},
      },
    );
    const hitP1 = locator.datum(0, { markIndex: 0, facet: { id: 'f', column: 'P1' } });
    const hitP2 = locator.datum(0, { markIndex: 0, facet: { id: 'f', column: 'P2' } });
    expect(hitP1).not.toBeNull();
    expect(hitP2).not.toBeNull();
    expect(hitP1!.position).toEqual(coordAnchors[0].position);
    const anchorP2Pos = coordAnchors[1].position as [number, number];
    expect(hitP2!.position[0]).toBeCloseTo(anchorP2Pos[0] + p2OffsetX, 6);
    expect(hitP2!.position[1]).toBeCloseTo(anchorP2Pos[1], 6);

    // 2. 显式 anchorTarget 直接将 anchorId 与 datumProvenance 挂在主节点上
    const anchorTargetSpec = baseCartesianSpec([
      {
        id: 'pts',
        type: 'point',
        lower: 'anchor-target-badge',
        anchorId: { field: 'k' },
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        properties: { autoPadding: false },
      },
      {
        type: 'link',
        encodings: {
          from: { mark: 'pts', key: { field: 'k' } },
          to: { x: { value: 9 }, y: { value: 9 } },
        },
      },
    ]);
    const atRes = lowerOf(anchorTargetSpec, [{ k: 'p0', x: 3, y: 4 }], {
      datumProvenance: true,
      definitions: { markLowers: [anchorTargetPoint] },
    });
    const atNodes = collectNodes(atRes.child);
    expect(atNodes).toHaveLength(2);
    expect(atNodes[0].id).toBeUndefined();
    expect(atNodes[1].id).toBe('ml-plot.pts.p0');
    expect(atNodes[1].meta).toMatchObject({ transformedIndex: 0 });
    expect(collectPaths(atRes.child)).toHaveLength(1);
  });

  it('TC-13: replace 分组重排 1:1 匹配、跳过项下游 LinkMark 抛 Missing mark target key 与四类非法输出 LayoutInvalid 守卫', () => {
    // ① 分组重排：[0, 2] 组 + [1] 组
    const reorderedReplace = defineMarkLower({
      name: 'reordered-point',
      mode: 'replace',
      mark: 'point',
      lower: ctx => ({
        groups: [
          {
            defaults: { node: { style: { fill: '#ff0000' } } },
            entries: [0, 2].map(itemIndex => ({
              itemIndex,
              children: { type: 'node', position: ctx.compiled.items[itemIndex].position },
            })),
          },
          {
            defaults: { node: { style: { fill: '#0000ff' } } },
            entries: [
              {
                itemIndex: 1,
                children: { type: 'node', position: ctx.compiled.items[1].position },
              },
            ],
          },
        ],
      }),
    });
    const reorderRows = [
      { k: 'k0', x: 1, y: 1 },
      { k: 'k1', x: 5, y: 5 },
      { k: 'k2', x: 9, y: 9 },
    ];
    const reorderRes = lowerOf(
      baseCartesianSpec([
        {
          id: 'pts',
          type: 'point',
          lower: 'reordered-point',
          anchorId: { field: 'k' },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ]),
      reorderRows,
      { datumProvenance: true, definitions: { markLowers: [reorderedReplace] } },
    );
    const reorderedNodes = collectNodes(reorderRes.child);
    expect(reorderedNodes.map(n => ({ id: n.id, idx: n.meta?.transformedIndex }))).toEqual([
      { id: 'ml-plot.pts.k0', idx: 0 },
      { id: 'ml-plot.pts.k2', idx: 2 },
      { id: 'ml-plot.pts.k1', idx: 1 },
    ]);

    // ② 跳过项后，下游 LinkMark（endpoints 与 steps）引用该 key 均抛出 Missing mark target key
    const skipFirstPoint = defineMarkLower({
      name: 'skip-first-point',
      mode: 'replace',
      mark: 'point',
      lower: ctx =>
        ctx.compiled.items
          .map((item, itemIndex) => ({ item, itemIndex }))
          .filter(({ itemIndex }) => itemIndex > 0)
          .map(({ item, itemIndex }) => ({
            itemIndex,
            children: { type: 'node', position: item.position },
          })),
    });
    const skippedRows = [
      { k: 'skipped', x: 1, y: 1 },
      { k: 'kept', x: 8, y: 8 },
    ];
    const endpointsLinkSpec = baseCartesianSpec([
      {
        id: 'pts',
        type: 'point',
        lower: 'skip-first-point',
        anchorId: { field: 'k' },
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
      },
      {
        type: 'link',
        encodings: {
          from: { mark: 'pts', key: { value: 'skipped' } },
          to: { mark: 'pts', key: { value: 'kept' } },
        },
      },
    ]);
    const stepsLinkSpec = baseCartesianSpec([
      {
        id: 'pts',
        type: 'point',
        lower: 'skip-first-point',
        anchorId: { field: 'k' },
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
      },
      {
        type: 'link',
        encodings: {
          steps: [
            { kind: 'move', to: { mark: 'pts', key: { value: 'skipped' } } },
            { kind: 'line', to: { mark: 'pts', key: { value: 'kept' } } },
          ],
        },
      },
    ]);
    expect(() => lowerOf(endpointsLinkSpec, skippedRows, { definitions: { markLowers: [skipFirstPoint] } })).toThrow(
      /Missing mark target key/,
    );
    let stepsErr: unknown;
    try {
      lowerOf(stepsLinkSpec, skippedRows, { definitions: { markLowers: [skipFirstPoint] } });
    } catch (error) {
      stepsErr = error;
    }
    expect(stepsErr).toBeInstanceOf(Error);
    expect(((stepsErr as Error & { cause?: Error }).cause ?? (stepsErr as Error)).message).toMatch(
      /Missing mark target key/,
    );

    // ③ 四类非法输出守卫 -> LayoutInvalid
    const outOfRange = defineMarkLower({
      name: 'bad-range',
      mode: 'replace',
      mark: 'point',
      lower: () => [{ itemIndex: 99, children: { type: 'node' as const, position: [0, 0] as [number, number] } }],
    });
    const duplicateIndex = defineMarkLower({
      name: 'bad-dup',
      mode: 'replace',
      mark: 'point',
      lower: () => [
        { itemIndex: 0, children: { type: 'node' as const, position: [0, 0] as [number, number] } },
        { itemIndex: 0, children: { type: 'node' as const, position: [1, 1] as [number, number] } },
      ],
    });
    const emptyChildren = defineMarkLower({
      name: 'bad-empty',
      mode: 'replace',
      mark: 'point',
      lower: () => [{ itemIndex: 0, children: [] as unknown as readonly [IRChild] }],
    });
    const detachedAnchorTarget = defineMarkLower({
      name: 'bad-anchor',
      mode: 'replace',
      mark: 'point',
      lower: () => [
        {
          itemIndex: 0,
          anchorTarget: { type: 'node' as const, position: [9, 9] as [number, number] },
          children: { type: 'node' as const, position: [0, 0] as [number, number] },
        },
      ],
    });

    for (const badDef of [outOfRange, duplicateIndex, emptyChildren, detachedAnchorTarget]) {
      expect(() =>
        lowerOf(
          baseCartesianSpec([
            {
              type: 'point',
              lower: badDef.name,
              encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
            },
          ]),
          [{ x: 1, y: 1 }],
          { definitions: { markLowers: [badDef] } },
        ),
      ).toThrow(expect.objectContaining({ code: RetikzPlotErrorCode.LayoutInvalid }));
    }
  });

  it('TC-14: Interval / Path / Link 三类图元 replace 独立闭环、两级 defaults、Path 部分发射（含桥段共享端点与无端点 series 回退质心）与 Link 前置错误', () => {
    // ① Interval replace 复用 CellGeometry + 顶层 defaults + 显式 locatorPosition
    const intervalReplace = defineMarkLower({
      name: 'custom-interval',
      mode: 'replace',
      mark: 'interval',
      lower: ctx => ({
        defaults: { node: { style: { stroke: '#111111' } } },
        entries: ctx.compiled.items.map((item, itemIndex) => ({
          itemIndex,
          locatorPosition: [item.geometry.position[0], item.geometry.position[1] - 5],
          children: {
            type: 'node',
            position: item.geometry.position,
            shape: item.geometry.shape,
          },
        })),
      }),
    });
    const intervalSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'iv-rep',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'interval',
          lower: 'custom-interval',
          encodings: { position: { x: { field: 'c' }, y: { field: 'v' } } },
        },
      ],
    });
    const ivLowered = lowerOf(intervalSpec, [{ c: 'A', v: 5 }], { definitions: { markLowers: [intervalReplace] } });
    const ivScope = collectScopes(ivLowered.child).find(s => s.defaults?.node?.style?.stroke === '#111111');
    expect(ivScope).toBeDefined();
    const ivNode = collectNodes(ivLowered.child)[0];
    const ivLoc = createPlotLocator(
      intervalSpec,
      { d: [{ c: 'A', v: 5 }] },
      { layout: { width: 200, height: 100 }, definitions: { markLowers: [intervalReplace] }, environment: {} },
    );
    expect(ivLoc.datum(0)?.position).toEqual([
      (ivNode.position as [number, number])[0],
      (ivNode.position as [number, number])[1] - 5,
    ]);

    // ②A Path replace 全量发射保持既有 color-only 单点可定位等价
    const fullPathReplace = defineMarkLower({
      name: 'full-path-replace',
      mode: 'replace',
      mark: 'path',
      lower: ctx => ({
        defaults: { path: { style: { strokeWidth: 3 } } },
        entries: ctx.compiled.segments.map((seg, itemIndex) => ({
          itemIndex,
          children: { type: 'path', children: [...seg.steps] },
        })),
      }),
    });
    const colorSingletonSpec = baseCartesianSpec([
      {
        type: 'path',
        lower: 'full-path-replace',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, color: 'grp' },
      },
    ]);
    const colorSingletonLoc = createPlotLocator(
      colorSingletonSpec,
      {
        d: [
          { x: 1, y: 2, grp: 'valid' },
          { x: 5, y: 8, grp: 'valid' },
          { x: 8, y: 4, grp: 'singleton' },
        ],
      },
      { layout: { width: 200, height: 100 }, definitions: { markLowers: [fullPathReplace] }, environment: {} },
    );
    expect(colorSingletonLoc.datum(2)).not.toBeNull();

    // ②B Path replace 跳过部分分段（含 connectNulls 桥段共享端点与重复行对象）：共享端点随已发射段保留，独属跳过段行排除
    const skipSecondRunReplace = defineMarkLower({
      name: 'skip-second-run',
      mode: 'replace',
      mark: 'path',
      lower: ctx => {
        // segments: [0: run1 (rows 0,1), 1: bridge (rows 1,3), 2: run2 (rows 3,4)] -> 仅发射 run1 与 bridge（跳过 run2，保留共享端点 row 3，排除独属 run2 的 row 4）
        const kept = ctx.compiled.segments
          .map((seg, itemIndex) => ({ seg, itemIndex }))
          .filter(({ itemIndex }) => itemIndex < 2);
        return {
          defaults: { path: { style: { strokeWidth: 3 } } },
          groups: [
            {
              series: 'S1',
              defaults: { path: { style: { stroke: '#223344' } } },
              entries: kept.map(({ seg, itemIndex }) => ({
                itemIndex,
                series: seg.series,
                children: { type: 'path', children: [...seg.steps] },
              })),
            },
          ],
        };
      },
    });
    const sharedBridgeRow: DataRecord = { id: 'r3', x: 6, y: 6, s: 'S1' };
    // 同一 DataRecord 对象同时出现在已保留首段（索引 1）与被跳过尾段（索引 4），验证按面板局部 rowIndex 精确过滤不误杀
    const repeatedRow: DataRecord = { id: 'r1', x: 2, y: 2, s: 'S1' };
    const partialPathRows: Array<DataRecord> = [
      { id: 'r0', x: 0, y: 0, s: 'S1' },
      repeatedRow,
      { id: 'r2', x: 4, y: null, s: 'S1' },
      sharedBridgeRow,
      repeatedRow,
    ];
    const partialPathSpec = baseCartesianSpec([
      {
        id: 'p',
        type: 'path',
        lower: 'skip-second-run',
        anchorId: { field: 'id' },
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, series: 's' },
        properties: { connectNulls: true },
      },
    ]);
    const partialLowered = lowerOf(partialPathSpec, partialPathRows, {
      definitions: { markLowers: [skipSecondRunReplace] },
    });
    // 两级 defaults 保留（外层 strokeWidth: 3 + 内层系列 Scope stroke: #223344）
    const outerPathScope = collectScopes(partialLowered.child).find(s => s.defaults?.path?.style?.strokeWidth === 3);
    const innerSeriesScope = collectScopes(partialLowered.child).find(
      s => s.defaults?.path?.style?.stroke === '#223344',
    );
    expect(outerPathScope).toBeDefined();
    expect(innerSeriesScope).toBeDefined();
    // anchorPoints 仅注册已发射行 {0, 1, 3}（保留桥段共享端点 r3 与重复对象已发射索引 1，排除被跳过索引 4）
    expect(collectCoordinates(partialLowered.child).map(c => c.id)).toEqual([
      'ml-plot.p.r0',
      'ml-plot.p.r1',
      'ml-plot.p.r3',
    ]);
    const partialLoc = createPlotLocator(
      partialPathSpec,
      { d: partialPathRows },
      { layout: { width: 200, height: 100 }, definitions: { markLowers: [skipSecondRunReplace] }, environment: {} },
    );
    expect(partialLoc.datum(0)).not.toBeNull();
    expect(partialLoc.datum(1)).not.toBeNull();
    expect(partialLoc.datum(3)).not.toBeNull();
    expect(partialLoc.datum(4)).toBeNull();

    // ②C 已发射系列无数值端点事实 -> 强制进入 locator.series 结构回退质心分支，且回退质心仅包含 emittedRowIndices
    const noEndpointsPathReplace = defineMarkLower({
      name: 'no-endpoints-path',
      mode: 'replace',
      mark: 'path',
      lower: () => ({
        groups: [
          {
            series: 'S1',
            entries: [
              {
                // 仅发射第 0 段（rows 0, 1），跳过第 1 段（rows 3, 4），且发射非路径节点从而零 pathSeriesFacts
                itemIndex: 0,
                series: 'S1',
                children: { type: 'node' as const, position: [0, 0] as [number, number] },
              },
            ],
          },
        ],
      }),
    });
    const fallbackSeriesSpec = baseCartesianSpec([
      {
        type: 'path',
        lower: 'no-endpoints-path',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, series: 's' },
      },
    ]);
    const fallbackRows: Array<DataRecord> = [
      { x: 0, y: 0, s: 'S1' },
      { x: 2, y: 2, s: 'S1' },
      { x: 4, y: null, s: 'S1' },
      { x: 8, y: 8, s: 'S1' },
      { x: 10, y: 10, s: 'S1' },
    ];
    const fallbackLoc = createPlotLocator(
      fallbackSeriesSpec,
      { d: fallbackRows },
      { layout: { width: 200, height: 100 }, definitions: { markLowers: [noEndpointsPathReplace] }, environment: {} },
    );
    const d0 = fallbackLoc.datum(0)!;
    const d1 = fallbackLoc.datum(1)!;
    expect(fallbackLoc.datum(3)).toBeNull();
    expect(fallbackLoc.datum(4)).toBeNull();
    const seriesCentroid = fallbackLoc.series('S1')!;
    expect(seriesCentroid.position[0]).toBeCloseTo((d0.position[0] + d1.position[0]) / 2, 6);
    expect(seriesCentroid.position[1]).toBeCloseTo((d0.position[1] + d1.position[1]) / 2, 6);

    // ③ Link replace 接收已解析符号目标与坐标的 IRStep[]（未知目标前置报错，缺测坐标前置跳过）
    const linkReplaceSpy = vi.fn();
    const linkReplace = defineMarkLower({
      name: 'custom-link-replace',
      mode: 'replace',
      mark: 'link',
      lower: ctx => {
        linkReplaceSpy(ctx.compiled.items.map(i => i.steps));
        return ctx.compiled.items.map((item, itemIndex) => ({
          itemIndex,
          children: { type: 'path', style: { stroke: '#9933cc' }, children: [...item.steps] },
        }));
      },
    });
    const linkWithMissingRes = lowerOf(
      baseCartesianSpec([
        {
          type: 'link',
          lower: 'custom-link-replace',
          encodings: {
            from: { x: { field: 'x1' }, y: { field: 'y1' } },
            to: { x: { field: 'x2' }, y: { field: 'y2' } },
          },
        },
      ]),
      [
        { x1: 1, y1: 1, x2: 8, y2: 8 },
        { x1: null, y1: 1, x2: 8, y2: 8 },
      ],
      { definitions: { markLowers: [linkReplace] } },
    );
    expect(linkReplaceSpy).toHaveBeenCalledTimes(1);
    expect(linkReplaceSpy.mock.calls[0][0]).toHaveLength(1);
    expect(collectPaths(linkWithMissingRes.child)).toHaveLength(1);
    expect(collectPaths(linkWithMissingRes.child)[0].style?.stroke).toBe('#9933cc');

    // 符号目标成功解析：Link replace 直接收到已解析锚点 ID 的 IRStep[]
    linkReplaceSpy.mockClear();
    lowerOf(
      baseCartesianSpec([
        {
          id: 'pts',
          type: 'point',
          anchorId: { field: 'k' },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
        {
          type: 'link',
          lower: 'custom-link-replace',
          encodings: {
            from: { mark: 'pts', key: { value: 'k1' } },
            to: { x: { value: 5 }, y: { value: 5 } },
          },
        },
      ]),
      [{ k: 'k1', x: 2, y: 2 }],
      { definitions: { markLowers: [linkReplace] } },
    );
    expect(linkReplaceSpy).toHaveBeenCalledWith([
      [
        { type: 'step', kind: 'move', to: { id: 'ml-plot.pts.k1' } },
        { type: 'step', kind: 'line', to: [100, 50] },
      ],
    ]);

    // 未知目标由框架前置抛错，不进入 linkReplace
    linkReplaceSpy.mockClear();
    expect(() =>
      lowerOf(
        baseCartesianSpec([
          {
            id: 'pts',
            type: 'point',
            anchorId: { field: 'k' },
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          },
          {
            type: 'link',
            lower: 'custom-link-replace',
            encodings: {
              from: { mark: 'pts', key: { value: 'does-not-exist' } },
              to: { x: { value: 5 }, y: { value: 5 } },
            },
          },
        ]),
        [{ k: 'real', x: 2, y: 2 }],
        { definitions: { markLowers: [linkReplace] } },
      ),
    ).toThrow(/Missing mark target key/);
    expect(linkReplaceSpy).not.toHaveBeenCalled();
  });

  it('CR-03: 0 面板分面且无图例时仍对声明级通道准入（如 label.channels["polar.pull"]）执行 ChannelInvalid 校验', () => {
    const zeroPanelFacetSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10] },
        { type: 'linear', name: 'y', domain: [0, 10] },
      ],
      view: {
        defaultView: 'root',
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            view: 'root',
            coordinate: { type: 'polar2D', x: 'x', y: 'y' },
            column: { field: 'panel' },
          },
        ],
      },
      marks: [
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            label: { channels: { 'polar.pull': 'p' } },
          },
          properties: { label: { text: 'L' } },
        },
      ],
    });
    expect(() => lowerOf(zeroPanelFacetSpec, [])).toThrow(
      expect.objectContaining({ code: RetikzPlotErrorCode.ChannelInvalid }),
    );
  });

  it('R2-03: replace 单节点省略 position 时仍保留显式 locatorPosition 的正向定位事实', () => {
    const explicitLocatorReplace = defineMarkLower({
      name: 'explicit-locator-node',
      mode: 'replace',
      mark: 'point',
      lower: ctx =>
        ctx.compiled.items.map((_, itemIndex) => ({
          itemIndex,
          children: { type: 'node' as const },
          locatorPosition: [10 + itemIndex * 5, 20 + itemIndex * 5] as [number, number],
        })),
    });
    const spec = baseCartesianSpec([
      {
        type: 'point',
        lower: 'explicit-locator-node',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
      },
    ]);
    const loc = createPlotLocator(
      spec,
      {
        d: [
          { x: 1, y: 1 },
          { x: 5, y: 5 },
        ],
      },
      { layout: { width: 200, height: 100 }, definitions: { markLowers: [explicitLocatorReplace] }, environment: {} },
    );
    expect(loc.datum(0)?.position).toEqual([10, 20]);
    expect(loc.datum(1)?.position).toEqual([15, 25]);
  });
});
