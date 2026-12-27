import { PathBaseSchema } from '@retikz/core';

/** 线性集合开口边框路径外观 */
export const OpenBorderSchema = PathBaseSchema.omit({
  type: true,
  id: true,
  children: true,
  kind: true,
  kindOptions: true,
})
  .extend({
    style: PathBaseSchema.shape.style
      .unwrap()
      .extend({
        stroke: PathBaseSchema.shape.style
          .unwrap()
          .shape.stroke.default('currentColor')
          .describe('Border stroke color; defaults to currentColor.'),
        strokeWidth: PathBaseSchema.shape.style
          .unwrap()
          .shape.strokeWidth.default(1)
          .describe('Border stroke width in drawing units.'),
        fill: PathBaseSchema.shape.style
          .unwrap()
          .shape.fill.default('none')
          .describe('Optional fill; defaults to none.'),
      })
      .optional(),
  })
  .describe('Non-structural Core path properties of the open border.');
