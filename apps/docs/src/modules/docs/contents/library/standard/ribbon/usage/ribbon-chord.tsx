import { Layout } from '@retikz/react';
import { Ribbon } from '@retikz/standard-react/ribbon';
import { Sector } from '@retikz/standard-react/shape';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { ribbonChordI18n } from './ribbon-chord.i18n';

export type RibbonChordProps = { lang?: Lang };

const CX = 150;
const CY = 110;
const R = 76;

const onCircle = (deg: number): [number, number] => {
  const rad = (deg * Math.PI) / 180;
  return [CX + R * Math.cos(rad), CY + R * Math.sin(rad)];
};

const innerArcCap = { kind: 'arc' as const, center: [CX, CY] as [number, number], side: 'inner' as const };

/** 双圆心圆弧断面与 chord 解析和弦流带，配合外部 Sector 扇环组成和弦图 */
const RibbonChord: FC<RibbonChordProps> = ({ lang = 'zh' }) => {
  const t = ribbonChordI18n[lang];

  return (
    <Layout viewBox={{ x: 0, y: 0, width: 300, height: 220 }}>
      {/* 外环扇区 */}
      <Sector
        center={[CX, CY]}
        radius={R + 10}
        innerRadius={R + 2}
        startAngle={-36}
        endAngle={28}
        style={{ fill: '#3b82f6', stroke: 'none' }}
      />
      <Sector
        center={[CX, CY]}
        radius={R + 10}
        innerRadius={R + 2}
        startAngle={48}
        endAngle={124}
        style={{ fill: '#10b981', stroke: 'none' }}
      />
      <Sector
        center={[CX, CY]}
        radius={R + 10}
        innerRadius={R + 2}
        startAngle={144}
        endAngle={214}
        style={{ fill: '#f59e0b', stroke: 'none' }}
      />
      <Sector
        center={[CX, CY]}
        radius={R + 10}
        innerRadius={R + 2}
        startAngle={234}
        endAngle={304}
        style={{ fill: '#ec4899', stroke: 'none' }}
      />

      {/* 和弦流带：省略 focus 时自动从两端共用圆心 [CX, CY] 推断，生成精确 4 命令轮廓 */}
      <Ribbon
        start={{ position: onCircle(-16), width: 26, cap: innerArcCap }}
        end={{ position: onCircle(164), width: 18, cap: innerArcCap }}
        curve="chord"
        label={[
          { text: t.east, position: 'start', rotate: 'radial', distance: 16, font: { size: 11 } },
          { text: t.north, position: 'end', rotate: 'radial', distance: 16, font: { size: 11 } },
        ]}
        style={{ fill: '#3b82f6', opacity: { fill: 0.48 } }}
      />
      <Ribbon
        start={{ position: onCircle(10), width: 16, cap: innerArcCap }}
        end={{ position: onCircle(86), width: 22, cap: innerArcCap }}
        curve="chord"
        label={{ text: t.south, position: 'end', rotate: 'radial', distance: 16, font: { size: 11 } }}
        style={{ fill: '#10b981', opacity: { fill: 0.48 } }}
      />
      <Ribbon
        start={{ position: onCircle(194), width: 18, cap: innerArcCap }}
        end={{ position: onCircle(268), width: 24, cap: innerArcCap }}
        curve="chord"
        label={{ text: t.west, position: 'end', rotate: 'radial', distance: 16, font: { size: 11 } }}
        style={{ fill: '#ec4899', opacity: { fill: 0.45 } }}
      />
    </Layout>
  );
};

export default RibbonChord;
