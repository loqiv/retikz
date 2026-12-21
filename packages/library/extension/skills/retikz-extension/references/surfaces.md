# Windows and textures

[Two clipped patterns and a spinning star](../examples/windows.json) combine a cutout and a curved mask. Clipping hides parts of children; a pattern paints an area. For a patterned silhouette just set the shape and fill, without a clip.

## Clip a scope

Put `{"kind":"ellipse","params":{"cx":40,"cy":30,"rx":35,"ry":18}}` in `scope.clip`. Use scope-local coordinates. Query `retikz schema extension ellipse-clip` for the whole object. Each extension kind has its own `<kind>-clip` query; Core supplies `rect` with x, y, width and height.

- `circle` needs cx, cy, r; `ellipse` needs cx, cy, rx, ry. Radii are positive.
- `polygon` needs `points`, at least three [x,y] vertices in order.
- `path` needs nonempty `commands`, **not** SVG path text or Core steps. Start a contour with `{"kind":"move","to":[0,0]}`. Use `line` with `to`, `quad` with `control,to` or `cubic` with `control1,control2,to`. For `arc` give `center,radius,startAngle,endAngle`; for `ellipseArc` replace radius with `radiusX,radiusY` and optionally set `rotation`. Use degrees and positive radii; set `counterClockwise` for reverse sweep. Finish with `{"kind":"close"}`. Query `retikz schema extension path-clip-command --depth 0`.
- `compound` needs nonempty `children` containing complete clip objects resolved by the same registry. For a hole put a smaller contour inside a larger one. Both `compound` and `path` accept `params.fillRule`: `evenodd` toggles coverage on each crossing, `nonzero` (default) uses winding. Circle, ellipse and polygon use nonzero and do not accept a fillRule field. Compound contours share the rule; nest clipped scopes instead for intersection.

## Fill with a repeat

Use `"style":{"fill":{"kind":"pattern","shape":"staggeredDots","size":12,"radius":2,"color":"#16425b","background":"#e5f6f6"}}`. Query `retikz schema core node --path style.fill --depth 0` for shared paint fields. Pattern names select motifs, not separate parameter schemas. Put fields directly on the paint. `size` controls repeat spacing, `rotation` the tile angle, `background` paints underneath. Choose paint by motif, not by the surrounding node style:

- **Filled**: `checkerboard`, `staggeredDots` and `stars` use `fill` or fall back to `color`. Add `stroke` explicitly for outlines; `strokeWidth` alone has no effect. Stars also accept `fillRule`.
- **Stroke only**: `bricks`, `honeycomb`, `waves`, `chevron`, `triangles` and `crosses` ignore `fill`. Use `stroke` or `color` for the lines (default `strokeWidth` 1), `background` for the ground.

Default size is 8 for checkerboard and bricks, 12 for stars, honeycomb and waves, 10 for the rest.

| Choose              | Result                                                                                               |
| ------------------- | ---------------------------------------------------------------------------------------------------- |
| `checkerboard`      | Alternating filled squares; a tile spans twice the cell size.                                        |
| `bricks`            | Offset masonry courses with mortar lines; a tile spans twice the row size.                           |
| `staggeredDots`     | Offset rows of dots; radius defaults to size / 8.                                                    |
| `stars`             | Repeating five-point stars; radius sets outer radius (default 0.34 × size).                          |
| `honeycomb`         | Hexagonal lattice for a continuous mesh.                                                             |
| `waves` / `chevron` | Curved waves / angular zigzag lines. Singular `chevron` is a pattern, plural `chevrons` a path mark. |
| `triangles`         | Repeating triangular tessellation.                                                                   |
| `crosses`           | Plus signs; radius sets half-arm length (default 0.225 × size).                                      |

The last seven use one size per tile. A texture is not a node shape: `stars` repeats, `star` describes one outline.
