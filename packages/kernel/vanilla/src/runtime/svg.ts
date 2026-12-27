import type { Scene } from '@retikz/core';
import { prefersReducedMotion, shouldEnableAnimation } from '@retikz/render';
import { renderToSvgString, SvgOutputMode } from '@retikz/render/svg';

/** 默认资源 id 前缀（确定性）；SSR 使用 output.idPrefix，DOM 挂载使用 idPrefix；同页多实例须指定不同前缀 */
export const DEFAULT_ID_PREFIX = 'r';

/** 已编译场景的 SVG 序列化选项 */
export type RenderToSvgOptions = {
  /** 输出资源、模式与显示尺寸选项 */
  output?: {
    /** SVG 资源 id 前缀；SSR 与客户端挂载应使用同一值 */
    idPrefix?: string;
    /** 根 SVG 的显示宽度；缺省时由场景布局尺寸决定，单轴指定时按纵横比推导另一轴 */
    width?: number;
    /** 根 SVG 的显示高度；缺省时由场景布局尺寸决定，单轴指定时按纵横比推导另一轴 */
    height?: number;
    /**
     * SVG 输出模式；需要客户端水合与增量对账时保持默认 `'hydratable'`，导出离线独立静态文件时可传 `'static'`
     * @default SvgOutputMode.Hydratable
     */
    mode?: SvgOutputMode;
  };
  /** 动画播放或截帧选项 */
  animation?: {
    /** 是否播放动画；`hydratable` 模式下缺省跟随系统减少动态效果偏好，`static` 模式下缺省为 `true` 以保持跨环境确定性 */
    enabled?: boolean;
    /** 静态截帧时刻（毫秒）*/
    snapshotAt?: number;
  };
};

/**
 * 将已编译的 `Scene` 与宿主输出选项交给 SVG 后端序列化为字符串，不启动处理会话
 * @param scene 已编译的场景对象
 * @param options 输出前缀、尺寸、模式与动画/截帧配置
 * @returns 完整的 `<svg>...</svg>` 字符串
 */
export const renderToSvg = (scene: Scene, options: RenderToSvgOptions = {}): string => {
  const output = options.output ?? {};
  const animation = options.animation ?? {};
  const animate =
    animation.enabled !== undefined
      ? animation.enabled
      : animation.snapshotAt !== undefined || output.mode === SvgOutputMode.Static
        ? true
        : shouldEnableAnimation(undefined, prefersReducedMotion());

  return renderToSvgString(scene, {
    idPrefix: output.idPrefix ?? DEFAULT_ID_PREFIX,
    mode: output.mode,
    animate,
    snapshotAt: animation.snapshotAt,
    width: output.width,
    height: output.height,
  });
};
