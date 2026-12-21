import { createFlexLayout, createGridLayout, createOverlayLayout } from '@retikz/layout';
import { flexLayoutDefinition, gridLayoutDefinition, overlayLayoutDefinition } from '@retikz/layout';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../scripts/benchmarks/scenario';
import { containerContext, counters, observeContext, runContainer, observePlacement } from './_context';

const variants = [
  ['F1/single', '单行'],
  ['F2/wrap', '换行'],
  ['F3/fit', '响应叶子·原宽'],
  ['F3/shrink', '响应叶子·收缩'],
  ['G1/explicit', '显式占格'],
  ['G1/auto', '自动占格'],
  ['G2/span', '比例列·跨列响应行高'],
  ['O1/known', '定位·已知双轴'],
  ['O1/intrinsic', '定位·查询高度'],
] as const;
const fixed = (value: number) => ({ kind: 'fixed' as const, value });

for (const count of [16, 128])
  for (const [id, label] of variants) {
    defineBenchmark({ id: id + '/n=' + count, dimensions: ['容器排版', label, String(count)] }, () => {
      const spanning = id === 'G2/span';
      const responsive = spanning || id.startsWith('F3');
      const grid = id.startsWith('G');
      const overlay = id.startsWith('O1');
      const columns = spanning ? 4 : grid || id === 'F2/wrap' ? 8 : count;
      const width = spanning || id === 'F3/shrink' ? 8 : 16;
      const height = spanning || id === 'F3/shrink' ? 16 : 8;
      const gap = grid || overlay || responsive ? 0 : 2;
      const expected = Array.from({ length: count }, (_, index) => ({
        x: (index % columns) * (width + gap),
        y: Math.floor(index / columns) * (height + gap),
        width,
        height,
      }));
      const children = expected.map((_, index) => ({
        key: 'leaf-' + index,
        child: { type: 'scope' as const, children: [] },
      }));
      const size = {
        x: fixed(columns * width + (columns - 1) * gap),
        y: fixed((count / columns) * height + (count / columns - 1) * gap),
      };
      const context = containerContext(count, responsive);
      type Context = typeof context;
      function workload() {
        if (grid) {
          const node = createGridLayout({
            size,
            // G2 每行四项，各跨两个等分轨，整行宽 32，响应叶在 8 宽下高 16。
            columns: Array.from({ length: 8 }, () =>
              spanning ? { kind: 'fraction' as const, factor: 1 } : fixed(width),
            ),
            rows: Array.from({ length: count / columns }, () =>
              spanning ? { kind: 'content' as const, mode: 'natural' as const } : fixed(height),
            ),
            children: children.map((item, i) => ({
              ...item,
              kind: 'grid',
              ...(spanning
                ? { column: { start: (i % columns) * 2, span: 2 }, row: { start: Math.floor(i / columns) } }
                : id === 'G1/explicit'
                  ? { column: { start: i % 8, span: 1 }, row: { start: Math.floor(i / 8), span: 1 } }
                  : {}),
            })),
          });
          return (ctx: Context) => runContainer(gridLayoutDefinition, node, ctx);
        }
        if (overlay) {
          const node = createOverlayLayout({
            size,
            children: children.map((item, i) => ({
              ...item,
              kind: 'overlay',
              placement: {
                kind: 'positioned',
                at: { x: expected[i].x, y: 0 },
                self: 'top-left',
                width,
                ...(id === 'O1/known' ? { height } : {}),
              },
            })),
          });
          return (ctx: Context) => runContainer(overlayLayoutDefinition, node, ctx);
        }
        const node = createFlexLayout({
          size,
          direction: 'row',
          wrap: id === 'F2/wrap' ? 'wrap' : 'nowrap',
          gap,
          alignItems: 'start',
          alignContent: 'start',
          children: children.map(item => ({
            ...item,
            kind: 'flex',
            ...(responsive ? {} : { basis: width, shrink: 0 }),
          })),
        });
        return (ctx: Context) => runContainer(flexLayoutDefinition, node, ctx);
      }
      const compile = workload();
      const observations = counters();
      const observed = {
        ...observeContext(context, observations),
        placeChild: observePlacement(context, observations).placeChild,
      };
      compile(observed);
      expect(observations.place).toBe(count);
      const expectedBounds = { x: 0, y: 0, width: size.x.value, height: size.y.value };
      // 计时路径遵循默认 shouldCaptureArtifacts=false；逐项定位和行信息在计时外显式开启产物收集核验
      const diagnostic = compile({ ...context, shouldCaptureArtifacts: true });
      expect(diagnostic.allocationBounds).toEqual(expectedBounds);
      expect(diagnostic.artifact?.items.map(item => item.allocationBounds)).toEqual(expected);
      expect(diagnostic.artifact?.items.map(item => item.key)).toEqual(children.map(item => item.key));
      if (spanning) {
        expect(observations.measure).toBeGreaterThan(0);
        if (diagnostic.artifact?.kind !== 'grid') throw Error('缺少 Grid 产物');
        expect(diagnostic.artifact.columns.map(column => column.size)).toEqual(Array(8).fill(4));
        expect(diagnostic.artifact.rows.map(row => row.size)).toEqual(Array(count / columns).fill(height));
      }
      if (diagnostic.artifact && 'lines' in diagnostic.artifact)
        expect(diagnostic.artifact.lines).toHaveLength(count / columns);
      return {
        observations,
        run: () => compile(context),
        verify: result => {
          expect(result.artifact).toBeUndefined();
          expect(result.allocationBounds).toEqual(expectedBounds);
          expect(result.children).toHaveLength(1);
          expect(result.placements?.map(item => item.environment?.transforms)).toEqual(
            expected.map(({ x, y }) => [{ kind: 'translate', x, y }]),
          );
        },
      };
    });
  }
