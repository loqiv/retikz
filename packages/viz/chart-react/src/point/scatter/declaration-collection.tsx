import type { ReactNode } from 'react';

import type { CollectedTypedChartDeclarations } from '../../_authoring';
import { collectTypedChartDeclarations } from '../../_authoring';
import type { ScatterEncodingsProps } from './ScatterEncodings';
import { ScatterEncodings } from './ScatterEncodings';
import type { ScatterChartMark, ScatterMarkProps } from './ScatterMark';
import { ScatterMark } from './ScatterMark';
import type { ScatterPropertiesProps } from './ScatterProperties';
import { ScatterProperties } from './ScatterProperties';

/** ScatterChart direct-child declarations 的完整收集结果 */
type CollectedScatterChartDeclarations = CollectedTypedChartDeclarations<
  ScatterEncodingsProps,
  ScatterPropertiesProps,
  ScatterChartMark
>;

/** 收集 `<ScatterChart>` 的公共子声明与散点图专属的 encodings、properties、mark 声明 */
export const collectScatterChartDeclarations = (children: ReactNode): CollectedScatterChartDeclarations =>
  collectTypedChartDeclarations(children, {
    encodingsComponent: ScatterEncodings,
    encodingsName: 'ScatterEncodings',
    propertiesComponent: ScatterProperties,
    propertiesName: 'ScatterProperties',
    markComponent: ScatterMark,
    createMark: (props: ScatterMarkProps): ScatterChartMark => ({ ...props, kind: 'scatter' }),
  });
