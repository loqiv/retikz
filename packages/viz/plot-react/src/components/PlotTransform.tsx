import type { IRDataTransformDeclaration } from '@retikz/data';
import type { FC } from 'react';

import { PlotDisplayName } from '../display-name';

/** PlotTransform 组件的 React 作者属性 */
export type PlotTransformProps = IRDataTransformDeclaration;

/** 通用数据变换声明组件 */
export const PlotTransform: FC<PlotTransformProps> = () => null;
PlotTransform.displayName = PlotDisplayName.PlotTransform;
