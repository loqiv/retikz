# Shape: what is drawn

Use `node.shape` as a name when defaults suffice, otherwise `{"type":"…","params":{…}}`. Always use an object with params for `star`, `sector` and `contour`. Set `layout.minimumSize` for a box. Query e.g. `retikz schema extension cross-shape --path height --depth 0`. Distances are in user units. Use nonnegative `cornerRadius` inside params on contour, sector, star, trapezoid, parallelogram and hexagon.

- `contour`: Irregular polygon: `points` such as `[[0,0],[40,0],[30,20],[0,15]]`. At least three ordered vertices; closes automatically and recenters on the bounding box. No contour-specific named anchors.
- `cross`: Plus sign: positive `width` is arm thickness, `height` the reach from center. Each accepts a number or `{"default":10,"horizontal":14,"vertical":8}`. An object **requires** a positive `default` even when all overrides are given. Height also accepts individual top/right/bottom/left overrides, ahead of axis then default.
- `sector`: Set `innerRadius`, positive `outerRadius`, `startAngle` and `endAngle`. Position the circle center (apex), not the box center. Clockwise degrees from right. Inner 0 gives a slice, between 0 and outer a ring segment, equal an unfilled open arc without corner rounding; never larger. Anchors: `apex` / `center`, `centroid`, `outer-arc-mid`, `inner-arc-mid`, `start-edge-mid`, `end-edge-mid`.
- `star`: Require integer `points` 3–1024 and both radii (`0 < innerRadius < outerRadius`). Radii determine size. First tip faces up; clockwise `params.rotate` in degrees adds to node rotation. Target `{"id":"s","anchor":"tip-0"}` or `notch-0`; indices start at zero.
- `trapezoid`: Funnel: `shortSide` top/right/bottom/left (top), `shortSideRatio` in (0,1] (0.72).
- `parallelogram`: Input/output: `slantDirection` left/right (right), `slantAngle` in (0,90] degrees (70).
- `hexagon`: Process badge: `shoulderDepth` sets horizontal inset (default 12, nonnegative, capped at half the width).
- `cylinder` / `ellipticCapsule`: Database with a visible rim / smooth pill. Set `axis` vertical (default) or horizontal and nonnegative `capDepth` (default 8, capped at half the axial span). Zero gives a rectangle. The cylinder rim is at the top or, for horizontal, the left.
