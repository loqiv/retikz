import { LayoutArtifactRectSchema } from '@retikz/layout';
import { strictObject } from 'zod';

/** 外框和区域的分配与可见边界，坐标系由具体图类型指定 */
export const createDiagramArtifactBoundsSchema = (drawing: string) =>
  strictObject({
    allocationBounds: LayoutArtifactRectSchema.describe(`Final allocation rectangle in ${drawing}-local coordinates.`),
    visualBounds: LayoutArtifactRectSchema.describe(`Conservative visual rectangle in ${drawing}-local coordinates.`),
  });
