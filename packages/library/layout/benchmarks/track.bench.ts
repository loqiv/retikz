import { trackLayoutDefinition, createTrackLayout } from '@retikz/layout';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../scripts/benchmarks/scenario';
import { containerContext, counters, observeContext, runContainer, observePlacement } from './_context';

for (const count of [16, 128])
  for (const trackScope of ['uniform', 'per-line'] as const) {
    defineBenchmark(
      { id: 'track/' + trackScope + '/n=' + count, dimensions: ['容器排版', '双槽折列 ' + trackScope, String(count)] },
      () => {
        const leaf = { type: 'scope' as const, children: [] };
        const node = createTrackLayout({
          trackScope,
          direction: 'vertical',
          wrap: 'wrap',
          size: { y: { kind: 'fixed', value: 64 } },
          tracks: [
            { kind: 'content', mode: 'natural' },
            { kind: 'fixed', value: 16 },
          ],
          slotGap: 2,
          children: Array.from({ length: count }, (_, i) => ({
            kind: 'track',
            key: 'row-' + i,
            slots: [leaf, { child: leaf, justify: 'center' }],
          })),
        });
        // 每八项折一列；首槽自然宽逐列交替，次槽宽12，在固定16中居中。
        const widths = Array.from({ length: count }, (_, i) => [Math.floor(i / 8) % 2 === 0 ? 12 : 20, 12] as const);
        const context = containerContext(count, false, widths);
        let totalWidth = 0;
        const tracks = Array.from({ length: count / 8 }, (_, line) => {
          const size = trackScope === 'uniform' ? 20 : widths[line * 8][0];
          const start = totalWidth;
          totalWidth += size + 18;
          return [
            { start, size },
            { start: start + size + 2, size: 16 },
          ];
        });
        const observations = counters();
        const diagnostic = runContainer(trackLayoutDefinition, node, {
          ...context,
          shouldCaptureArtifacts: true,
        });
        if (!('artifact' in diagnostic) || !diagnostic.artifact) throw Error('缺少 Track 产物');
        expect(diagnostic.artifact.lines.map(line => line.tracks)).toEqual(tracks);
        const expected = widths.map((row, i) =>
          row.map((width, j) => ({
            x: tracks[Math.floor(i / 8)][j].start + (j === 1 ? 2 : 0),
            y: (i % 8) * 8,
            width,
            height: 8,
          })),
        );
        expect(diagnostic.artifact.items.map(item => item.slots.map(slot => slot?.allocationBounds))).toEqual(expected);
        const probe = runContainer(trackLayoutDefinition, node, {
          ...observeContext(context, observations),
          placeChild: observePlacement(context, observations).placeChild,
        });
        expect(probe).not.toHaveProperty('artifact');
        expect(probe).toMatchObject({
          children: [expect.anything()],
          allocationBounds: { width: totalWidth, height: 64 },
        });
        expect(observations.place).toBe(count * 2);
        return {
          observations,
          run: () => runContainer(trackLayoutDefinition, node, context),
          verify: output => {
            expect(output).toEqual(probe);
            expect(output.placements?.map(item => item.environment?.transforms)).toEqual(
              expected.flat().map(({ x, y }) => [{ kind: 'translate', x, y }]),
            );
          },
        };
      },
    );
  }
