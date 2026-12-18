/** 仅验证正式输出的测试组件没有自己的占位。 */
export const emptyFixtureLayout = () => ({
  kind: 'layout' as const,
  layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
});
