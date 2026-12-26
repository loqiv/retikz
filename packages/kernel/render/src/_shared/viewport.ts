import type { BoundsRect } from '@retikz/math';

/** 视口 meet-fit 拟合结果（等比缩放并居中对齐） */
type ViewportMeetFit = Readonly<{
  /** 场景单位到视口 CSS 像素的等比缩放因子 */
  scale: number;
  /** 居中后场景原点相对视口左上角的水平留白偏移 */
  offsetX: number;
  /** 居中后场景原点相对视口左上角的垂直留白偏移 */
  offsetY: number;
}>;

/**
 * 计算输出元素的最终显示宽高；只传宽或高时按场景固有宽高比推导另一轴
 * @description 两个维度都省略时直接使用场景布局宽高；布局宽或高不大于 `0` 时按 `1` 兜底，避免除零
 * @param layout 场景逻辑布局宽高
 * @param width 可选目标显示宽度
 * @param height 可选目标显示高度
 * @returns 补齐后的显示宽高
 */
export const calculateDisplaySize = (
  layout: Readonly<{ width: number; height: number }>,
  width?: number,
  height?: number,
): { width: number; height: number } => {
  const intrinsicWidth = layout.width > 0 ? layout.width : 1;
  const intrinsicHeight = layout.height > 0 ? layout.height : 1;
  return {
    width: width ?? (height === undefined ? intrinsicWidth : (height * intrinsicWidth) / intrinsicHeight),
    height: height ?? (width === undefined ? intrinsicHeight : (width * intrinsicHeight) / intrinsicWidth),
  };
};

/** Canvas 宿主没有提供有效像素比时按 1:1 绘制 */
export const getCanvasPixelRatio = (ratio: number | undefined): number =>
  ratio !== undefined && Number.isFinite(ratio) && ratio > 0 ? ratio : 1;

/** 计算场景布局在目标视口尺寸中按 `xMidYMid meet` 居中适配的缩放比与留白偏移 */
export const calculateMeetFit = (
  layout: BoundsRect,
  viewportWidth: number,
  viewportHeight: number,
): ViewportMeetFit => {
  const scale = Math.min(viewportWidth / layout.width, viewportHeight / layout.height);
  return {
    scale,
    offsetX: (viewportWidth - layout.width * scale) / 2,
    offsetY: (viewportHeight - layout.height * scale) / 2,
  };
};
