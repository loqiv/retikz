import type { Position } from '@retikz/math';
import { Draw, Layout } from '@retikz/react';
import { Ribbon } from '@retikz/standard-react/ribbon';
import { Circle } from '@retikz/standard-react/shape';
import type { IRRibbonCap } from '@retikz/standard/ribbon';

import type { RibbonAlignValues } from './ribbon-align.controls';

const LINE_START: Position = [76, 102];
const LINE_END: Position = [332, 102];

const CURVE_START: Position = [76, 76];
const CURVE_END: Position = [332, 132];
const CURVE_HANDLE = Math.hypot(CURVE_END[0] - CURVE_START[0], CURVE_END[1] - CURVE_START[1]) * 0.5;

const buildEndCap = (values: RibbonAlignValues): IRRibbonCap => {
  if (values.endCap === 'arrow') {
    return {
      kind: 'arrow',
      length: 22,
      wing: Math.max(values.width + 14, 32),
      tip: values.arrowTip,
    };
  }
  return values.endCap;
};

/** 渲染 Ribbon 路径对齐（center / left / right）与首尾端帽交互示例 */
export const renderRibbonAlign = (values: RibbonAlignValues) => {
  const isCurve = values.curve === 's-curve';
  const startPos = isCurve ? CURVE_START : LINE_START;
  const endPos = isCurve ? CURVE_END : LINE_END;

  return (
    <Layout viewBox={{ x: 0, y: 0, width: 420, height: 204 }}>
      <Ribbon
        start={{ position: startPos, cap: values.startCap }}
        end={{ position: endPos, cap: buildEndCap(values) }}
        curve={values.curve}
        width={values.width}
        align={values.align}
        style={{ fill: '#3b82f6', opacity: { fill: 0.42 }, stroke: '#1d4ed8', strokeWidth: 1.5 }}
      />

      {/* 固定骨架参考虚线与起止端点，观察 align 如何相对同一条骨架线移动带体与端帽 */}
      <Draw
        way={
          isCurve
            ? [
                CURVE_START,
                {
                  cubic: [
                    [CURVE_START[0] + CURVE_HANDLE, CURVE_START[1]],
                    [CURVE_END[0] - CURVE_HANDLE, CURVE_END[1]],
                  ],
                },
                CURVE_END,
              ]
            : [
                [LINE_START[0] - 20, LINE_START[1]],
                [LINE_END[0] + 28, LINE_END[1]],
              ]
        }
        style={{ stroke: 'gray', opacity: { stroke: 0.7 }, dashPattern: [1, 4], lineCap: 'round' }}
      />
      <Circle center={startPos} radius={3.5} style={{ fill: '#1d4ed8', stroke: '#ffffff', strokeWidth: 1.5 }} />
      <Circle center={endPos} radius={3.5} style={{ fill: '#1d4ed8', stroke: '#ffffff', strokeWidth: 1.5 }} />
    </Layout>
  );
};
