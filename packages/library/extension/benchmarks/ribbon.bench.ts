import type { IRPosition, PathCommand } from '@retikz/core';
import { ribbonPathDefinition } from '@retikz/extension';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../scripts/benchmarks/scenario';

type Context = Parameters<typeof ribbonPathDefinition.layout>[0];

const unexpected = (): never => {
  throw new Error('当前 Ribbon 场景不包含描边或标签');
};

const createRibbonRun = (path: Context['path'], materializePath: Context['materializePath']) => {
  const context: Context = {
    path,
    strokeGeometry: {
      strokeWidth: 1,
      isStrokeEnabled: false,
      lineCap: 'butt',
      lineJoin: 'miter',
      dashPattern: [],
      dashOffset: 0,
    },
    round: value => value,
    materializePath,
    layoutStroke: unexpected,
    resolveHostLabel: unexpected,
    layoutHostLabels: unexpected,
    layoutBoundaryLabels: unexpected,
  };

  return () => runRibbon(context);
};

const runRibbon = (context: Context) => {
  const result = ribbonPathDefinition.layout(context);
  return (
    result && {
      boundsPoints: result.boundsPoints,
      primitives: ribbonPathDefinition.emit(
        {
          path: context.path,
          round: context.round,
          appearance: { isStrokeEnabled: false },
          emitPart: unexpected,
        },
        result.outputInput,
      ),
    }
  );
};

const verifyOutline = (result: ReturnType<typeof runRibbon>, length: number) => {
  if (!result) throw new Error('Ribbon 缺少布局结果');
  const primitives = Array.from(result.primitives);
  expect(primitives).toHaveLength(1);
  const [path] = primitives;
  if (path.type !== 'path') throw new Error('Ribbon 应产生路径');
  expect(path.commands.at(-1)).toEqual({ kind: 'close' });
  const points = Array.from(result.boundsPoints);
  expect(points.length).toBeGreaterThanOrEqual(4);
  expect(points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  expect(Math.min(...xs)).toBeLessThanOrEqual(0);
  expect(Math.max(...xs)).toBeGreaterThanOrEqual(length);
  expect(Math.min(...ys)).toBeLessThanOrEqual(-1);
  expect(Math.max(...ys)).toBeGreaterThanOrEqual(1);
  return { commands: path.commands, points };
};

const cases = [
  { id: 'ribbon/line/1', kind: 'line', segments: 1, samples: 2 },
  { id: 'ribbon/quad/1', kind: 'quad', segments: 1, samples: 32 },
  { id: 'ribbon/quad/1/samples/128', kind: 'quad', segments: 1, samples: 128 },
  { id: 'ribbon/quad/8', kind: 'quad', segments: 8, samples: 32 },
] as const;

for (const { id, kind, segments, samples } of cases) {
  defineBenchmark(
    {
      id,
      dimensions: ['Ribbon', kind === 'line' ? '直线' : '二次曲线', segments + ' 段 / ' + samples + ' 采样点'],
    },
    () => {
      const origin: IRPosition = [0, 0];
      const commands: Array<PathCommand> = [{ kind: 'move', to: origin }];
      const children: NonNullable<Context['path']['children']> = [{ type: 'step', kind: 'move', to: origin }];
      for (let i = 0; i < segments; i++) {
        const to: IRPosition = [(i + 1) * 16, 0];
        const control: IRPosition = [i * 16 + 8, i % 2 === 0 ? 6 : -6];
        if (kind === 'line') {
          commands.push({ kind: 'line', to });
          children.push({ type: 'step', kind: 'line', to });
        } else {
          commands.push({ kind: 'quad', control, to });
          children.push({ type: 'step', kind: 'curve', control, to });
        }
      }
      const parsed = ribbonPathDefinition.schema.parse({
        type: 'path',
        kind: 'ribbon',
        children,
        kindOptions: {
          width: { kind: 'fixed', value: 4 },
          sampling: { kind: 'fixed', samples },
        },
      });
      if (parsed.kindOptions.mode !== 'centerline') throw new Error('Expected centerline');

      const observations = { segments, samples, outlineCommands: 0 };
      return {
        observations,
        run: createRibbonRun(
          { type: 'path', kind: 'ribbon', kindOptions: parsed.kindOptions, children },
          () => commands,
        ),
        verify: result => {
          const outline = verifyOutline(result, 16 * segments);
          observations.outlineCommands = outline.commands.length;
          // 各段交界不与均匀采样重合，两侧轮廓均须经过所有交界点。
          expect(outline.commands).toHaveLength(2 * (samples + segments - 1) + 1);
          expect(outline.commands.some(cmd => cmd.kind === 'cubic')).toBe(kind === 'quad');
        },
      };
    },
  );
}

defineBenchmark({ id: 'ribbon/boundary/lines', dimensions: ['Ribbon', '双边界', '上下各 1 段'] }, () => {
  const edge = (y: number) => [
    { type: 'step', kind: 'move', to: [0, y] },
    { type: 'step', kind: 'line', to: [16, y] },
  ];
  const path = ribbonPathDefinition.schema.parse({
    type: 'path',
    kind: 'ribbon',
    kindOptions: { mode: 'boundary', upper: edge(2), lower: edge(-2) },
  });
  const { kindOptions } = path;
  if (kindOptions.mode !== 'boundary') throw new Error('Expected boundary');
  const upper: Array<PathCommand> = [
    { kind: 'move', to: [0, 2] },
    { kind: 'line', to: [16, 2] },
  ];
  const lower: Array<PathCommand> = [
    { kind: 'move', to: [0, -2] },
    { kind: 'line', to: [16, -2] },
  ];
  return {
    run: createRibbonRun({ type: 'path', kind: 'ribbon', kindOptions }, input => {
      if (input?.children === kindOptions.upper) return upper;
      if (input?.children === kindOptions.lower) return lower;
      throw new Error('未请求已配置的边界路径');
    }),
    verify: result => {
      const { commands, points } = verifyOutline(result, 16);
      expect(commands).toEqual([
        ...upper,
        { kind: 'line', to: [16, -2] },
        { kind: 'line', to: [0, -2] },
        { kind: 'close' },
      ]);
      expect(points).toEqual(
        expect.arrayContaining([
          [0, 2],
          [16, 2],
          [16, -2],
          [0, -2],
        ]),
      );
    },
  };
});
