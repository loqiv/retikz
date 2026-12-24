import { PathMark, Plot, PlotAxis, PlotScale, PointMark } from '@retikz/plot-react';
import type { ReactElement } from 'react';

import { continuousValues } from './scale-continuous.data';

/** 图形参数 */
export type ScaleContinuousPreviewValues = {
  scaleType: 'linear' | 'log' | 'sqrt' | 'symlog';
  dataVariant: 'positive' | 'signed';
  base: number;
  constant: number;
  domainPadding: number;
  reverse: boolean;
};

const renderScale = (values: ScaleContinuousPreviewValues): ReactElement => {
  const domainPadding = {
    kind: 'ratio' as const,
    lower: values.domainPadding,
    upper: values.domainPadding,
  };
  if (values.scaleType === 'log') {
    return (
      <PlotScale dimension="y" type="log" base={values.base} domainPadding={domainPadding} reverse={values.reverse} />
    );
  }

  if (values.scaleType === 'sqrt') {
    return <PlotScale dimension="y" type="sqrt" domainPadding={domainPadding} reverse={values.reverse} />;
  }

  if (values.scaleType === 'symlog') {
    return (
      <PlotScale
        dimension="y"
        type="symlog"
        constant={values.constant}
        domainPadding={domainPadding}
        reverse={values.reverse}
      />
    );
  }

  return <PlotScale dimension="y" type="linear" domainPadding={domainPadding} reverse={values.reverse} />;
};

/** 绘制示例图形 */
export const ScaleContinuousPreview = (values: ScaleContinuousPreviewValues) => {
  const yField =
    values.scaleType === 'log' || values.scaleType === 'sqrt' || values.dataVariant === 'positive'
      ? 'positive'
      : 'signed';

  return (
    <Plot rows={continuousValues} width={400} height={260}>
      <PathMark encodings={{ order: 'period', position: { x: { field: 'period' }, y: { field: yField } } }} />
      <PointMark encodings={{ position: { x: { field: 'period' }, y: { field: yField } } }} />
      {renderScale(values)}
      <PlotAxis dimension="x" />
      <PlotAxis dimension="y" grid />
    </Plot>
  );
};
