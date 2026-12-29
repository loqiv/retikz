import type { CompileWarning, IRChild, IRNode, IRPath, IRScope } from '@retikz/core';
import { defineComposite, LayoutChildProbeKind } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { createDataTransformExecutor, FieldMeasurementType } from '@retikz/data';
import { describe, expect, it, vi } from 'vitest';
import { literal, strictObject } from 'zod';

import type { IRPlot, PlotsLoweringOptions, PlotWarning } from '../../src';
import {
  createPlotCompositeDefinitions,
  createPlotLocator,
  DEFAULT_PLOT_WARNINGS,
  defineChannel,
  defineMarkLower,
  PlotSchema,
  PlotWarningCode,
  preparePlotData,
} from '../../src';
import { buildPlotWarningSubPath } from '../../src/pipeline/diagnostics';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import { compileTestResult } from '../helpers/compilation';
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

const makeSpec = (marks: Array<unknown>, extra: Record<string, unknown> = {}): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    id: 'diag-plot',
    data: { reference: 'd' },
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    scales: [
      { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
      { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
    ],
    marks,
    ...extra,
  });

const lowerOf = (spec: IRPlot, rows: Array<DataRecord>, options: PlotsLoweringOptions = {}) =>
  lowerPlotCandidate(spec, { d: rows }, { ...options, textMeasurer: measureLabel });

describe('ADR-033 通道数据异常诊断与回退契约', () => {
  describe('静态声明与配置错误仍必须 fail-fast（TC-02 ~ TC-04）', () => {
    it('TC-02: 未注册通道、未知 scale 与非法显式 scale range 均抛错且不触发 onWarning', () => {
      const onWarning = vi.fn();

      expect(() =>
        lowerOf(
          makeSpec([
            {
              type: 'point',
              encodings: {
                position: { x: { field: 'x' }, y: { field: 'y' } },
                label: { channels: { unknownTarget: 'x' } },
              },
              properties: { label: 'fixed' },
            },
          ]),
          [{ x: 1, y: 2 }],
          { warnings: [], onWarning },
        ),
      ).toThrow(/unknownTarget/);

      expect(() =>
        lowerOf(
          makeSpec(
            [
              {
                type: 'point',
                encodings: {
                  position: { x: { field: 'x' }, y: { field: 'y' } },
                  opacity: { overall: { field: 'a', scale: 'badOpacity' } },
                },
              },
            ],
            {
              scales: [
                { type: 'linear', name: 'x', domain: [0, 10] },
                { type: 'linear', name: 'y', domain: [0, 10] },
                { type: 'linear', name: 'badOpacity', domain: [0, 1], range: [0, 2] },
              ],
            },
          ),
          [{ x: 1, y: 2, a: 0.5 }],
          { warnings: [], onWarning },
        ),
      ).toThrow(/out-of-range|opacity/i);

      expect(onWarning).not.toHaveBeenCalled();
    });

    it('TC-03: 非空数据集下同步、异步与 preparedData 路径中不存在的编码字段均报 Error', async () => {
      const onWarning = vi.fn();
      const spec = makeSpec([
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            label: { font: { size: 'typoSize' } },
          },
          properties: { label: 'T' },
        },
      ]);

      expect(() => lowerOf(spec, [{ x: 1, y: 2 }], { warnings: [], onWarning })).toThrow(/typoSize/);
      expect(onWarning).not.toHaveBeenCalled();

      // async rows binding
      const executor = createDataTransformExecutor();
      await expect(
        preparePlotData(
          spec,
          {
            dataBindings: { d: { kind: 'rows', rows: [{ x: 1, y: 2 }] } },
            dataTransformExecutor: executor,
          },
          { warnings: [] },
        ),
      ).rejects.toThrow(/typoSize/);

      // async canonical result binding
      await expect(
        preparePlotData(
          spec,
          {
            dataBindings: {
              d: {
                kind: 'result',
                result: {
                  rows: [{ x: 1, y: 2 }],
                  model: [
                    { name: 'x', type: FieldMeasurementType.Continuous },
                    { name: 'y', type: FieldMeasurementType.Continuous },
                  ],
                },
              },
            },
            dataTransformExecutor: executor,
          },
          { warnings: [] },
        ),
      ).rejects.toThrow(/typoSize/);

      // preparedData bypasses prepareRows -> must still fail in executeMarkTransform
      expect(() =>
        lowerPlotCandidate(spec, {}, { textMeasurer: measureLabel, warnings: [] }, undefined, {
          preparedData: {
            root: {
              rows: [{ x: 1, y: 2 }],
              model: [
                { name: 'x', type: FieldMeasurementType.Continuous },
                { name: 'y', type: FieldMeasurementType.Continuous },
              ],
            },
            marks: [
              {
                rows: [{ x: 1, y: 2 }],
                model: [
                  { name: 'x', type: FieldMeasurementType.Continuous },
                  { name: 'y', type: FieldMeasurementType.Continuous },
                ],
              },
            ],
            panels: [],
          },
        }),
      ).toThrow(/typoSize/);
    });

    it('TC-04: data.model 声明、transform 派生、仅返回 type 的 resolveField、嵌套自有 undefined 键与空数据集均放行', () => {
      // 1. 嵌套自有 undefined 键视为字段存在 -> 走行级 missing warning 而非未知字段报错
      const nestedSpec = makeSpec([
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            label: { placement: 'meta.place' },
          },
          properties: { label: { text: 'T', placement: 'outside' } },
        },
      ]);
      const nestedResult = lowerOf(nestedSpec, [{ x: 1, y: 2, meta: { place: undefined } }]);
      expect(collectNodes(nestedResult.child)[0].label).toEqual({ text: 'T', placement: 'outside' });
      expect(nestedResult.warnings).toEqual([
        expect.objectContaining({
          code: PlotWarningCode.MissingChannelValue,
          channel: 'label.placement',
          labelIndex: 0,
          field: 'meta.place',
          count: 1,
          sampleRowIndices: [0],
        }),
      ]);

      // 2. 仅返回 { type } 的 resolveField 视为已知字段
      const resolvedTypeSpec = makeSpec([
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            label: { placement: 'virtualPlace' },
          },
          properties: { label: { text: 'T', placement: 'outside' } },
        },
      ]);
      const resolvedResult = lowerOf(resolvedTypeSpec, [{ x: 1, y: 2 }], {
        resolveField: field => (field === 'virtualPlace' ? { type: FieldMeasurementType.Categorical } : undefined),
      });
      expect(resolvedResult.warnings[0]?.code).toBe(PlotWarningCode.MissingChannelValue);

      // 3. 空数据集不误报未知字段或行级告警
      const emptyResult = lowerOf(nestedSpec, []);
      expect(emptyResult.warnings).toEqual([]);
    });
  });

  describe('归一化后 missing vs invalid 精确区分与标签回退（TC-05、TC-08、TC-12）', () => {
    it('TC-05: 区分同字段 null（missing）与非空非法值（invalid，如非法枚举绑 placement、bad 绑连续 size）并回退 properties', () => {
      const spec = makeSpec(
        [
          {
            type: 'point',
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              label: { placement: 'place', font: { size: 'sz' } },
            },
            properties: { label: { text: 'T', placement: 'outside', font: { size: 12 } } },
          },
        ],
        {
          data: {
            reference: 'd',
            model: [
              { name: 'x', type: FieldMeasurementType.Continuous },
              { name: 'y', type: FieldMeasurementType.Continuous },
              { name: 'place', type: FieldMeasurementType.Categorical },
              { name: 'sz', type: FieldMeasurementType.Continuous },
            ],
          },
        },
      );
      const { child, warnings } = lowerOf(spec, [
        { x: 1, y: 1, place: 1, sz: null },
        { x: 2, y: 2, place: 'inside', sz: 'bad' },
        { x: 3, y: 3, place: 'outside', sz: 18 },
      ]);
      expect(collectNodes(child).map(node => node.label)).toEqual([
        { text: 'T', placement: 'outside', font: { size: 12 } },
        { text: 'T', placement: 'inside', font: { size: 12 } },
        { text: 'T', placement: 'outside', font: { size: 18 } },
      ]);
      expect(warnings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: PlotWarningCode.InvalidChannelValue,
            channel: 'label.placement',
            labelIndex: 0,
            field: 'place',
            count: 1,
            sampleRowIndices: [0],
          }),
          expect.objectContaining({
            code: PlotWarningCode.MissingChannelValue,
            channel: 'label.font.size',
            labelIndex: 0,
            field: 'sz',
            count: 1,
            sampleRowIndices: [0],
          }),
          expect.objectContaining({
            code: PlotWarningCode.InvalidChannelValue,
            channel: 'label.font.size',
            labelIndex: 0,
            field: 'sz',
            count: 1,
            sampleRowIndices: [1],
          }),
        ]),
      );
    });

    it('TC-08: 行级 label.placement=inside 可与固定 pin: true 组合并由 Core 在编译期忽略引线', () => {
      const spec = makeSpec([
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            label: { placement: 'pos' },
          },
          properties: { label: { text: 'T', pin: true, placement: 'outside' } },
        },
      ]);
      const rows = [
        { x: 1, y: 1, pos: 'inside' },
        { x: 2, y: 2, pos: 'outside' },
      ];

      const res = lowerOf(spec, rows, {
        warnings: [...DEFAULT_PLOT_WARNINGS],
      });
      expect(collectNodes(res.child).map(node => node.label)).toEqual([
        { text: 'T', pin: true, placement: 'inside' },
        { text: 'T', pin: true, placement: 'outside' },
      ]);
      expect(res.warnings).toEqual([]);
    });

    it('TC-12: invalid:error / validateData.sampleRows 前置失败零回调，且 label.text 有固定值回退、无固定值省略', () => {
      const onWarning = vi.fn();
      const spec = makeSpec(
        [
          {
            type: 'point',
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              label: { font: { size: 'sz' } },
            },
            properties: { label: { text: 'T', font: { size: 12 } } },
          },
        ],
        {
          data: {
            reference: 'd',
            model: [
              { name: 'x', type: FieldMeasurementType.Continuous },
              { name: 'y', type: FieldMeasurementType.Continuous },
              { name: 'sz', type: FieldMeasurementType.Continuous },
            ],
          },
        },
      );

      // invalid: 'error' 失败零回调
      expect(() => lowerOf(spec, [{ x: 1, y: 1, sz: null }], { invalid: 'error', onWarning })).toThrow();
      expect(onWarning).not.toHaveBeenCalled();

      // validateData.sampleRows 样本全脏失败零回调
      expect(() =>
        lowerOf(
          spec,
          [
            { x: 1, y: 1, sz: null },
            { x: 2, y: 2, sz: 'bad' },
            { x: 3, y: 3, sz: 18 },
          ],
          { validateData: { sampleRows: 2 }, onWarning },
        ),
      ).toThrow();
      expect(onWarning).not.toHaveBeenCalled();

      // validateData.sampleRows 样本有合法值 -> 第 3 行走回退与 warning
      const samplePass = lowerOf(
        spec,
        [
          { x: 1, y: 1, sz: 14 },
          { x: 2, y: 2, sz: 16 },
          { x: 3, y: 3, sz: null },
        ],
        { validateData: { sampleRows: 2 }, onWarning },
      );
      expect(samplePass.warnings).toHaveLength(1);
      expect(onWarning).toHaveBeenCalledTimes(1);

      // label[0].text 有固定 text -> 回退并告警；label[1].text 无固定 text -> 省略且不报样式告警
      const labelTextSpec = makeSpec([
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            label: [{ text: 't0' }, { text: 't1', font: { size: 'sz1' } }],
          },
          properties: { label: [{ text: 'fallback0' }, {}] },
        },
      ]);
      const labelTextRes = lowerOf(labelTextSpec, [{ x: 1, y: 1, t0: null, t1: null, sz1: null }]);
      expect(collectNodes(labelTextRes.child)[0].label).toEqual({ text: 'fallback0' });
      expect(labelTextRes.warnings.map(w => `${w.labelIndex}:${w.channel}`)).toEqual(['0:label.text', '1:label.text']);
    });
  });

  describe('Node / Path / Ribbon 视觉通道回退与图例不变式（TC-06、TC-07）', () => {
    it('TC-06: Node 通道（含 size 负值/缺测与三类 opacity 因子）回退 properties 且不污染 descriptor/legend', () => {
      const makePointSpec = (withFallbackProps: boolean) =>
        makeSpec(
          [
            {
              type: 'point',
              encodings: {
                position: { x: { field: 'x' }, y: { field: 'y' } },
                size: 'sz',
                opacity: { overall: 'op', fill: 'fop', stroke: 'sop' },
                fill: 'cat',
              },
              properties: withFallbackProps
                ? { size: 8, opacity: { overall: 0.9, fill: 0.7, stroke: 0.5 }, fill: '#111111' }
                : {},
            },
          ],
          {
            guides: [{ type: 'legend', channel: 'size' }],
          },
        );
      const rows = [
        { x: 1, y: 1, sz: -5, op: null, fop: 0.4, sop: null, cat: null },
        { x: 2, y: 2, sz: 10, op: 0.8, fop: null, sop: 0.6, cat: 'A' },
        { x: 3, y: 3, sz: 20, op: 0.3, fop: 0.9, sop: 0.2, cat: 'B' },
      ];

      const withProps = lowerOf(makePointSpec(true), rows);
      const withoutProps = lowerOf(makePointSpec(false), rows);

      // 行 0 的负 size 不抛错、不丢点，回退为 properties.size = 8 (minimumSize = 8 * SQRT2)
      const nodes = collectNodes(withProps.child);
      expect(nodes).toHaveLength(3);
      expect(nodes[0].layout?.minimumSize).toBeCloseTo(8 * Math.SQRT2, 6);
      expect(nodes[0].style?.opacity).toMatchObject({ overall: 0.9, stroke: 0.5 });
      expect(nodes[0].style?.fill).toBe('#111111');
      expect(nodes[1].style?.opacity).toMatchObject({ fill: 0.7 });

      // 无固定 properties 时也不丢点，且 legend 产物一致（不因保留 properties 回退而污染 scale descriptor / legend）
      expect(collectNodes(withoutProps.child)).toHaveLength(3);
      const legendOf = (child: IRChild): unknown =>
        child.type === 'scope'
          ? (child as IRScope).children.flatMap(entry =>
              entry.type === 'composite' ? [entry] : entry.type === 'scope' ? [legendOf(entry)] : [],
            )
          : [];
      expect(legendOf(withProps.child)).toEqual(legendOf(withoutProps.child));

      // 校验告警分类：size 负值 -> invalid-channel-value；opacity / fill null -> missing-channel-value
      expect(withProps.warnings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: PlotWarningCode.InvalidChannelValue, channel: 'size', count: 1 }),
          expect.objectContaining({ code: PlotWarningCode.MissingChannelValue, channel: 'opacity', count: 1 }),
          expect.objectContaining({ code: PlotWarningCode.MissingChannelValue, channel: 'opacity.fill', count: 1 }),
          expect.objectContaining({ code: PlotWarningCode.MissingChannelValue, channel: 'opacity.stroke', count: 1 }),
          expect.objectContaining({ code: PlotWarningCode.MissingChannelValue, channel: 'fill', count: 1 }),
        ]),
      );
    });

    it('TC-07: Path 外观回退、series+color 忽略 null 恒定校验与 Ribbon 宽度回退/跳过', () => {
      // (a) Path 代表行脏值回退 properties
      const pathSpec = makeSpec([
        {
          type: 'path',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            strokeWidth: 'sw',
            dashPattern: 'dash',
          },
          properties: { strokeWidth: 4, dashPattern: [6, 2] },
        },
      ]);
      const pathRes = lowerOf(pathSpec, [
        { x: 0, y: 0, sw: null, dash: 'badPattern' },
        { x: 5, y: 5, sw: 2, dash: [2, 2] },
      ]);
      expect(collectPaths(pathRes.child)[0].style).toMatchObject({ strokeWidth: 4, dashPattern: [6, 2] });
      expect(pathRes.warnings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: PlotWarningCode.MissingChannelValue, channel: 'strokeWidth', count: 1 }),
          expect.objectContaining({ code: PlotWarningCode.InvalidChannelValue, channel: 'dashPattern', count: 1 }),
        ]),
      );

      // (b) series + color：含有效色 + null 不抛恒定错误；两个不同有效色仍抛错
      const seriesSpec = makeSpec([
        {
          type: 'path',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            series: 's',
            color: 'c',
          },
        },
      ]);
      expect(() =>
        lowerOf(seriesSpec, [
          { x: 0, y: 0, s: 'S1', c: null },
          { x: 5, y: 5, s: 'S1', c: 'red' },
        ]),
      ).not.toThrow();
      expect(() =>
        lowerOf(seriesSpec, [
          { x: 0, y: 0, s: 'S1', c: 'red' },
          { x: 5, y: 5, s: 'S1', c: 'blue' },
        ]),
      ).toThrow(/not constant within series/i);

      // (c) Ribbon（LinkMark）：有固定宽度时回退 fixed / taper；无固定宽度且该行非法时记录告警并跳过该丝带段
      const ribbonFallbackSpec = makeSpec([
        {
          type: 'link',
          encodings: {
            from: { x: { field: 'x' }, y: { field: 'y' } },
            to: { x: { value: 5 }, y: { value: 5 } },
            ribbon: { width: 'w' },
          },
          properties: { kind: 'ribbon', ribbon: { width: { kind: 'fixed', value: 8 } } },
        },
      ]);
      const ribbonFallback = lowerOf(ribbonFallbackSpec, [{ x: 0, y: 0, w: -2 }]);
      expect(collectPaths(ribbonFallback.child)[0]).toMatchObject({
        kind: 'ribbon',
        kindOptions: { width: { kind: 'fixed', value: 8 } },
      });
      expect(ribbonFallback.warnings).toEqual([
        expect.objectContaining({ code: PlotWarningCode.InvalidChannelValue, channel: 'ribbon.width', count: 1 }),
      ]);

      const ribbonTaperFallbackSpec = makeSpec([
        {
          type: 'link',
          encodings: {
            from: { x: { field: 'x' }, y: { field: 'y' } },
            to: { x: { value: 5 }, y: { value: 5 } },
            ribbon: { width: 'w', endWidth: 'ew' },
          },
          properties: { kind: 'ribbon', ribbon: { width: { kind: 'taper', start: 10, end: 2 } } },
        },
      ]);
      const ribbonTaperFallback = lowerOf(ribbonTaperFallbackSpec, [{ x: 0, y: 0, w: null, ew: -1 }]);
      expect(collectPaths(ribbonTaperFallback.child)[0]).toMatchObject({
        kind: 'ribbon',
        kindOptions: { width: { kind: 'taper', start: 10, end: 2 } },
      });
      expect(ribbonTaperFallback.warnings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: PlotWarningCode.MissingChannelValue, channel: 'ribbon.width', count: 1 }),
          expect.objectContaining({ code: PlotWarningCode.InvalidChannelValue, channel: 'ribbon.endWidth', count: 1 }),
        ]),
      );

      const ribbonOnlyBindingSpec = makeSpec([
        {
          type: 'link',
          encodings: {
            from: { x: { field: 'x' }, y: { field: 'y' } },
            to: { x: { value: 5 }, y: { value: 5 } },
            ribbon: { width: 'w' },
          },
          properties: { kind: 'ribbon' },
        },
      ]);
      const ribbonSkipped = lowerOf(ribbonOnlyBindingSpec, [{ x: 0, y: 0, w: null }]);
      expect(collectPaths(ribbonSkipped.child)).toHaveLength(0);
      expect(ribbonSkipped.warnings).toEqual([
        expect.objectContaining({ code: PlotWarningCode.MissingChannelValue, channel: 'ribbon.width', count: 1 }),
      ]);
    });
  });

  describe('位置跳过、跨分面聚合去重与过滤（TC-09 ~ TC-11）', () => {
    it('TC-09: 位置字段缺测按不存在跳过（默认静默，开启 skipped-position-datum 才告警），固定角色非法仍抛错', () => {
      const pointSpec = makeSpec([
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ]);
      const rows = [
        { x: 1, y: 2 },
        { x: null, y: 4 },
        { x: 5, y: 6 },
      ];
      const def = lowerOf(pointSpec, rows);
      expect(collectNodes(def.child)).toHaveLength(2);
      expect(def.warnings).toEqual([]);

      const withPosWarn = lowerOf(pointSpec, rows, { warnings: [PlotWarningCode.SkippedPositionDatum] });
      expect(withPosWarn.warnings).toEqual([
        expect.objectContaining({
          code: PlotWarningCode.SkippedPositionDatum,
          channel: 'position',
          count: 1,
          sampleRowIndices: [1],
        }),
      ]);

      // 顶点 PathMark（connectNulls 关/开）、完整端点 PathMark 与 IntervalMark 位置跳过均接入 skipped-position-datum
      for (const connectNulls of [false, true]) {
        const pathWarn = lowerOf(
          makeSpec([
            {
              type: 'path',
              encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
              properties: { connectNulls },
            },
          ]),
          [
            { x: 1, y: 1 },
            { x: 2, y: null },
            { x: 3, y: 3 },
          ],
          { warnings: [PlotWarningCode.SkippedPositionDatum] },
        );
        expect(pathWarn.warnings).toEqual([
          expect.objectContaining({
            code: PlotWarningCode.SkippedPositionDatum,
            channel: 'position',
            count: 1,
            sampleRowIndices: [1],
          }),
        ]);
      }

      const endpointWarn = lowerOf(
        makeSpec([
          {
            type: 'link',
            encodings: {
              from: { x: { field: 'x1' }, y: { field: 'y1' } },
              to: { x: { field: 'x2' }, y: { field: 'y2' } },
            },
          },
        ]),
        [
          { x1: 0, y1: 0, x2: 5, y2: 5 },
          { x1: 1, y1: null, x2: 6, y2: 6 },
        ],
        { warnings: [PlotWarningCode.SkippedPositionDatum] },
      );
      expect(collectPaths(endpointWarn.child)).toHaveLength(1);
      expect(endpointWarn.warnings).toEqual([
        expect.objectContaining({
          code: PlotWarningCode.SkippedPositionDatum,
          channel: 'from',
          count: 1,
          sampleRowIndices: [1],
        }),
      ]);

      const intervalWarn = lowerOf(
        makeSpec(
          [
            {
              type: 'interval',
              encodings: { position: { x: { field: 'cat' }, y: { field: 'val' } } },
            },
          ],
          {
            scales: [
              { type: 'band', name: 'x', domain: ['A', 'B'] },
              { type: 'linear', name: 'y', domain: [0, 10] },
            ],
          },
        ),
        [
          { cat: 'A', val: 5 },
          { cat: 'B', val: null },
        ],
        { warnings: [PlotWarningCode.SkippedPositionDatum] },
      );
      expect(collectNodes(intervalWarn.child)).toHaveLength(1);
      expect(intervalWarn.warnings).toEqual([
        expect.objectContaining({
          code: PlotWarningCode.SkippedPositionDatum,
          channel: 'position',
          count: 1,
          sampleRowIndices: [1],
        }),
      ]);

      // 行绑定 mark 中固定角色无法映射 -> 必须抛错，而非跳过
      const badFixedRoleSpec = makeSpec(
        [
          {
            type: 'point',
            encodings: { position: { x: { field: 'x' }, y: { value: 'unknownCat' } } },
          },
        ],
        {
          scales: [
            { type: 'linear', name: 'x', domain: [0, 10] },
            { type: 'band', name: 'y', domain: ['A', 'B'] },
          ],
        },
      );
      expect(() =>
        lowerOf(badFixedRoleSpec, [{ x: 1 }], { warnings: [PlotWarningCode.SkippedPositionDatum] }),
      ).toThrow();
    });

    it('TC-10: 20 行脏 size 经多阶段不重复计数（sample 上限 5），且双分面本地行 0 各自独立计数', () => {
      const manyRows = Array.from({ length: 20 }, (_, i) => ({ x: i % 10, y: i % 10, sz: -1 }));
      const sizeSpec = makeSpec([
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, size: 'sz' },
          properties: { size: 5 },
        },
      ]);
      const manyRes = lowerOf(sizeSpec, manyRows);
      expect(manyRes.warnings).toEqual([
        expect.objectContaining({
          code: PlotWarningCode.InvalidChannelValue,
          channel: 'size',
          count: 20,
          sampleRowIndices: [0, 1, 2, 3, 4],
        }),
      ]);

      // 双分面面板各自拥有本地行 0
      const facetSpec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        id: 'facet-diag',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        ],
        view: {
          defaultView: 'root',
          arrangements: [
            {
              kind: 'facet',
              id: 'panelFacet',
              coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
              view: 'root',
              row: { field: 'panel' },
            },
          ],
        },
        marks: [
          {
            type: 'point',
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              label: { placement: 'place' },
            },
            properties: { label: { text: 'T', placement: 'outside' } },
          },
        ],
      });
      const facetRes = lowerOf(facetSpec, [
        { panel: 'P1', x: 1, y: 1, place: 1 },
        { panel: 'P1', x: 2, y: 2, place: 'outside' },
        { panel: 'P2', x: 1, y: 1, place: 2 },
      ]);
      expect(facetRes.warnings).toEqual([
        expect.objectContaining({
          code: PlotWarningCode.InvalidChannelValue,
          channel: 'label.placement',
          count: 2,
          sampleRowIndices: [0, 2],
        }),
      ]);
    });

    it('TC-11: warnings: [] 零告警零回调，子集精确生效，onWarning 抛错直接透传', () => {
      const spec = makeSpec([
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            label: { placement: 'place', font: { size: 'sz' } },
          },
          properties: { label: { text: 'T', placement: 'outside', font: { size: 12 } } },
        },
      ]);
      const rows = [{ x: 1, y: 1, place: 1, sz: null }];

      const silentCb = vi.fn();
      const silent = lowerOf(spec, rows, { warnings: [], onWarning: silentCb });
      expect(silent.warnings).toEqual([]);
      expect(silentCb).not.toHaveBeenCalled();

      const onlyInvalid = lowerOf(spec, rows, { warnings: [PlotWarningCode.InvalidChannelValue] });
      expect(onlyInvalid.warnings.map(w => w.code)).toEqual([PlotWarningCode.InvalidChannelValue]);

      expect(() =>
        lowerOf(spec, rows, {
          onWarning: () => {
            throw new Error('boom from onWarning');
          },
        }),
      ).toThrow('boom from onWarning');
    });
  });

  describe('自定义通道与 Core Composite 桥接（TC-13、TC-14）', () => {
    it('TC-13: 自定义通道返回 undefined 回退 properties，非预期异常抛错且不污染标签宿主', () => {
      const customNode = defineChannel<number>({
        channel: 'customRadius',
        bind: ctx => {
          if (ctx.scale !== undefined) return undefined;
          return {
            evaluate: row => {
              const value = ctx.read(row);
              return typeof value === 'number' && value > 0 ? value : undefined;
            },
          };
        },
      });
      const customNodePatch = defineMarkLower({
        name: 'custom-radius-patch',
        mode: 'patch',
        marks: ['point'],
        patch: {
          node: (node, ctx) => {
            const value = ctx.channel('customRadius');
            if (typeof value === 'number') {
              node.shape = { type: 'rectangle', params: { cornerRadius: value } };
            }
          },
        },
      });
      const nodeSpec = makeSpec([
        {
          type: 'point',
          lower: 'custom-radius-patch',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, channels: { customRadius: 'r' } },
          properties: { shape: { type: 'rectangle', params: { cornerRadius: 3 } } },
        },
      ]);
      const nodeRes = lowerOf(
        nodeSpec,
        [
          { x: 1, y: 1, r: -1 },
          { x: 2, y: 2, r: 6 },
        ],
        { definitions: { channels: [customNode], markLowers: [customNodePatch] } },
      );
      expect(nodeRes.warnings).toEqual([
        expect.objectContaining({ code: PlotWarningCode.InvalidChannelValue, channel: 'customRadius', count: 1 }),
      ]);

      // 自定义标签补丁抛非预期异常 -> 向上抛出，不吞为 warning
      const throwingLabel = defineChannel<string>({
        channel: 'badCustom',
        bind: () => ({ evaluate: () => 'x' }),
      });
      const throwingLabelPatch = defineMarkLower({
        name: 'bad-custom-label-patch',
        mode: 'patch',
        marks: ['point'],
        patch: {
          nodeLabel: (label, ctx) => {
            ctx.labelChannel(ctx.labelIndex, 'badCustom');
            label.textColor = 'red';
            throw new Error('unexpected custom bug');
          },
        },
      });
      const labelSpec = makeSpec([
        {
          type: 'point',
          lower: 'bad-custom-label-patch',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            label: { channels: { badCustom: 'x' } },
          },
          properties: { label: { text: 'T', textColor: 'black' } },
        },
      ]);
      expect(() =>
        lowerOf(labelSpec, [{ x: 1, y: 1 }], {
          definitions: { channels: [throwingLabel], markLowers: [throwingLabelPatch] },
        }),
      ).toThrow(/unexpected custom bug|label/i);
    });

    it('TC-14: Core Composite 仅对最终接受布局桥接一次 Core onWarn 与 Plot onWarning，且遵循过滤', () => {
      const spec = makeSpec([
        {
          type: 'point',
          id: 'pts',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            label: { font: { size: 'sz' } },
          },
          properties: { label: { text: 'T', font: { size: 12 } } },
        },
      ]);
      const rows = [{ x: 1, y: 1, sz: -1 }];
      const coreWarnings: Array<CompileWarning> = [];
      const plotWarnings: Array<PlotWarning> = [];

      compileTestResult(
        { version: 1, type: 'scene', children: [spec] },
        {
          composites: createPlotCompositeDefinitions({ d: rows }, { onWarning: w => plotWarnings.push(w) }),
          onWarn: w => coreWarnings.push(w),
        },
      );

      expect(plotWarnings).toHaveLength(1);
      expect(coreWarnings).toEqual([
        expect.objectContaining({
          code: PlotWarningCode.InvalidChannelValue,
          path: ['children', 0, 'marks', 0, 'encodings', 'label', 0, 'font', 'size'],
        }),
      ]);

      // warnings: [] 时 Core onWarn 也不收到 Plot 告警
      const silencedCore: Array<CompileWarning> = [];
      const silencedPlot: Array<PlotWarning> = [];
      compileTestResult(
        { version: 1, type: 'scene', children: [spec] },
        {
          composites: createPlotCompositeDefinitions(
            { d: rows },
            { warnings: [], onWarning: w => silencedPlot.push(w) },
          ),
          onWarn: w => silencedCore.push(w),
        },
      );
      expect(silencedPlot).toEqual([]);
      expect(silencedCore).toEqual([]);

      // B-01: 父复合组件通过 tryMeasureVisualBounds 试算并丢弃 Plot 时不泄漏 onWarning，采纳时仅触发一次
      const probeHostSchema = strictObject({ namespace: literal('test'), type: literal('probeHost') });
      const runParentProbe = (acceptPlot: boolean) => {
        const parentPlotWarnings: Array<PlotWarning> = [];
        const parentCoreWarnings: Array<CompileWarning> = [];
        const probeHost = defineComposite({
          namespace: 'test',
          type: 'probeHost',
          schema: probeHostSchema,
          prepare: (_, ctx) => ({
            plot: ctx.getOrCreateChild('plot', () => spec),
            fallback: ctx.getOrCreateChild('fallback', () => ({ type: 'node', text: 'alt' })),
          }),
          layout: ({ plot, fallback }, request, ctx) => {
            if (request.kind === 'contribution') {
              return { kind: 'contribution', contribution: { axis: request.axis, width: 320, height: 240 } };
            }
            const laidPlot = ctx.tryLayoutChild(plot, request.proposal);
            if (laidPlot.kind === LayoutChildProbeKind.Failed) return ctx.raise(laidPlot.failure);
            expect(ctx.tryMeasureVisualBounds(laidPlot.result).kind).toBe('resolved');
            if (acceptPlot) {
              return {
                kind: 'layout',
                layout: {
                  allocationBounds: { x: 0, y: 0, width: 320, height: 240 },
                  placements: [{ layout: laidPlot.result }],
                  outputInput: laidPlot.result,
                },
              };
            }
            const laidFallback = ctx.tryLayoutChild(fallback, request.proposal);
            if (laidFallback.kind === LayoutChildProbeKind.Failed) return ctx.raise(laidFallback.failure);
            return {
              kind: 'layout',
              layout: {
                allocationBounds: { x: 0, y: 0, width: 320, height: 240 },
                placements: [{ layout: laidFallback.result }],
                outputInput: laidFallback.result,
              },
            };
          },
          compose: (_, { outputInput }, ctx) => ({ children: [ctx.placeChild(outputInput)] }),
        });

        compileTestResult(
          {
            version: 1,
            type: 'scene',
            children: [{ namespace: 'test', type: 'probeHost' }],
          },
          {
            composites: [
              probeHost,
              ...createPlotCompositeDefinitions({ d: rows }, { onWarning: w => parentPlotWarnings.push(w) }),
            ],
            onWarn: w => parentCoreWarnings.push(w),
          },
        );
        return { parentPlotWarnings, parentCoreWarnings };
      };

      const discarded = runParentProbe(false);
      expect(discarded.parentPlotWarnings).toEqual([]);
      expect(discarded.parentCoreWarnings).toEqual([]);

      const accepted = runParentProbe(true);
      expect(accepted.parentPlotWarnings).toHaveLength(1);
      expect(accepted.parentCoreWarnings).toHaveLength(1);
    });

    it('评审回归：B-02/B-03/B-04/B-05/B-06/B-07/B-08/B-09 及 TC-02 细分场景', async () => {
      // B-02: 仅启用 missing-channel-value 时，非法连续字符串 'bad' 不被误报为 missing-channel-value
      const b02Spec = makeSpec(
        [
          {
            type: 'point',
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, size: 'sz' },
            properties: { size: 6 },
          },
        ],
        {
          data: {
            reference: 'd',
            model: [
              { name: 'x', type: 'continuous' },
              { name: 'y', type: 'continuous' },
              { name: 'sz', type: 'continuous' },
            ],
          },
        },
      );
      const b02Res = lowerOf(b02Spec, [{ x: 1, y: 1, sz: 'bad' }], {
        warnings: [PlotWarningCode.MissingChannelValue],
      });
      expect(b02Res.warnings).toEqual([]);

      // B-03 & TC-02 细分：命名 ribbon.width 比例尺 range: [-1, 2] 静态报错；未知比例尺与不支持宿主均报错
      const ribbonBadScaleSpec = makeSpec(
        [
          {
            type: 'link',
            encodings: {
              from: { x: { field: 'x' }, y: { field: 'y' } },
              to: { x: { value: 5 }, y: { value: 6 } },
              ribbon: { width: { field: 'w', scale: 'rw' } },
            },
            properties: { kind: 'ribbon' },
          },
        ],
        {
          scales: [
            { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
            { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
            { type: 'linear', name: 'rw', domain: [0, 10], range: [-1, 2] },
          ],
        },
      );
      expect(() =>
        lowerOf(
          ribbonBadScaleSpec,
          [
            { x: 1, y: 2, w: 3 },
            { x: 5, y: 6, w: 7 },
          ],
          { warnings: [] },
        ),
      ).toThrow(/out-of-range|ribbon\.width/i);

      const unknownScaleSpec = makeSpec([
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            opacity: { overall: { field: 'op', scale: 'missingScale' } },
          },
        },
      ]);
      expect(() => lowerOf(unknownScaleSpec, [{ x: 1, y: 1, op: 0.5 }], { warnings: [] })).toThrow(/unknown scale/i);

      const builtinInChannelsRaw = {
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x' },
          { type: 'linear', name: 'y' },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [
          {
            type: 'path',
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              label: { channels: { placement: 'place' } },
            },
            properties: { label: { text: 'T' } },
          },
        ],
      } as const;
      expect(PlotSchema.safeParse(builtinInChannelsRaw).success).toBe(false);
      expect(() =>
        lowerOf(
          builtinInChannelsRaw as never,
          [
            { x: 1, y: 1, place: 'outside' },
            { x: 2, y: 2, place: 'outside' },
          ],
          { warnings: [] },
        ),
      ).toThrow(/built-in label channel/i);

      const nodeOnlyPatch = defineMarkLower({
        name: 'node-only-label-patch',
        mode: 'patch',
        patch: { nodeLabel: () => undefined },
      });
      const unsupportedHostSpec = makeSpec([
        {
          type: 'path',
          lower: 'node-only-label-patch',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
          },
          properties: { label: { text: 'T' } },
        },
      ]);
      expect(() =>
        lowerOf(
          unsupportedHostSpec,
          [
            { x: 1, y: 1, place: 'outside' },
            { x: 2, y: 2, place: 'outside' },
          ],
          { warnings: [], definitions: { markLowers: [nodeOnlyPatch] } },
        ),
      ).toThrow(/declares no "path" or "pathLabel" handler/i);

      // B-04: IntervalMark 显式 extent 固定端点不可映射时抛出静态错误而非静默跳过
      const badFixedExtentSpec = makeSpec(
        [
          {
            type: 'interval',
            encodings: {
              position: { x: { field: 'cat' } },
              bounds: { y: { from: { value: 'not-a-number' }, to: { field: 'hi' } } },
            },
          },
        ],
        {
          scales: [
            { type: 'band', name: 'x' },
            { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
          ],
        },
      );
      expect(() => lowerOf(badFixedExtentSpec, [{ cat: 'A', hi: 5 }], { warnings: [] })).toThrow(
        /fixed interval bound/i,
      );

      // B-05: 极坐标 IntervalMark 的 polar.pull 脏数据无固定 properties.projection.pull 时回退为 0（不抛错），locator 同样不抛错
      const polarPullSpec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        id: 'polar-pull',
        data: { reference: 'd' },
        transform: [{ operation: { kind: 'stack', params: { y: 'v', startField: 'x0', endField: 'x1' } } }],
        coordinate: { type: 'polar2D', x: 'angle', y: 'radius' },
        scales: [
          { type: 'linear', name: 'angle', domain: [0, 10] },
          { type: 'linear', name: 'radius', domain: [0, 1] },
        ],
        marks: [
          {
            type: 'interval',
            id: 'slices',
            encodings: {
              bounds: {
                x: { from: { field: 'x0' }, to: { field: 'x1' } },
                y: { from: { edge: 'start' }, to: { edge: 'end' } },
              },
              channels: { 'polar.pull': 'p' },
              series: 'k',
            },
          },
        ],
      });
      const polarRows = [
        { k: 'A', v: 4, p: -2 },
        { k: 'B', v: 6, p: 8 },
      ];
      const polarRes = lowerOf(polarPullSpec, polarRows);
      expect(polarRes.warnings).toEqual([
        expect.objectContaining({ code: PlotWarningCode.InvalidChannelValue, channel: 'polar.pull', count: 1 }),
      ]);
      const locator = createPlotLocator(polarPullSpec, { d: polarRows }, { environment: {} });
      expect(locator.series('A', { markIndex: 0 })).not.toBeNull();

      // B-06: 顶点路径被跳过行与非代表行上的脏 stroke 不误报，且第 2 段缺测 stroke 回退到 properties.stroke 而非继承第 1 段编码值
      const pathPaintSpec = makeSpec([
        {
          type: 'path',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            stroke: 's',
          },
          properties: { stroke: '#112233' },
        },
      ]);
      const pathPaintRows = [
        { x: 1, y: 1, s: 'A' },
        { x: 2, y: 2, s: null }, // 非代表行脏值，不应告警
        { x: 3, y: null, s: null }, // 被跳过行脏值，不应告警
        { x: 4, y: 4, s: null }, // 第 2 段代表行缺失 stroke -> 告警 1 次并回退到 #112233
        { x: 5, y: 5, s: 'B' },
      ];
      const pathPaintRes = lowerOf(pathPaintSpec, pathPaintRows);
      expect(pathPaintRes.warnings).toEqual([
        expect.objectContaining({
          code: PlotWarningCode.MissingChannelValue,
          channel: 'stroke',
          count: 1,
          sampleRowIndices: [3],
        }),
      ]);
      const segPaths = collectPaths(pathPaintRes.child);
      expect(segPaths).toHaveLength(2);
      expect(segPaths[1].style?.stroke).toBe('#112233');
      expect(segPaths[1].style?.stroke).not.toBe(segPaths[0].style?.stroke);

      // B-07: 空 canonical result（无 model）通过异步准备与下沉；被变换移除的字段即使存在于变换前样本也拒绝
      const emptyCanonicalSpec = makeSpec([
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, opacity: { overall: 'op' } },
        },
      ]);
      const emptyPrep = await preparePlotData(emptyCanonicalSpec, {
        dataBindings: { d: { kind: 'result', result: { rows: [], model: [] } } },
      });
      const emptyPrepared = await emptyPrep.execute();
      const emptyLowered = lowerPlotCandidate(emptyCanonicalSpec, {}, { textMeasurer: measureLabel }, undefined, {
        preparedData: emptyPrepared,
      });
      expect(emptyLowered.warnings).toEqual([]);

      const droppedByTransformSpec = makeSpec(
        [
          {
            type: 'point',
            encodings: { position: { x: { field: 'g' }, y: { field: 'total' } }, opacity: { overall: 'dropped' } },
          },
        ],
        {
          scales: [
            { type: 'band', name: 'x' },
            { type: 'linear', name: 'y', domain: [0, 10] },
          ],
          transform: [
            {
              operation: {
                kind: 'summarize',
                params: { groupBy: ['g'], metrics: [{ kind: 'sum', field: 'v', as: 'total' }] },
              },
            },
          ],
        },
      );
      await expect(
        preparePlotData(droppedByTransformSpec, {
          dataBindings: {
            d: {
              kind: 'result',
              result: {
                rows: [{ g: 'A', v: 3, dropped: 0.5 }],
                model: [
                  { name: 'g', type: FieldMeasurementType.Categorical },
                  { name: 'v', type: FieldMeasurementType.Continuous },
                  { name: 'dropped', type: FieldMeasurementType.Continuous },
                ],
              },
            },
          },
        }),
      ).rejects.toThrow(/absent from its final data model/i);

      // B-08 & P-02: 两个声明槽复用同一 mark 对象与 rows，以及同一 DataRecord 复用两次均准确分别计数
      const sharedMark = {
        type: 'point' as const,
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, size: 'sz' },
        properties: { size: 5 },
      };
      const sharedRow: DataRecord = { x: 2, y: 3, sz: -1 };
      const dupSpec = makeSpec([sharedMark, sharedMark]);
      const dupRes = lowerOf(dupSpec, [sharedRow, sharedRow]);
      expect(dupRes.warnings).toHaveLength(2);
      expect(dupRes.warnings[0]).toMatchObject({ markIndex: 0, count: 2, sampleRowIndices: [0, 1] });
      expect(dupRes.warnings[1]).toMatchObject({ markIndex: 1, count: 2, sampleRowIndices: [0, 1] });

      // B-09: 自定义标签补丁修改嵌套 pin.strokeWidth 后抛错，不得污染原固定 pin 配置
      const authoredPin = { strokeWidth: 2 };
      const mutatingPinLabel = defineChannel<string>({
        channel: 'mutatePin',
        bind: () => ({ evaluate: () => 'x' }),
      });
      const mutatingPinPatch = defineMarkLower({
        name: 'mutate-pin-patch',
        mode: 'patch',
        marks: ['point'],
        patch: {
          nodeLabel: (label, ctx) => {
            ctx.labelChannel(ctx.labelIndex, 'mutatePin');
            if (typeof label.pin === 'object') {
              label.pin.strokeWidth = 99;
            }
            throw new Error('boom after mutating nested pin');
          },
        },
      });
      const pinSpec = makeSpec([
        {
          type: 'point',
          lower: 'mutate-pin-patch',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, label: { channels: { mutatePin: 'x' } } },
          properties: { label: { text: 'T', pin: authoredPin } },
        },
      ]);
      expect(() =>
        lowerOf(pinSpec, [{ x: 1, y: 1 }], {
          definitions: { channels: [mutatingPinLabel], markLowers: [mutatingPinPatch] },
        }),
      ).toThrow(/boom after mutating nested pin|label/i);
      expect(authoredPin.strokeWidth).toBe(2);
    });

    it('path 与 link 绑定 stroke 时不触发未消费的 color 回退告警', () => {
      const pathWarnings: Array<string> = [];
      const pathSpec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
          { type: 'ordinal', name: 'c', domain: ['ok'], range: ['#111111'] },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [
          {
            type: 'path',
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              stroke: 'sColor',
              color: { field: 'badColor', scale: 'c' },
            },
          },
        ],
      });
      lowerPlotCandidate(
        pathSpec,
        {
          d: [
            { x: 0, y: 0, sColor: '#ff0000', badColor: null },
            { x: 5, y: 5, sColor: '#ff0000', badColor: null },
          ],
        },
        {
          layout: { width: 300, height: 200 },
          textMeasurer: measureLabel,
          onWarning: warning => pathWarnings.push(warning.channel),
        },
      );
      expect(pathWarnings.filter(channel => channel === 'color')).toHaveLength(0);

      const linkWarnings: Array<string> = [];
      const linkSpec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
          { type: 'ordinal', name: 'c', domain: ['ok'], range: ['#222222'] },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [
          {
            type: 'link',
            encodings: {
              from: { x: { field: 'x1' }, y: { field: 'y1' } },
              to: { x: { field: 'x2' }, y: { field: 'y2' } },
              stroke: 's',
              color: { field: 'bad', scale: 'c' },
            },
          },
        ],
      });
      lowerPlotCandidate(
        linkSpec,
        { d: [{ x1: 1, y1: 1, x2: 9, y2: 9, s: '#ff0000', bad: null }] },
        {
          layout: { width: 300, height: 200 },
          textMeasurer: measureLabel,
          onWarning: warning => linkWarnings.push(warning.channel),
        },
      );
      expect(linkWarnings.filter(channel => channel === 'color')).toHaveLength(0);
    });

    it('同一 row 对象在多处出现且带行号偏移时，scatter 与 text 两种 PointMark 的 skipped-position-datum 与通道诊断均报告精确出现位置', () => {
      const sharedSkippedRow: DataRecord = { x: Number.NaN, y: 2, label: 'dup', op: 0.5 };
      const sharedDirtyChannelRow: DataRecord = { x: 3, y: 3, label: 'dup-op', op: null };
      const rows: Array<DataRecord> = [
        { x: 1, y: 1, label: 'a', op: 0.8 },
        sharedSkippedRow,
        sharedDirtyChannelRow,
        sharedSkippedRow,
        sharedDirtyChannelRow,
      ];

      for (const isText of [false, true]) {
        const spec = makeSpec([
          {
            type: 'point',
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              opacity: { overall: 'op' },
              ...(isText ? { text: 'label' } : {}),
            },
          },
        ]);
        const result = lowerOf(spec, rows, {
          warnings: [PlotWarningCode.SkippedPositionDatum, PlotWarningCode.MissingChannelValue],
        });
        const skipped = result.warnings.find(warning => warning.code === PlotWarningCode.SkippedPositionDatum);
        expect(skipped).toBeDefined();
        expect(skipped?.count).toBe(2);
        expect(skipped?.sampleRowIndices).toEqual([1, 3]);

        const missingOp = result.warnings.find(warning => warning.code === PlotWarningCode.MissingChannelValue);
        expect(missingOp).toBeDefined();
        expect(missingOp?.count).toBe(2);
        expect(missingOp?.sampleRowIndices).toEqual([2, 4]);
      }
    });

    it('根与分面模式在 markPadding.finishLayout 收敛期静默：缺失位置且缺失 size 的跳过行零泄漏 size 告警', () => {
      const rootSpec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        scales: [
          { type: 'linear', name: 'x', domainPadding: { kind: 'mark', marks: ['pts'] } },
          { type: 'linear', name: 'y', domainPadding: { kind: 'mark', marks: ['pts'] } },
          { type: 'linear', name: 'sz', domain: [1, 10], range: [4, 14] },
        ],
        marks: [
          {
            id: 'pts',
            type: 'point',
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              size: { field: 'r', scale: 'sz' },
            },
          },
        ],
      });
      const rootResult = lowerOf(rootSpec, [
        { x: 0, y: 0, r: 5 },
        { x: null, y: 5, r: null },
        { x: 10, y: 10, r: 8 },
      ]);
      expect(rootResult.warnings).toEqual([]);

      const facetSpec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x', domainPadding: { kind: 'mark', marks: ['pts'] } },
          { type: 'linear', name: 'y', domainPadding: { kind: 'mark', marks: ['pts'] } },
          { type: 'linear', name: 'sz', domain: [1, 10], range: [4, 14] },
        ],
        view: {
          defaultView: 'root',
          arrangements: [
            {
              kind: 'facet',
              id: 'f',
              view: 'root',
              coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
              column: { field: 'g' },
            },
          ],
        },
        marks: [
          {
            id: 'pts',
            type: 'point',
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              size: { field: 'r', scale: 'sz' },
            },
          },
        ],
      });
      const facetResult = lowerOf(facetSpec, [
        { g: 'A', x: 0, y: 0, r: 5 },
        { g: 'A', x: null, y: 5, r: null },
        { g: 'B', x: 10, y: 10, r: 8 },
      ]);
      expect(facetResult.warnings).toEqual([]);
    });

    it('Path 同一行对象作为多条分段代表行时按精确出现索引分别计数并上报全部代表行号', () => {
      const sharedStart: DataRecord = { x: 0, y: 1, op: null };
      const rows: Array<DataRecord> = [
        sharedStart,
        { x: 1, y: 2, op: 0.5 },
        { x: Number.NaN, y: 3, op: 0.5 },
        sharedStart,
        { x: 3, y: 4, op: 0.5 },
      ];
      const spec = makeSpec([
        {
          type: 'path',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            opacity: { overall: 'op' },
          },
        },
      ]);
      const result = lowerOf(spec, rows);
      const opacityWarning = result.warnings.find(warning => warning.channel === 'opacity');
      expect(opacityWarning).toBeDefined();
      expect(opacityWarning?.count).toBe(2);
      expect(opacityWarning?.sampleRowIndices).toEqual([0, 3]);
    });

    it('Ribbon 无有效宽度时先于标签与视觉通道求值短路跳过，不触发 label/stroke 告警或 patch 副作用', () => {
      let labelWriterCalls = 0;
      const probeLabelChannel = defineChannel<string>({
        channel: 'probeLabel',
        bind: ctx => ({ evaluate: row => (typeof ctx.read(row) === 'string' ? (ctx.read(row) as string) : undefined) }),
      });
      const probeLabelPatch = defineMarkLower({
        name: 'probe-ribbon-label-patch',
        mode: 'patch',
        marks: ['link'],
        patch: {
          pathLabel: (_label, ctx) => {
            ctx.labelChannel(ctx.labelIndex, 'probeLabel');
            labelWriterCalls += 1;
          },
        },
      });
      const spec = makeSpec([
        {
          type: 'link',
          lower: 'probe-ribbon-label-patch',
          encodings: {
            from: { x: { field: 'x' }, y: { field: 'y' } },
            to: { x: { value: 5 }, y: { value: 5 } },
            ribbon: { width: 'w' },
            stroke: 'badStroke',
            label: { text: 'badLabel', channels: { probeLabel: 'tag' } },
          },
          properties: { kind: 'ribbon' },
        },
      ]);
      const result = lowerOf(spec, [{ x: 0, y: 0, w: null, badStroke: null, badLabel: null, tag: 'hi' }], {
        definitions: { channels: [probeLabelChannel], markLowers: [probeLabelPatch] },
      });
      expect(collectPaths(result.child)).toHaveLength(0);
      expect(labelWriterCalls).toBe(0);
      expect(result.warnings.map(warning => warning.channel)).toEqual(['ribbon.width']);
    });

    it('Core Composite 桥接自定义图元通道与自定义标签通道告警路径时保留完整 channels 键名', () => {
      const customMarkChannel = defineChannel<number>({
        channel: 'custom.dot.radius',
        bind: ctx => ({
          evaluate: row => {
            const value = ctx.read(row);
            return typeof value === 'number' && value > 0 ? value : undefined;
          },
        }),
      });
      const customLabelChannel = defineChannel<string>({
        channel: 'badge.kind',
        bind: ctx => ({
          evaluate: row => {
            const value = ctx.read(row);
            return typeof value === 'string' && value.length > 0 ? value : undefined;
          },
        }),
      });
      const customPatch = defineMarkLower({
        name: 'custom-path-diag-patch',
        mode: 'patch',
        marks: ['point'],
        patch: {
          node: (node, ctx) => {
            const value = ctx.channel('custom.dot.radius');
            if (typeof value === 'number') {
              node.shape = { type: 'rectangle', params: { cornerRadius: value } };
            }
          },
          nodeLabel: (label, ctx) => {
            const value = ctx.labelChannel(ctx.labelIndex, 'badge.kind');
            if (typeof value === 'string') label.text = value;
          },
        },
      });
      const spec = makeSpec([
        {
          type: 'point',
          lower: 'custom-path-diag-patch',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            channels: { 'custom.dot.radius': 'r' },
            label: { channels: { 'badge.kind': 'kind' } },
          },
          properties: { label: { text: 'T' } },
        },
      ]);
      const coreWarnings: Array<CompileWarning> = [];
      compileTestResult(
        { version: 1, type: 'scene', children: [spec] },
        {
          composites: createPlotCompositeDefinitions(
            { d: [{ x: 1, y: 1, r: -1, kind: '' }] },
            { definitions: { channels: [customMarkChannel, customLabelChannel], markLowers: [customPatch] } },
          ),
          onWarn: w => coreWarnings.push(w),
        },
      );

      expect(coreWarnings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: PlotWarningCode.InvalidChannelValue,
            path: ['children', 0, 'marks', 0, 'encodings', 'channels', 'custom.dot.radius'],
          }),
          expect.objectContaining({
            code: PlotWarningCode.InvalidChannelValue,
            path: ['children', 0, 'marks', 0, 'encodings', 'label', 0, 'channels', 'badge.kind'],
          }),
        ]),
      );
    });

    it('TC-15 & TC-16: UnconsumedChannel 绑定级告警触发、去重、无行数后缀、label.* 路径桥接、空数据/分面与豁免边界', () => {
      const badgeChannel = defineChannel<string>({
        channel: 'badge',
        bind: ctx => ({ evaluate: row => (typeof ctx.read(row) === 'string' ? (ctx.read(row) as string) : undefined) }),
      });
      const labelPrefixedMarkChannel = defineChannel<string>({
        channel: 'label.badge',
        bind: () => undefined, // bind 返回 undefined 仍应按声明级触发 unconsumed-channel
      });

      // ① 省略 lower 与显式内置 lower: 'point' 均触发唯一一条 unconsumed-channel（count: 1, sampleRowIndices: [], 消息不带 (1 row)）
      for (const lower of [undefined, 'point'] as const) {
        const res = lowerOf(
          makeSpec([
            {
              type: 'point',
              ...(lower === undefined ? {} : { lower }),
              encodings: {
                position: { x: { field: 'x' }, y: { field: 'y' } },
                channels: { badge: 'b' },
              },
            },
          ]),
          [
            { x: 1, y: 1, b: 'A' },
            { x: 2, y: 2, b: 'B' },
          ],
          { definitions: { channels: [badgeChannel] } },
        );
        expect(res.warnings).toHaveLength(1);
        expect(res.warnings[0]).toMatchObject({
          code: PlotWarningCode.UnconsumedChannel,
          channel: 'badge',
          field: 'b',
          count: 1,
          sampleRowIndices: [],
        });
        expect(res.warnings[0].message).not.toMatch(/\(\d+ rows?\)$/);
      }

      // ② 空数据 / compiledMark === null 与 bind 返回 undefined 场景仍触发；③ 同名图元通道与 label[0]/label[1] 独立产出
      const emptyAndMultiLabelRes = lowerOf(
        makeSpec([
          {
            type: 'point',
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              channels: { badge: 'b', 'label.badge': 'b' },
              label: [{ channels: { badge: 'b' } }, { channels: { badge: 'b' } }],
            },
            properties: { label: [{ text: 'L0' }, { text: 'L1' }] },
          },
        ]),
        [],
        { definitions: { channels: [badgeChannel, labelPrefixedMarkChannel] } },
      );
      expect(
        emptyAndMultiLabelRes.warnings.map(w => ({
          code: w.code,
          channel: w.channel,
          labelIndex: w.labelIndex,
          count: w.count,
        })),
      ).toEqual([
        { code: PlotWarningCode.UnconsumedChannel, channel: 'badge', labelIndex: undefined, count: 1 },
        { code: PlotWarningCode.UnconsumedChannel, channel: 'label.badge', labelIndex: undefined, count: 1 },
        { code: PlotWarningCode.UnconsumedChannel, channel: 'label.badge', labelIndex: 0, count: 1 },
        { code: PlotWarningCode.UnconsumedChannel, channel: 'label.badge', labelIndex: 1, count: 1 },
      ]);

      // ④ 合法自定义图元通道名 label.badge 桥接路径为 encodings.channels['label.badge'] 而非 label 路径
      const coreLabelPrefixWarnings: Array<CompileWarning> = [];
      compileTestResult(
        {
          version: 1,
          type: 'scene',
          children: [
            makeSpec([
              {
                type: 'point',
                encodings: {
                  position: { x: { field: 'x' }, y: { field: 'y' } },
                  channels: { 'label.badge': 'b' },
                },
              },
            ]),
          ],
        },
        {
          composites: createPlotCompositeDefinitions(
            { d: [{ x: 1, y: 1, b: 'ok' }] },
            { definitions: { channels: [labelPrefixedMarkChannel] } },
          ),
          onWarn: w => coreLabelPrefixWarnings.push(w),
        },
      );
      expect(coreLabelPrefixWarnings).toEqual([
        expect.objectContaining({
          code: PlotWarningCode.UnconsumedChannel,
          path: ['children', 0, 'marks', 0, 'encodings', 'channels', 'label.badge'],
        }),
      ]);

      // ⑥ 分面 4 面板复用同一图元声明仍聚合为 count: 1；⑦ warnings: [] 静默
      const facetSpec = PlotSchema.parse({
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
              coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
              row: { field: 'r' },
              column: { field: 'c' },
            },
          ],
        },
        marks: [
          {
            type: 'point',
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, channels: { badge: 'b' } },
          },
        ],
      });
      const facetRows = [
        { r: 'R1', c: 'C1', x: 1, y: 1, b: 'a' },
        { r: 'R1', c: 'C2', x: 2, y: 2, b: 'b' },
        { r: 'R2', c: 'C1', x: 3, y: 3, b: 'c' },
        { r: 'R2', c: 'C2', x: 4, y: 4, b: 'd' },
      ];
      const facetRes = lowerOf(facetSpec, facetRows, { definitions: { channels: [badgeChannel] } });
      expect(facetRes.warnings).toHaveLength(1);
      expect(facetRes.warnings[0]).toMatchObject({
        code: PlotWarningCode.UnconsumedChannel,
        channel: 'badge',
        count: 1,
        sampleRowIndices: [],
      });
      expect(
        lowerOf(facetSpec, facetRows, { definitions: { channels: [badgeChannel] }, warnings: [] }).warnings,
      ).toEqual([]);

      // TC-16 豁免边界：
      // ① polar.pull 在 polar2D interval 上豁免 unconsumed-channel
      const polarRes = lowerOf(
        PlotSchema.parse({
          namespace: 'plot',
          type: 'plot',
          data: { reference: 'd' },
          coordinate: { type: 'polar2D', x: 'angle', y: 'radius' },
          scales: [
            { type: 'linear', name: 'angle', domain: [0, 10] },
            { type: 'linear', name: 'radius', domain: [0, 10] },
          ],
          marks: [
            {
              type: 'interval',
              encodings: {
                bounds: {
                  x: { from: { field: 'x0' }, to: { field: 'x1' } },
                  y: { from: { value: 0 }, to: { value: 5 } },
                },
                channels: { 'polar.pull': 'p' },
              },
            },
          ],
        }),
        [{ x0: 0, x1: 5, p: 4 }],
      );
      expect(polarRes.warnings.filter(w => w.code === PlotWarningCode.UnconsumedChannel)).toEqual([]);

      // ② 仅含 patch.node 的外部 lower：encodings.channels 豁免，但同图元 encodings.label.channels 仍告警
      const nodeOnlyPatch = defineMarkLower({
        name: 'node-only-patch',
        mode: 'patch',
        marks: ['point'],
        patch: { node: () => {} },
      });
      const labelOnlyPatch = defineMarkLower({
        name: 'label-only-patch',
        mode: 'patch',
        marks: ['point'],
        patch: { nodeLabel: () => {} },
      });
      const replacePoint = defineMarkLower({
        name: 'replace-point',
        mode: 'replace',
        mark: 'point',
        lower: ctx =>
          ctx.compiled.items.map((item, itemIndex) => ({
            itemIndex,
            children: { type: 'node', position: item.position },
          })),
      });
      const mixedSpec = (lower: string) =>
        makeSpec([
          {
            type: 'point',
            lower,
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              channels: { badge: 'b' },
              label: { channels: { badge: 'b' } },
            },
            properties: { label: { text: 'T' } },
          },
        ]);
      const sampleRow = [{ x: 2, y: 2, b: 'ok' }];

      const nodeOnlyWarnings = lowerOf(mixedSpec('node-only-patch'), sampleRow, {
        definitions: { channels: [badgeChannel], markLowers: [nodeOnlyPatch] },
      }).warnings;
      expect(nodeOnlyWarnings.map(w => ({ code: w.code, channel: w.channel, labelIndex: w.labelIndex }))).toEqual([
        { code: PlotWarningCode.UnconsumedChannel, channel: 'label.badge', labelIndex: 0 },
      ]);

      // ③ 仅含 patch.nodeLabel：标签豁免，图元级仍告警
      const labelOnlyWarnings = lowerOf(mixedSpec('label-only-patch'), sampleRow, {
        definitions: { channels: [badgeChannel], markLowers: [labelOnlyPatch] },
      }).warnings;
      expect(labelOnlyWarnings.map(w => ({ code: w.code, channel: w.channel, labelIndex: w.labelIndex }))).toEqual([
        { code: PlotWarningCode.UnconsumedChannel, channel: 'badge', labelIndex: undefined },
      ]);

      // ④ mode: 'replace' 同时豁免图元与标签自定义通道
      const replaceWarnings = lowerOf(mixedSpec('replace-point'), sampleRow, {
        definitions: { channels: [badgeChannel], markLowers: [replacePoint] },
      }).warnings;
      expect(replaceWarnings).toEqual([]);

      // ⑤ CW-05: 合法自定义通道名 'from' / 'to' 在 PointMark 下路径必须映射为 encodings.channels.from / to
      const fromChannel = defineChannel<string>({
        channel: 'from',
        bind: ctx => ({ evaluate: r => String(ctx.read(r)) }),
      });
      const toChannel = defineChannel<string>({ channel: 'to', bind: ctx => ({ evaluate: r => String(ctx.read(r)) }) });
      const fromToWarnings = lowerOf(
        makeSpec([
          {
            type: 'point',
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              channels: { from: 'a', to: 'b' },
            },
          },
        ]),
        [{ x: 1, y: 1, a: 's', b: 't' }],
        { definitions: { channels: [fromChannel, toChannel] } },
      ).warnings;
      expect(fromToWarnings.map(w => buildPlotWarningSubPath(w))).toEqual([
        ['marks', 0, 'encodings', 'channels', 'from'],
        ['marks', 0, 'encodings', 'channels', 'to'],
      ]);

      // ⑥ R2-04: LinkMark 消费自定义通道 'from' / 'to' 触发行级缺测告警时也必须路由到 encodings.channels.from / to
      const numericFrom = defineChannel<number>({
        channel: 'from',
        bind: ctx => ({ evaluate: r => (typeof ctx.read(r) === 'number' ? (ctx.read(r) as number) : undefined) }),
      });
      const numericTo = defineChannel<number>({
        channel: 'to',
        bind: ctx => ({ evaluate: r => (typeof ctx.read(r) === 'number' ? (ctx.read(r) as number) : undefined) }),
      });
      const linkFromToPatch = defineMarkLower({
        name: 'link-from-to-patch',
        mode: 'patch',
        marks: ['link'],
        patch: {
          path: (_path, ctx) => {
            ctx.channel('from');
            ctx.channel('to');
          },
        },
      });
      const linkRowWarnings = lowerOf(
        makeSpec([
          {
            type: 'link',
            lower: 'link-from-to-patch',
            encodings: {
              from: { x: { field: 'x1' }, y: { field: 'y1' } },
              to: { x: { field: 'x2' }, y: { field: 'y2' } },
              channels: { from: 'cf', to: 'ct' },
            },
          },
        ]),
        [{ x1: 1, y1: 1, x2: 5, y2: 5, cf: null, ct: null }],
        { definitions: { channels: [numericFrom, numericTo], markLowers: [linkFromToPatch] } },
      ).warnings;
      expect(linkRowWarnings.map(w => ({ code: w.code, path: buildPlotWarningSubPath(w) }))).toEqual([
        { code: PlotWarningCode.MissingChannelValue, path: ['marks', 0, 'encodings', 'channels', 'from'] },
        { code: PlotWarningCode.MissingChannelValue, path: ['marks', 0, 'encodings', 'channels', 'to'] },
      ]);
    });
  });
});
