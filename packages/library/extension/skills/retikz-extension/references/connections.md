# Nodes and connections

Start with [a store connected to a queue](../examples/connections.json). Coordinates increase right and down. Define node IDs before referencing them. A path starts with `{"type":"step","kind":"move","to":{"id":"store"}}`; follow with a `line` step to the other ID. Bare ID strings are not step targets.

## Shape: what is drawn

Use `node.shape` as a name when defaults suffice, otherwise `{"type":"…","params":{…}}`. Always use an object with params for `star`, `sector` and `contour`. Set `layout.minimumSize` for a box. Query e.g. `retikz schema extension cross-shape --path height --depth 0`. Distances are in user units. Use nonnegative `cornerRadius` inside params on contour, sector, star, trapezoid, parallelogram and hexagon.

| Shape                          | What to supply and when                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contour`                      | Irregular polygon: `points` such as `[[0,0],[40,0],[30,20],[0,15]]`. At least three ordered vertices; closes automatically and recenters on the bounding box. No contour-specific named anchors.                                                                                                                                                                                                      |
| `cross`                        | Plus sign: positive `width` is arm thickness, `height` the reach from center. Each accepts a number or `{"default":10,"horizontal":14,"vertical":8}`. An object **requires** a positive `default` even when all overrides are given. Height also accepts individual top/right/bottom/left overrides, ahead of axis then default.                                                                      |
| `sector`                       | Set `innerRadius`, positive `outerRadius`, `startAngle` and `endAngle`. Position the circle center (apex), not the box center. Clockwise degrees from right. Inner 0 gives a slice, between 0 and outer a ring segment, equal an unfilled open arc without corner rounding; never larger. Anchors: `apex` / `center`, `centroid`, `outer-arc-mid`, `inner-arc-mid`, `start-edge-mid`, `end-edge-mid`. |
| `star`                         | Require integer `points` 3–1024 and both radii (`0 < innerRadius < outerRadius`). Radii determine size. First tip faces up; clockwise `params.rotate` in degrees adds to node rotation. Target `{"id":"s","anchor":"tip-0"}` or `notch-0`; indices start at zero.                                                                                                                                     |
| `trapezoid`                    | Funnel: `shortSide` top/right/bottom/left (top), `shortSideRatio` in (0,1] (0.72).                                                                                                                                                                                                                                                                                                                    |
| `parallelogram`                | Input/output: `slantDirection` left/right (right), `slantAngle` in (0,90] degrees (70).                                                                                                                                                                                                                                                                                                               |
| `hexagon`                      | Process badge: `shoulderDepth` sets horizontal inset (default 12, nonnegative, capped at half the width).                                                                                                                                                                                                                                                                                             |
| `cylinder` / `ellipticCapsule` | Database with a visible rim / smooth pill. Set `axis` vertical (default) or horizontal and nonnegative `capDepth` (default 8, capped at half the axial span). Zero gives a rectangle. The cylinder rim is at the top or, for horizontal, the left.                                                                                                                                                    |

## Boundary: where a connector lands

`node.boundary` changes attachment, not paint. Use `"shape"` for the visual outline, a registered name, or `{"type":"sidePorts","params":{"sides":["left","right"],"count":3}}`. A boundary wins over a same-named shape. Use an ID target without an explicit anchor to let routing choose a port. For the first seven rules below `gap` defaults to 0; positive expands both half-axes, negative contracts. Leave positive dimensions.

- `cardinal` snaps to four side midpoints; `compass` offers eight directions.
- `horizontalPorts` selects left/right, with `bias` from −1 (top) to 1 (bottom). `verticalPorts` selects top/bottom, bias from −1 (left) to 1 (right). Both default to 0.
- `sidePorts` spaces `count` ports per selected side (1–16, default 3); `sides` is a nonempty list of **distinct** sides from top/right/bottom/left, default all four.
- `capsule` follows a stadium: `fit` is `tight` (default, shape-aware ellipse envelope) or `bounds` (box). `roundedRect` uses a nonnegative `radius` clamped to half the shorter side (default 8).
- `paddedRect` takes signed `top`, `right`, `bottom` and `left` margins individually; `center` targets one point with `offsetX` and `offsetY`. All six values default to zero; neither uses gap. Keep padded width and height positive after margins.

Explicit directional anchors: `cardinal` resolves the four sides, `horizontalPorts` left/right, `verticalPorts` top/bottom. `sidePorts` exposes enabled **side midpoints**, not numbered slots. `center` sends all eight directions to its offset point.

## Arrowheads and path marks

Use `path.arrow.start` and/or `end` with a `shape`. Use `diamond` for a filled ownership end, `kite` for a directional tip or `square` for a block terminal. Their outline counterparts are `openDiamond`, `openKite` and `openSquare`. Use `bar` for a perpendicular stop, `crowFoot` for a three-pronged many end and `straightBarb` for an open straight-sided barb. Those three are stroke-only; setting fill will not fill them. No provider-specific params. Use Core `length`, `width`, `scale`, `color`, `stroke`, `fill` or `endpointOverlap` as appropriate. Start with default sizes; length and width scale with stroke width.

Use `path.marks[]` for intermediate symbols. Set `position` in [0,1], `positionMode` to `length` (default) or `step`, `positionGeometry` to `original` or `rounded`. Rotate with the tangent (`"auto"`) or by degrees. Size and paint belong on the mark itself. Tick and chevron spacing uses local mark coordinates and scales with the mark. Only the following seven accept nonempty `params`:

- `oplus` / `otimes`: circled plus / diagonal cross; `filled:true` paints the disk first (default false). Give the mark a contrasting `fill` or the backdrop may match the stroke.
- `asterisk`: `rays` 6 (default) or 8. `halfCircle`: `side` left (default), right, top or bottom.
- `ticks`: 1–3 parallel ticks (`count` 1), `angle` −60 to 60 from the normal (0), positive `spacing` (2.5). `chevrons`: 1–3 angled strokes (`count` 2), positive `spacing` (2.8).
- `breakMark`: paired `style` `wave` (default) or `zigzag` lines. A mark decorates the path; it is not a clipping operation.

Omit params for `dash` (single dash), `openStar` (outlined star), `triangle` / `openTriangle` (solid / outline triangle), `pentagon` / `openPentagon` (solid / outline pentagon) and `bullseye` (target). Query `retikz schema extension ticks-mark chevrons-mark` for the specific objects, `retikz schema core path --path "marks,arrow"` for shared fields.
