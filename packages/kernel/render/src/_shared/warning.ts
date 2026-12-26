/** 渲染后端标识 */
export type RenderWarningBackend = 'svg' | 'canvas';

/** 渲染降级告警所涉及的功能类别 */
export type RenderWarningFeature = 'paint' | 'clip' | 'animation';

/** SVG 与 Canvas 共享的统一渲染降级告警契约 */
export type RenderWarning = Readonly<{
  /** 产生告警的渲染后端 */
  backend: RenderWarningBackend;
  /** 降级涉及的功能类别 */
  feature: RenderWarningFeature;
  /** 面向调用方与诊断系统的描述消息 */
  message: string;
}>;
