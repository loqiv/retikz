# Boundary: where a connector lands

Define node IDs before referencing them. Use `line({id:'store'},{id:'queue'})` for [two nodes](../examples/connections.json). For an external point relative to a node, use `{type:'step',kind:'move',to:{id,anchor:'center',offset:[dx,dy]}}` (right, down), then `{type:'step',kind:'line',to:{id}}`. Only the start needs a fixed anchor. Bare ID strings are not step targets.

`node.boundary` changes attachment, not paint. Use `"shape"` for the visual outline, a registered name, or `{"type":"sidePorts","params":{"sides":["left","right"],"count":3}}`. A boundary wins over a same-named shape. Use an ID target without an explicit anchor to let routing choose a port. For the first seven rules below `gap` defaults to 0; positive expands both half-axes, negative contracts. Leave positive dimensions.

- `cardinal` snaps to four side midpoints; `compass` offers eight directions.
- `horizontalPorts` selects left/right, with `bias` from −1 (top) to 1 (bottom). `verticalPorts` selects top/bottom, bias from −1 (left) to 1 (right). Both default to 0.
- `sidePorts` spaces `count` ports per selected side (1–16, default 3); `sides` is a nonempty list of **distinct** sides from top/right/bottom/left, default all four.
- `capsule` follows a stadium: `fit` is `tight` (default, shape-aware ellipse envelope) or `bounds` (box). `roundedRect` uses a nonnegative `radius` clamped to half the shorter side (default 8).
- `paddedRect` takes signed `top`, `right`, `bottom` and `left` margins individually; `center` targets one point with `offsetX` and `offsetY`. All six values default to zero; neither uses gap. Keep padded width and height positive after margins.

Explicit directional anchors: `cardinal` resolves the four sides, `horizontalPorts` left/right, `verticalPorts` top/bottom. `sidePorts` exposes enabled **side midpoints**, not numbered slots. `center` sends all eight directions to its offset point.
