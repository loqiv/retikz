import type { CssColorValue } from '@retikz/core';
import { LinkMark, Plot, PlotAxis, PlotLinkStep, PlotScale, PointMark } from '@retikz/plot-react';

import { coordinate1DCompositionOperation } from './coordinate-1d-composition.controls';
import { coordinate1DCompositionRows } from './coordinate-1d-composition.zh.data';

/** 图形参数 */
export type Coordinate1dCompositionPreviewValues = {
  routing: 'bend' | 'line' | 'orthogonal';
  orthogonalVia: '-|' | '|-';
  bendDirection: 'left' | 'right';
  bendAngle: number;
  sourcePointSize: number;
  sourceLabelVisible: boolean;
  sourceLabelDistance: number;
  sourceLabelSize: number;
  sourceLabelRotate: number;
  targetPointSize: number;
  targetLabelVisible: boolean;
  targetLabelSize: number;
  relationOpacity: number;
  relationStrokeWidth: number;
  axisVisible: boolean;
  axisStroke: CssColorValue;
  axisStrokeWidth: number;
};

/** 绘制示例图形 */
export const Coordinate1dCompositionPreview = (values: Coordinate1dCompositionPreviewValues) => (
  <Plot rows={coordinate1DCompositionRows} coordinate="cartesian1D" width={560} height={250}>
    <PlotScale dimension="x" type="linear" domain={[0, 12.5]} />
    <PointMark
      id="thing"
      anchorId={{ field: 'thingId', prefix: 'thing' }}
      encodings={{
        fill: 'relationColor',
        ...(values.sourceLabelVisible ? { label: { text: 'thingLabel' } } : {}),
        position: { x: { field: 'thingX' } },
      }}
      properties={{
        stroke: '#ffffff',
        strokeWidth: 1.5,
        size: values.sourcePointSize,
        label: values.sourceLabelVisible
          ? {
              position: 'top',
              distance: values.sourceLabelDistance,
              textColor: '#475569',
              font: {
                size: values.sourceLabelSize,
                weight: 'bold',
              },
              rotate: values.sourceLabelRotate,
            }
          : undefined,
        zIndex: 2,
      }}
    />
    <PointMark
      id="practice"
      anchorId={{ field: 'practiceId', prefix: 'practice' }}
      transforms={[{ operation: coordinate1DCompositionOperation }]}
      encodings={{
        text: 'practiceGlyph',
        textColor: 'relationColor',
        position: { x: { field: 'practiceX' } },
      }}
      properties={{
        font: {
          size: values.targetPointSize,
          weight: 'bold',
        },
        dy: 72,
        zIndex: 2,
      }}
    />
    {values.targetLabelVisible ? (
      <PointMark
        transforms={[{ operation: coordinate1DCompositionOperation }]}
        encodings={{ text: 'practiceLabel', position: { x: { field: 'practiceX' } } }}
        properties={{
          textColor: '#334155',
          font: {
            size: values.targetLabelSize,
            weight: 'bold',
          },
          dy: 100,
          zIndex: 2,
        }}
      />
    ) : null}
    <LinkMark
      encodings={{ color: 'relationColor' }}
      properties={{
        strokeWidth: values.relationStrokeWidth,
        zIndex: 1,
        opacity: { overall: values.relationOpacity },
      }}
    >
      <PlotLinkStep kind="move" to={{ mark: 'thing', key: { field: 'thingId' } }} />
      {values.routing === 'line' ? (
        <PlotLinkStep kind="line" to={{ mark: 'practice', key: { field: 'practiceId' } }} />
      ) : values.routing === 'orthogonal' ? (
        <PlotLinkStep kind="fold" via={values.orthogonalVia} to={{ mark: 'practice', key: { field: 'practiceId' } }} />
      ) : (
        <PlotLinkStep
          kind="bend"
          to={{ mark: 'practice', key: { field: 'practiceId' } }}
          bendDirection={values.bendDirection}
          bendAngle={values.bendAngle}
        />
      )}
    </LinkMark>
    {values.axisVisible ? (
      <PlotAxis
        dimension="x"
        line={{
          stroke: values.axisStroke,
          strokeWidth: values.axisStrokeWidth,
        }}
      />
    ) : null}
  </Plot>
);
