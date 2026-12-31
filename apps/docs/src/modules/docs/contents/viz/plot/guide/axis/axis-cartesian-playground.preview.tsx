import type { IRPlotAxisTickLabelLayout } from '@retikz/plot';
import { IntervalMark, PathMark, Plot, PlotAxis, PlotScale } from '@retikz/plot-react';

import { axisCartesianPlaygroundRows } from './axis-cartesian-playground.data';

/** 图形参数 */
export type AxisCartesianPlaygroundValues = {
  scene: 'continuous-edge' | 'continuous-origin' | 'categorical';
  intervalStep: '5' | '10' | '20';
  maxCount: number;
  minGap: number;
  markKind: 'line' | 'circle' | 'triangle';
  gridStep: '5' | '10' | '20';
  gridOpacity: number;
  includeDomain: boolean;
  showMinor: boolean;
  minorStep: '1' | '2.5';
  avoidMode: 'auto' | 'stagger' | 'ellipsis' | 'wrap' | 'hide-greedy' | 'hide-parity' | 'none';
  overflow: 'flush' | 'allow' | 'hide';
  crossingLabel: 'hide' | 'corner' | 'show';
  corner: 'bottom-left' | 'top-left' | 'top-right' | 'bottom-right';
  showArrow: boolean;
  endpointDistance: number;
};

/** 构造连续轴共用的刻度配置 */
const buildTicks = (values: AxisCartesianPlaygroundValues) => {
  const mark =
    values.markKind === 'line'
      ? ({ kind: 'line', length: 6 } as const)
      : ({
          kind: 'shape',
          shape: values.markKind === 'triangle' ? { type: 'polygon', params: { sides: 3 } } : 'circle',
          size: 6,
          orientation: 'inward',
          fill: '#334155',
        } as const);

  return {
    interval: { kind: 'continuous' as const, step: Number(values.intervalStep), anchor: 0 },
    density: { kind: 'sample' as const, maxCount: values.maxCount, minGap: values.minGap },
    mark,
  };
};

/** 构造独立于轴刻度的网格配置 */
const buildGrid = (values: AxisCartesianPlaygroundValues) => {
  const minor = values.showMinor
    ? {
        ticks: { interval: { kind: 'continuous' as const, step: Number(values.minorStep) } },
        stroke: '#94a3b8' as const,
        opacity: 0.35,
        dashPattern: [2, 3],
      }
    : undefined;

  return {
    ticks: { interval: { kind: 'continuous' as const, step: Number(values.gridStep), anchor: 0 } },
    includeDomain: values.includeDomain,
    stroke: '#94a3b8' as const,
    opacity: values.gridOpacity,
    lineCap: 'round' as const,
    minor,
  };
};

/** 渲染分类轴标签布局场景 */
const renderCategoricalScene = (values: AxisCartesianPlaygroundValues) => {
  let avoid: IRPlotAxisTickLabelLayout['avoid'];
  switch (values.avoidMode) {
    case 'auto':
      avoid = 'auto';
      break;
    case 'none':
      avoid = false;
      break;
    case 'stagger':
      avoid = [{ kind: 'stagger', rows: 2 }];
      break;
    case 'ellipsis':
      avoid = [{ kind: 'ellipsis', maxLines: 1 }];
      break;
    case 'wrap':
      avoid = [{ kind: 'wrap' }];
      break;
    case 'hide-greedy':
      avoid = [{ kind: 'hide', strategy: 'greedy', preserveEnds: true }];
      break;
    case 'hide-parity':
      avoid = [{ kind: 'hide', strategy: 'parity', preserveEnds: true }];
      break;
  }

  return (
    <Plot rows={axisCartesianPlaygroundRows} width={380} height={260}>
      <IntervalMark
        encodings={{ position: { x: { field: 'category' }, y: { field: 'y' } } }}
        properties={{ fill: '#2563eb' }}
      />
      <PlotAxis
        dimension="x"
        tickLabels={{
          layout: {
            avoid,
            bounds: { overflow: values.overflow },
          },
        }}
      />
      <PlotAxis dimension="y" grid ticks={{ count: 5 }} title="y" />
    </Plot>
  );
};

/** 渲染边缘或原点连续轴场景 */
const renderContinuousScene = (values: AxisCartesianPlaygroundValues) => {
  const ticks = buildTicks(values);
  const grid = buildGrid(values);

  if (values.scene === 'continuous-origin') {
    const arrow = values.showArrow ? { positive: { shape: 'stealth' as const, length: 7 } } : undefined;
    const endpoint = values.showArrow ? { distance: values.endpointDistance } : false;
    const crossing = {
      value: 0,
      tick: 'hide' as const,
      label: values.crossingLabel,
      ...(values.crossingLabel === 'corner' ? { corner: values.corner } : {}),
    };

    return (
      <Plot rows={axisCartesianPlaygroundRows} width={380} height={260}>
        <PlotScale dimension="x" type="linear" domain={[-35, 35]} />
        <PlotScale dimension="y" type="linear" domain={[-5, 35]} />
        <PathMark
          encodings={{ order: 'x', position: { x: { field: 'x' }, y: { field: 'y' } } }}
          properties={{ stroke: '#2563eb' }}
        />
        <PlotAxis
          dimension="x"
          placement={{ kind: 'origin', origin: 0, tickSide: 'bottom' }}
          line={arrow ? { arrow } : undefined}
          ticks={{ ...ticks, endpoint }}
          crossing={crossing}
          grid={grid}
          title={{ text: 'x', placement: 'at-end' }}
        />
        <PlotAxis
          dimension="y"
          placement={{ kind: 'origin', origin: 0, tickSide: 'left' }}
          line={arrow ? { arrow } : undefined}
          ticks={{ values: [0, 10, 20, 30], endpoint }}
          crossing={{ value: 0, tick: 'hide', label: 'hide' }}
          title={{ text: 'y', placement: 'at-end', orientation: 'horizontal' }}
        />
      </Plot>
    );
  }

  return (
    <Plot rows={axisCartesianPlaygroundRows} width={380} height={260}>
      <PlotScale dimension="x" type="linear" domain={[-35, 35]} />
      <PlotScale dimension="y" type="linear" domain={[0, 35]} />
      <PathMark
        encodings={{ order: 'x', position: { x: { field: 'x' }, y: { field: 'y' } } }}
        properties={{ stroke: '#2563eb' }}
      />
      <PlotAxis dimension="x" ticks={ticks} grid={grid} title="x" />
      <PlotAxis dimension="y" ticks={{ count: 5 }} title="y" />
    </Plot>
  );
};

/** 渲染笛卡尔坐标轴综合示例 */
export const renderCartesianPlayground = (values: AxisCartesianPlaygroundValues) =>
  values.scene === 'categorical' ? renderCategoricalScene(values) : renderContinuousScene(values);
