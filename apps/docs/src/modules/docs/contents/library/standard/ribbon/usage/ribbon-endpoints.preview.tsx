import type { Position } from '@retikz/math';
import { Draw, Layout, Node } from '@retikz/react';
import { Ribbon } from '@retikz/standard-react/ribbon';
import { Circle } from '@retikz/standard-react/shape';

import type { Lang } from '@/i18n';

import type { RibbonEndpointsValues } from './ribbon-endpoints.controls';
import { ribbonEndpointsI18n } from './ribbon-endpoints.i18n';

const START_AT: Position = [64, 144];
const END_X = 356;

const resolveStartDirection = (value: RibbonEndpointsValues['startDirection']) => (value === 'angle-60' ? 60 : value);

const resolveEndDirection = (value: RibbonEndpointsValues['endDirection']) => (value === 'angle-120' ? 120 : value);

const resolveStartTangent = (value: RibbonEndpointsValues['startTangent']): Position | undefined => {
  switch (value) {
    case 'up':
      return [1, -0.8];
    case 'down':
      return [1, 0.8];
    default:
      return undefined;
  }
};

/** 渲染 Ribbon 位置、端点方向、切向与可选中间经由点的交互示例 */
export const renderRibbonEndpoints = (values: RibbonEndpointsValues, lang: Lang = 'zh') => {
  const t = ribbonEndpointsI18n[lang];
  const endAt: Position = [END_X, values.endY];
  const viaAt: Position = [values.viaX, values.viaY];
  const guideWay: Array<Position> = values.enableVia ? [START_AT, viaAt, endAt] : [START_AT, endAt];

  return (
    <Layout viewBox={{ x: 0, y: 0, width: 420, height: 224 }}>
      {/* 关键点辅助折线，直观看清 start / via / end 相对位置 */}
      <Draw
        way={guideWay}
        style={{ stroke: 'gray', opacity: { stroke: 0.55 }, dashPattern: [1, 4], lineCap: 'round' }}
      />

      <Ribbon
        start={{
          position: START_AT,
          width: 24,
          direction: resolveStartDirection(values.startDirection),
          tangent: resolveStartTangent(values.startTangent),
        }}
        via={values.enableVia ? [{ position: viaAt, curve: values.viaCurve }] : undefined}
        end={{
          position: endAt,
          width: 18,
          direction: resolveEndDirection(values.endDirection),
        }}
        style={{ fill: '#3b82f6', opacity: { fill: 0.42 }, stroke: '#1d4ed8', strokeWidth: 1.5 }}
      />

      {/* 关键点标记与名称 */}
      <Circle center={START_AT} radius={3.5} style={{ fill: '#1d4ed8', stroke: '#ffffff', strokeWidth: 1.5 }} />
      <Node
        position={[START_AT[0], START_AT[1] + 28]}
        text={t.markerStart}
        style={{ fill: 'none', stroke: 'none', font: { size: 11 } }}
      />

      {values.enableVia && (
        <>
          <Circle center={viaAt} radius={3.5} style={{ fill: '#1d4ed8', stroke: '#ffffff', strokeWidth: 1.5 }} />
          <Node
            position={[viaAt[0], viaAt[1] - 24]}
            text={t.markerVia}
            style={{ fill: 'none', stroke: 'none', font: { size: 11 } }}
          />
        </>
      )}

      <Circle center={endAt} radius={3.5} style={{ fill: '#1d4ed8', stroke: '#ffffff', strokeWidth: 1.5 }} />
      <Node
        position={[endAt[0], endAt[1] + 28]}
        text={t.markerEnd}
        style={{ fill: 'none', stroke: 'none', font: { size: 11 } }}
      />
    </Layout>
  );
};
