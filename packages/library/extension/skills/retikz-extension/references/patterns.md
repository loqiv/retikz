# Fill with a repeat

Use `"style":{"fill":{"kind":"pattern","shape":"staggeredDots","size":12,"params":{"radius":2},"color":"#16425b","background":"#e5f6f6"}}`. Query `retikz schema core node --path style.fill --depth 0` for shared paint fields. Put shared fields (`size`, `rotation`, `background`, `color`, `fill`, `stroke`, `strokeWidth`) on the paint, and pattern-specific fields (`radius` for `staggeredDots`, `stars`, `crosses`) under `params`. Choose paint by motif, not by the surrounding node style:

- **Filled**: `checkerboard`, `staggeredDots` and `stars` use `fill` or fall back to `color`. Add `stroke` explicitly for outlines; `strokeWidth` alone has no effect. Stars also accept `fillRule`.
- **Stroke only**: `bricks`, `honeycomb`, `waves`, `chevron`, `triangles` and `crosses` ignore `fill`. Use `stroke` or `color` for the lines (default `strokeWidth` 1), `background` for the ground.

Default size is 8 for checkerboard and bricks, 12 for stars, honeycomb and waves, 10 for the rest.

- `checkerboard`: Alternating filled squares; a tile spans twice the cell size.
- `bricks`: Offset masonry courses with mortar lines; a tile spans twice the row size.
- `staggeredDots`: Offset rows of dots; `params.radius` defaults to size / 8.
- `stars`: Repeating five-point stars; `params.radius` sets outer radius (default 0.34 × size).
- `honeycomb`: Hexagonal lattice for a continuous mesh.
- `waves` / `chevron`: Curved waves / angular zigzag lines. Singular `chevron` is a pattern, plural `chevrons` a path mark.
- `triangles`: Repeating triangular tessellation.
- `crosses`: Plus signs; `params.radius` sets half-arm length (default 0.225 × size).

The last seven use one size per tile. A texture is not a node shape: `stars` repeats, `star` describes one outline.
