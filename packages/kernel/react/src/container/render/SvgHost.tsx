import type { FC, Ref } from 'react';
import { useState } from 'react';

import type { LayoutProps } from '../Layout';

/** SVG 根元素的尺寸、样式与引用 */
export type SvgHostProps = Pick<LayoutProps, 'width' | 'height' | 'className' | 'style'> & {
  svgRef: Ref<SVGSVGElement>;
};

/** 服务端输出首帧 SVG 尺寸；挂载后尺寸与子节点由 SVG renderer 原子管理 */
export const SvgHost: FC<SvgHostProps> = props => {
  const { svgRef, width, height, className, style } = props;
  // 宽高属性只提供服务端与首帧初值，后续更新由 renderer 事务管理
  const [seed] = useState(() => ({
    ...(width === undefined ? {} : { width }),
    ...(height === undefined ? {} : { height }),
  }));
  return <svg ref={svgRef} {...seed} className={className} style={style} />;
};
