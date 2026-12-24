# Clip a scope

[Two clipped patterns and a spinning star](../examples/windows.json) combine a cutout and a curved mask. Clipping hides parts of children; a pattern paints an area. For a patterned silhouette just set the shape and fill, without a clip.

Put `{"kind":"ellipse","params":{"cx":40,"cy":30,"rx":35,"ry":18}}` in `scope.clip`. Use scope-local coordinates. Query `retikz schema extension ellipse-clip` for the whole object. Each extension kind has its own `<kind>-clip` query; Core supplies `rect` with x, y, width and height.

- `circle` needs cx, cy, r; `ellipse` needs cx, cy, rx, ry. Radii are positive.
- `polygon` needs `points`, at least three [x,y] vertices in order.
- `path` needs nonempty `commands`, **not** SVG path text or Core steps. Start a contour with `{"kind":"move","to":[0,0]}`. Use `line` with `to`, `quad` with `control,to` or `cubic` with `control1,control2,to`. For `arc` give `center,radius,startAngle,endAngle`; for `ellipseArc` replace radius with `radiusX,radiusY` and optionally set `rotation`. Use degrees and positive radii; set `counterClockwise` for reverse sweep. Finish with `{"kind":"close"}`. Query `retikz schema extension path-clip-command --depth 0`.
- `compound` needs nonempty `children` containing complete clip objects resolved by the same registry. For a hole put a smaller contour inside a larger one. Both `compound` and `path` accept `params.fillRule`: `evenodd` toggles coverage on each crossing, `nonzero` (default) uses winding. Circle, ellipse and polygon use nonzero and do not accept a fillRule field. Compound contours share the rule; nest clipped scopes instead for intersection.
