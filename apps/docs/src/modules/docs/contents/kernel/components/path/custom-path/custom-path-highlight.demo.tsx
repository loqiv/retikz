import type { PathLayoutPart, ScenePrimitive } from '@retikz/core';
import { definePath, PathBaseSchema } from '@retikz/core';
import { Layout, Node, Path, Step } from '@retikz/react';
import type { FC } from 'react';
import { z } from 'zod';

const HighlightOptionsSchema = z.strictObject({
  stroke: z.string().min(1),
  strokeWidth: z.number().positive().optional(),
});

const HighlightPathSchema = PathBaseSchema.extend({
  kind: z.literal('highlight'),
  kindOptions: HighlightOptionsSchema,
});

type HighlightPath = z.infer<typeof HighlightPathSchema>;

const highlight = definePath<HighlightPath, PathLayoutPart<'stroke'>>({
  name: 'highlight',
  schema: HighlightPathSchema,
  layout: context => {
    const part = context.layoutStroke();
    return part ? { boundsPoints: part.boundsPoints, outputInput: part } : null;
  },
  emit: (context, part) => {
    const { kindOptions } = context.path;
    return context.emitPart(part).flatMap<ScenePrimitive>(primitive =>
      primitive.type === 'path'
        ? [
            {
              ...primitive,
              stroke: kindOptions.stroke,
              strokeWidth: kindOptions.strokeWidth ?? context.appearance.strokeWidth ?? 10,
              lineCap: 'round',
              lineJoin: 'round',
            },
            { ...primitive, stroke: '#0f766e', strokeWidth: 1.5 },
          ]
        : [primitive],
    );
  },
});

const Demo: FC = () => (
  <Layout compile={{ paths: [highlight] }}>
    <Path kind="highlight" kindOptions={{ stroke: '#facc15', strokeWidth: 14 }} zIndex={-1}>
      <Step kind="move" to="api" />
      <Step kind="line" to="core" />
      <Step kind="line" to="render" />
    </Path>
    <Node id="api" position={[0, 0]} shape="rectangle" style={{ fill: 'white' }}>
      API
    </Node>
    <Node id="core" position={[120, 0]} shape="rectangle" style={{ fill: 'white' }}>
      Core
    </Node>
    <Node id="render" position={[240, 0]} shape="rectangle" style={{ fill: 'white' }}>
      Render
    </Node>
  </Layout>
);

export default Demo;
