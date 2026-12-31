import type { IRPath, IRScope } from '@retikz/core';
import {
  DEFAULT_CANONICAL_THEME,
  defineComposite,
  LayoutAxisProposalKind,
  LayoutChildProbeKind,
  naturalLayoutProposal,
} from '@retikz/core';
import { describe, expect, it, vi } from 'vitest';
import { literal, strictObject } from 'zod';

import {
  createCoordinateFrame,
  defineAdjustment,
  defineChannel,
  defineCoordinate,
  PlotWarningCode,
} from '../../src/contract';
import { createPlotCompositeDefinitions, createPlotLocator } from '../../src/pipeline';
import { compilePlotCandidate } from '../../src/pipeline/compile';
import { createPlotWarningCollector } from '../../src/pipeline/diagnostics';
import { defineMarkLower, lowerPlotCandidate, lowerPlotToCore } from '../../src/pipeline/lower';
import { PlotSchema } from '../../src/schemas';
import { compileTestResult } from '../helpers/compilation';
import { measureLabel } from '../helpers/text-measurement';

const collectPaths = (root: IRScope): Array<IRPath> => {
  const out: Array<IRPath> = [];
  const walk = (children: ReadonlyArray<unknown>): void => {
    for (const child of children) {
      const candidate = child as { type?: string; children?: ReadonlyArray<unknown> };
      if (candidate.type === 'path') out.push(child as IRPath);
      else if (candidate.type === 'scope' && candidate.children) walk(candidate.children);
    }
  };
  walk(root.children);
  return out;
};

describe('Plot compile / lower 分离边界与正向定位契约', () => {
  it('C00: 仅调用 compilePlotCandidate 时零 Core 场景树构造且未消费的视觉 writer 零调用', () => {
    const customWriter = vi.fn();
    const customCoord = defineCoordinate({
      type: 'compile-only-plane',
      schema: strictObject({ type: literal('compile-only-plane') }),
      roles: ['x', 'y'],
      layout: (_op, ctx) => ({
        plotArea: { x: 20, y: 10, width: ctx.size.width - 40, height: ctx.size.height - 20 },
        ranges: {
          x: [20, ctx.size.width - 20] as [number, number],
          y: [ctx.size.height - 10, 10] as [number, number],
        },
      }),
      createFrame: (_op, _layout, ctx) =>
        createCoordinateFrame(
          'compile-only-plane',
          { x: { scale: ctx.scales.x }, y: { scale: ctx.scales.y } },
          {
            mapRoles: ([x, y]) => [Number(x), Number(y)],
            projectPoint: ([px, py]) => [px, py],
          },
        ),
    });

    const customChannel = defineChannel<number>({
      channel: 'customBadge',
      bind: ctx => ({
        evaluate: row => {
          const value = ctx.read(row);
          return typeof value === 'number' ? value : undefined;
        },
      }),
    });
    const customPatch = defineMarkLower({
      name: 'custom-badge-patch',
      mode: 'patch',
      marks: ['point'],
      patch: {
        node: (node, ctx) => {
          const value = ctx.channel('customBadge');
          if (typeof value === 'number') {
            customWriter(node, value);
            node.shape = { type: 'rectangle', params: { cornerRadius: value } };
          }
        },
      },
    });

    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'c00',
      data: { reference: 'd' },
      coordinate: { type: 'compile-only-plane' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        { type: 'ordinal', name: 'c', domain: ['A', 'B'], range: ['#111111', '#222222'] },
      ],
      marks: [
        {
          type: 'point',
          lower: 'custom-badge-patch',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            color: { field: 'g', scale: 'c' },
            channels: { customBadge: 'badge' },
          },
          properties: { autoPadding: false },
        },
      ],
      guides: [{ type: 'legend', channel: 'color' }],
    });

    const plan = compilePlotCandidate(
      spec,
      {
        d: [
          { x: 0, y: 0, g: 'A', badge: 4 },
          { x: 10, y: 10, g: 'B', badge: 8 },
        ],
      },
      {
        layout: { width: 300, height: 200 },
        definitions: { coordinates: [customCoord], channels: [customChannel] },
        textMeasurer: measureLabel,
      },
      DEFAULT_CANONICAL_THEME,
    );

    expect(customWriter).not.toHaveBeenCalled();
    expect('markLowers' in (plan.options.definitions ?? {})).toBe(false);
    expect(plan.mode.kind).toBe('root');
    if (plan.mode.kind === 'root') {
      expect(plan.mode.root.marks).toHaveLength(1);
      expect(plan.mode.root.marks[0].compiledMark.kind).toBe('point');
      expect(plan.mode.root.scopedFrames).toHaveLength(1);
      expect(plan.mode.root.plotArea.width).toBeGreaterThan(0);
    }
    expect(plan.legends).toHaveLength(1);
    expect(plan.legends[0].content.kind).toBe('items');

    // 下沉阶段显式传入 markLowers 才调用 patch
    const lowered = lowerPlotToCore(plan, { markLowers: [customPatch] });
    expect(customWriter).toHaveBeenCalledTimes(2);
    expect(lowered.child.type).toBe('scope');

    // TC-05: lowerPlotCandidate 传入 definitions.markLowers 时，写入 plan.options.definitions 前运行时已剥离 markLowers
    const candidate = lowerPlotCandidate(
      spec,
      {
        d: [
          { x: 0, y: 0, g: 'A', badge: 4 },
          { x: 10, y: 10, g: 'B', badge: 8 },
        ],
      },
      {
        layout: { width: 300, height: 200 },
        definitions: { coordinates: [customCoord], channels: [customChannel], markLowers: [customPatch] },
        textMeasurer: measureLabel,
      },
      DEFAULT_CANONICAL_THEME,
    );
    expect('markLowers' in (candidate.plan.options.definitions ?? {})).toBe(false);
  });

  it('T01: catmullRom 开放、闭合与基线闭合路径保留原生 smooth 步骤且 locator.series 均值一致', () => {
    const rows = [
      { x: 0, y: 2, s: 'S1' },
      { x: 5, y: 8, s: 'S1' },
      { x: 10, y: 4, s: 'S1' },
    ];
    const buildSpec = (properties: Record<string, unknown>) =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        id: 'catmull',
        data: { reference: 'd' },
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        ],
        marks: [
          {
            type: 'path',
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, series: 's' },
            properties: { curve: 'catmullRom', ...properties },
          },
        ],
      });

    // 开放 catmullRom
    const openSpec = buildSpec({});
    const openLowered = lowerPlotCandidate(
      openSpec,
      { d: rows },
      { layout: { width: 200, height: 100 }, textMeasurer: measureLabel },
    );
    const openPath = collectPaths(openLowered.child as IRScope)[0];
    expect(openPath.children.map(step => step.kind)).toEqual(['move', 'smooth']);
    const moveTo = (openPath.children[0] as { to: [number, number] }).to;
    const openLocator = createPlotLocator(
      openSpec,
      { d: rows },
      { layout: { width: 200, height: 100 }, environment: {} },
    );
    expect(openLocator.series('S1')?.position).toEqual(moveTo);

    // 轮廓闭合 catmullRom
    const closedLowered = lowerPlotCandidate(
      buildSpec({ closed: true }),
      { d: rows },
      { layout: { width: 200, height: 100 }, textMeasurer: measureLabel },
    );
    expect(collectPaths(closedLowered.child as IRScope)[0].children.map(step => step.kind)).toEqual([
      'move',
      'smooth',
      'cycle',
    ]);

    // 基线闭合面积 catmullRom（top smooth + line + bottom smooth + cycle）
    const areaSpec = buildSpec({ fill: '#336699' });
    const areaPathMark = areaSpec.marks[0];
    if (areaPathMark.type === 'path') {
      areaPathMark.encodings.baseline = { y: { value: 0 } };
    }
    const areaLowered = lowerPlotCandidate(
      areaSpec,
      { d: rows },
      { layout: { width: 200, height: 100 }, textMeasurer: measureLabel },
    );
    expect(collectPaths(areaLowered.child as IRScope)[0].children.map(step => step.kind)).toEqual([
      'move',
      'smooth',
      'line',
      'smooth',
      'cycle',
    ]);
  });

  it('T02: 动态 fill 开放路径静音探测不污染正式告警，且正式消费按各分段代表行精准报告', () => {
    const buildSpec = (connectNulls: boolean) =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
          { type: 'ordinal', name: 'f', domain: ['ok'], range: ['#112233'] },
        ],
        marks: [
          {
            type: 'path',
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              fill: { field: 'fv', scale: 'f' },
            },
            properties: { connectNulls },
          },
        ],
      });
    const rows = [
      { x: 0, y: null, fv: 'bad-skipped' }, // 首行不可投影 -> 静音探测与正式消费均不应触发 fill 告警
      { x: 1, y: 2, fv: 'ok' }, // 段 1 代表行合法 -> 动态探测判定为已填充
      { x: 2, y: 4, fv: null }, // 段 1 非代表行 -> 不应告警
      { x: 3, y: null, fv: null }, // 缺值断开
      { x: 4, y: 5, fv: null }, // 段 2 代表行缺失 -> 仅在断开分段下告警这一次（索引 4）
      { x: 5, y: 6, fv: 'ok' },
    ];

    // connectNulls: true 时动态 fill 探测判定已填充，合并为 1 条非桥接连续路径，且零告警污染
    const connected = lowerPlotCandidate(
      buildSpec(true),
      { d: rows },
      { layout: { width: 200, height: 100 }, textMeasurer: measureLabel },
    );
    expect(collectPaths(connected.child as IRScope)).toHaveLength(1);
    expect(connected.warnings).toEqual([]);

    // connectNulls: false 时拆为 2 段，仅段 2 代表行（索引 4）上报 1 次缺失告警
    const segmented = lowerPlotCandidate(
      buildSpec(false),
      { d: rows },
      { layout: { width: 200, height: 100 }, textMeasurer: measureLabel },
    );
    expect(collectPaths(segmented.child as IRScope)).toHaveLength(2);
    expect(segmented.warnings).toEqual([
      expect.objectContaining({
        code: PlotWarningCode.MissingChannelValue,
        channel: 'fill',
        count: 1,
        sampleRowIndices: [4],
      }),
    ]);
  });

  it('T18: Composite A -> B -> A 探测复用同尺寸缓存（2 次求值、1 次告警发布）、contribution 零编译且封存告警不可变', () => {
    let channelEvalCount = 0;
    const probeChannel = defineChannel<number>({
      channel: 'probeWidth',
      bind: ctx => ({
        evaluate: row => {
          channelEvalCount += 1;
          const v = ctx.read(row);
          return typeof v === 'number' && v > 0 ? v : undefined;
        },
      }),
    });
    const probePatch = defineMarkLower({
      name: 'probe-width-patch',
      mode: 'patch',
      marks: ['point'],
      patch: {
        node: (node, ctx) => {
          const value = ctx.channel('probeWidth');
          if (typeof value === 'number') {
            node.shape = { type: 'rectangle', params: { cornerRadius: value } };
          }
        },
      },
    });
    const unconsumedChannel = defineChannel<string>({
      channel: 'unconsumedHint',
      bind: () => ({ evaluate: () => 'unused' }),
    });

    const plotSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'point',
          lower: 'probe-width-patch',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            channels: { probeWidth: 'w' },
          },
          properties: { autoPadding: false, shape: { type: 'rectangle', params: { cornerRadius: 2 } } },
        },
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            channels: { unconsumedHint: 'w' },
          },
          properties: { autoPadding: false },
        },
      ],
    });

    // 自定义父级容器：先 contribution 探测，再按 A(240x160) -> B(320x160) -> A(240x160) 测量并选中 A
    const ProbeParentSchema = strictObject({
      namespace: literal('test'),
      type: literal('probeParent'),
      plot: PlotSchema,
    });
    let contributionChecked = false;
    const probeParentDef = defineComposite({
      namespace: 'test',
      type: 'probeParent',
      schema: ProbeParentSchema,
      prepare: node => node,
      layout: (node, _request, context) => {
        const child = context.getOrCreateChild('inner-plot', () => node.plot);
        const contrib = context.tryMeasureChild(child, naturalLayoutProposal, 'x');
        expect(contrib.kind).toBe(LayoutChildProbeKind.Resolved);
        expect(channelEvalCount).toBe(0);
        contributionChecked = true;

        const probeA1 = context.tryLayoutChild(child, {
          x: { kind: LayoutAxisProposalKind.Exact, value: 240 },
          y: { kind: LayoutAxisProposalKind.Exact, value: 160 },
        });
        const probeB = context.tryLayoutChild(child, {
          x: { kind: LayoutAxisProposalKind.Exact, value: 320 },
          y: { kind: LayoutAxisProposalKind.Exact, value: 160 },
        });
        // 再次以不同 proposal（Range 包含 240）命中 A(240x160) 缓存
        const probeA2 = context.tryLayoutChild(child, {
          x: { kind: LayoutAxisProposalKind.Range, min: 200, max: 240 },
          y: { kind: LayoutAxisProposalKind.Exact, value: 160 },
        });
        if (
          probeA1.kind !== LayoutChildProbeKind.Resolved ||
          probeB.kind !== LayoutChildProbeKind.Resolved ||
          probeA2.kind !== LayoutChildProbeKind.Resolved
        ) {
          throw new Error('Unexpected layout failure in probeParent');
        }
        return {
          kind: 'layout',
          layout: {
            allocationBounds: { x: 0, y: 0, width: 240, height: 160 },
            placements: [{ layout: probeA2.result }],
            outputInput: probeA2.result,
          },
        };
      },
      compose: (_node, { outputInput }, ctx) => ({ children: [ctx.placeChild(outputInput)] }),
    });

    const publishedWarnings: Array<{ code: string; channel: string }> = [];
    const publishedCoreWarnings: Array<{ code: string }> = [];
    compileTestResult(
      {
        version: 1,
        type: 'scene',
        children: [{ namespace: 'test', type: 'probeParent', plot: plotSpec }],
      },
      {
        composites: [
          probeParentDef,
          ...createPlotCompositeDefinitions(
            { d: [{ x: 5, y: 5, w: -1 }] },
            {
              layout: { width: 240, height: 160 },
              definitions: { channels: [probeChannel, unconsumedChannel], markLowers: [probePatch] },
              onWarning: warning => publishedWarnings.push({ code: warning.code, channel: warning.channel }),
            },
          ),
        ],
        onWarn: warning => publishedCoreWarnings.push({ code: warning.code }),
      },
    );

    expect(contributionChecked).toBe(true);
    // A 物化 1 次 + B 物化 1 次，A 命中缓存 0 额外求值 -> 总计 2 次
    expect(channelEvalCount).toBe(2);
    // 仅最终选中的候选 A 发布各 1 次告警（按 markIndex 排序：mark 0 InvalidChannelValue + mark 1 UnconsumedChannel），Core onWarn 与 onWarning 一致（TC-15）
    expect(publishedWarnings).toEqual([
      { code: PlotWarningCode.InvalidChannelValue, channel: 'probeWidth' },
      { code: PlotWarningCode.UnconsumedChannel, channel: 'unconsumedHint' },
    ]);
    expect(publishedCoreWarnings.map(w => w.code)).toEqual([
      PlotWarningCode.InvalidChannelValue,
      PlotWarningCode.UnconsumedChannel,
    ]);

    // 校验 PlotWarningCollector.seal() 与 flush() 不可变封存
    const collector = createPlotWarningCollector([PlotWarningCode.InvalidChannelValue]);
    const reporter = collector.forMark(0, { type: 'point' }, [{ a: 1 }, { a: 2 }])!;
    reporter.report({
      code: PlotWarningCode.InvalidChannelValue,
      channel: 'size',
      rowIndex: 0,
      message: 'bad size',
    });
    const beforeSeal = collector.flush();
    collector.seal();
    reporter.report({
      code: PlotWarningCode.InvalidChannelValue,
      channel: 'size',
      rowIndex: 1,
      message: 'late write after seal',
    });
    const afterSeal = collector.flush();
    expect(Object.isFrozen(beforeSeal)).toBe(true);
    expect(Object.isFrozen(beforeSeal[0].sampleRowIndices)).toBe(true);
    expect(afterSeal).toEqual(beforeSeal);
    expect(afterSeal[0].count).toBe(1);
    expect(afterSeal[0].sampleRowIndices).toEqual([0]);
  });

  it('C05: 同一 CompiledPlotPlan 反复执行 lowerPlotToCore（含不同 markLowers 与异常重试）互不串扰告警快照', () => {
    const customHint = defineChannel({
      channel: 'customHint',
      bind: ctx => ({
        evaluate: row => {
          const v = ctx.read(row);
          return typeof v === 'number' && v > 0 ? v : undefined;
        },
      }),
    });

    const consumerPatch = defineMarkLower({
      name: 'consumeHint',
      mode: 'patch',
      marks: ['point'],
      patch: {
        node: (_node, ctx) => {
          ctx.channel('customHint');
        },
      },
    });

    const labelOnlyPatch = defineMarkLower({
      name: 'consumeHint',
      mode: 'patch',
      marks: ['point'],
      patch: {
        nodeLabel: () => {},
      },
    });

    const failingPatch = defineMarkLower({
      name: 'consumeHint',
      mode: 'patch',
      marks: ['point'],
      patch: {
        node: (_node, ctx) => {
          ctx.channel('customHint');
          throw new Error('simulated lower failure');
        },
      },
    });

    const plot = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { name: 'sx', type: 'linear', domain: [0, 10] },
        { name: 'sy', type: 'linear', domain: [0, 10] },
      ],
      coordinate: { type: 'cartesian2D', x: 'sx', y: 'sy' },
      marks: [
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            size: 'sz',
            channels: { customHint: 'h' },
          },
          lower: 'consumeHint',
        },
      ],
    });

    const plan = compilePlotCandidate(
      plot,
      {
        d: [
          { x: 1, y: 2, sz: -5, h: -1 },
          { x: 3, y: 4, sz: 6, h: 2 },
          { x: null, y: 5, sz: 4, h: 3 },
        ],
      },
      {
        layout: { width: 240, height: 160 },
        textMeasurer: measureLabel,
        definitions: { channels: [customHint] },
        warnings: [
          PlotWarningCode.SkippedPositionDatum,
          PlotWarningCode.InvalidChannelValue,
          PlotWarningCode.UnconsumedChannel,
        ],
      },
      DEFAULT_CANONICAL_THEME,
    );

    // 1. 首次使用消费自定义通道的 patch 下沉：保留编译期 SkippedPositionDatum + 本次 InvalidChannelValue（size & customHint）
    const first = lowerPlotToCore(plan, { markLowers: [consumerPatch] });
    expect(first.warnings.map(w => `${w.code}:${w.channel}:${w.count}`)).toEqual([
      `${PlotWarningCode.SkippedPositionDatum}:position:1`,
      `${PlotWarningCode.InvalidChannelValue}:size:1`,
      `${PlotWarningCode.InvalidChannelValue}:customHint:1`,
    ]);

    // 2. 切换为仅 patch label 的下沉器：上报 UnconsumedChannel 且不保留上次 customHint 行级告警
    const unconsumed = lowerPlotToCore(plan, { markLowers: [labelOnlyPatch] });
    expect(unconsumed.warnings.map(w => `${w.code}:${w.channel}:${w.count}`)).toEqual([
      `${PlotWarningCode.SkippedPositionDatum}:position:1`,
      `${PlotWarningCode.UnconsumedChannel}:customHint:1`,
      `${PlotWarningCode.InvalidChannelValue}:size:1`,
    ]);

    // 3. 失败下沉中断：不应污染后续同一 plan 的再次下沉
    expect(() => lowerPlotToCore(plan, { markLowers: [failingPatch] })).toThrow('node patch failed');

    // 4. 切回正常 patch 下沉：告警与首次完全一致，不丢不重且不残留 UnconsumedChannel
    const second = lowerPlotToCore(plan, { markLowers: [consumerPatch] });
    expect(second.warnings).toEqual(first.warnings);
  });

  it('C06: 方法式自定义通道保留 this 绑定，且屏幕空间位置调整正式消费非法通道值时按分面行号上报诊断', () => {
    const methodChannel = defineChannel<number>({
      channel: 'methodHint',
      bind: ctx => {
        const bound = {
          ctx,
          evaluate(row: Record<string, unknown>) {
            const value = this.ctx.read(row);
            return typeof value === 'number' && value > 0 ? value : undefined;
          },
        };
        return bound;
      },
    });

    const screenNudge = defineAdjustment({
      kind: 'screen-hint-nudge',
      space: 'screen',
      schema: strictObject({ kind: literal('screen-hint-nudge') }),
      adjust: (_operation, { targets, channels }) =>
        targets.map(target => {
          if (target.position === null) return null;
          const row = target.instance.kind === 'row' ? target.instance.row : undefined;
          const delta = row === undefined ? undefined : channels.values?.methodHint?.(row);
          return typeof delta === 'number' ? [target.position[0] + delta, target.position[1]] : target.position;
        }),
    });

    const plot = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { name: 'sx', type: 'linear', domain: [0, 10] },
        { name: 'sy', type: 'linear', domain: [0, 10] },
      ],
      view: {
        defaultView: 'root',
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            view: 'root',
            column: { field: 'g' },
            coordinate: { type: 'cartesian2D', x: 'sx', y: 'sy' },
          },
        ],
      },
      marks: [
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            channels: { methodHint: 'h' },
          },
          properties: {
            placement: { adjustments: [{ kind: 'screen-hint-nudge' }] },
          },
        },
      ],
    });

    const lowered = lowerPlotCandidate(
      plot,
      {
        d: [
          { g: 'A', x: 2, y: 3, h: 4 },
          { g: 'B', x: 5, y: 6, h: -2 },
        ],
      },
      {
        layout: { width: 320, height: 180 },
        textMeasurer: measureLabel,
        definitions: {
          channels: [methodChannel],
          adjustments: [screenNudge],
        },
        warnings: [PlotWarningCode.InvalidChannelValue],
      },
      DEFAULT_CANONICAL_THEME,
    );

    expect(lowered.warnings).toHaveLength(1);
    expect(lowered.warnings[0]).toMatchObject({
      code: PlotWarningCode.InvalidChannelValue,
      channel: 'methodHint',
      count: 1,
      sampleRowIndices: [1],
    });
  });
});
