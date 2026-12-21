import type { IRChild, IRScene } from '@retikz/core';
import {
  BuiltinLayoutAlignmentGuideName,
  CompositeBaseSchema,
  defineComposite,
  LayoutAlignmentGuideDimension,
} from '@retikz/core';
import { literal, number, string } from 'zod';

import { flexLayoutDefinition, gridLayoutDefinition, overlayLayoutDefinition } from '../../src';
import { compileTestResultWithArtifacts } from '../helpers/compilation';

const ArtifactLeafSchema = CompositeBaseSchema.extend({
  namespace: literal('layout-artifact-test'),
  type: literal('leaf'),
  id: string(),
  width: number().nonnegative(),
  height: number().nonnegative(),
  originX: number().default(0),
  originY: number().default(0),
  firstBaseline: number().optional(),
  lastBaseline: number().optional(),
  visualX: number().optional(),
  visualY: number().optional(),
  visualSize: number().nonnegative().optional(),
});

export const ArtifactLeafDefinition = defineComposite({
  namespace: 'layout-artifact-test',
  type: 'leaf',
  schema: ArtifactLeafSchema,
  prepare: node => node,
  layout: (node, context) => {
    const geometry = {
      allocationBounds: {
        x: node.originX,
        y: node.originY,
        width: node.width,
        height: node.height,
      },
      alignmentGuides: [
        ...(node.firstBaseline === undefined
          ? []
          : [
              {
                name: BuiltinLayoutAlignmentGuideName.FirstBaseline,
                dimension: LayoutAlignmentGuideDimension.Y,
                position: node.firstBaseline,
              } as const,
            ]),
        ...(node.lastBaseline === undefined
          ? []
          : [
              {
                name: BuiltinLayoutAlignmentGuideName.LastBaseline,
                dimension: LayoutAlignmentGuideDimension.Y,
                position: node.lastBaseline,
              } as const,
            ]),
      ],
    };
    if (context.kind === 'contribution') {
      const { axis } = context;
      const { width, height } = geometry.allocationBounds;
      return {
        kind: 'contribution',
        contribution: axis === 'x' ? { axis, width } : axis === 'y' ? { axis, height } : { axis, width, height },
      };
    }
    return { kind: 'layout', layout: { ...geometry, outputInput: undefined } };
  },
  compose: (node, _, context) => ({
    children: [
      context.createScope(
        { id: node.id },
        node.visualSize === undefined
          ? []
          : [
              {
                type: 'node',
                id: `${node.id}-visual`,
                position: [node.visualX ?? 0, node.visualY ?? 0],
                layout: { minimumSize: node.visualSize, padding: 0, margin: 0 },
              },
            ],
      ),
    ],
  }),
});

export const leaf = (
  id: string,
  width: number,
  height: number,
  origin: Readonly<{ x: number; y: number }> = { x: 0, y: 0 },
  options: Partial<{
    firstBaseline: number;
    lastBaseline: number;
    visualX: number;
    visualY: number;
    visualSize: number;
  }> = {},
): IRChild => ({
  namespace: 'layout-artifact-test',
  type: 'leaf',
  id,
  width,
  height,
  originX: origin.x,
  originY: origin.y,
  ...options,
});

export const definitions = [
  flexLayoutDefinition,
  gridLayoutDefinition,
  overlayLayoutDefinition,
  ArtifactLeafDefinition,
] as const;

export const compileWithWarnings = (children: IRScene['children']) => {
  const warnings: Array<string> = [];
  const output = compileTestResultWithArtifacts(
    { type: 'scene', version: 1, children },
    { composites: definitions, padding: 0, onWarn: warning => warnings.push(warning.code) },
  );

  return { output, warnings };
};

export const compile = (children: IRScene['children']) => compileWithWarnings(children).output;

export const compositeArtifacts = (output: ReturnType<typeof compile>) => output.artifacts;
