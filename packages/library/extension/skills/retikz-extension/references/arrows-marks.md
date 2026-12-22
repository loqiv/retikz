# Arrowheads and path marks

Use `path.arrow.start` and/or `end` with a `shape`. Use `diamond` for a filled ownership end, `kite` for a directional tip or `square` for a block terminal. Their outline counterparts are `openDiamond`, `openKite` and `openSquare`. Use `bar` for a perpendicular stop, `crowFoot` for a three-pronged many end and `straightBarb` for an open straight-sided barb. Those three are stroke-only; setting fill will not fill them. No provider-specific params. Use Core `length`, `width`, `scale`, `color`, `stroke`, `fill` or `endpointOverlap` as appropriate. Start with default sizes; length and width scale with stroke width.

Use `path.marks[]` for intermediate symbols. Set `position` in [0,1], `positionMode` to `length` (default) or `step`, `positionGeometry` to `original` or `rounded`. Rotate with the tangent (`"auto"`) or by degrees. Size and paint belong on the mark itself. Tick and chevron spacing uses local mark coordinates and scales with the mark. Only the following seven accept nonempty `params`:

- `oplus` / `otimes`: circled plus / diagonal cross; `filled:true` paints the disk first (default false). Give the mark a contrasting `fill` or the backdrop may match the stroke.
- `asterisk`: `rays` 6 (default) or 8. `halfCircle`: `side` left (default), right, top or bottom.
- `ticks`: 1–3 parallel ticks (`count` 1), `angle` −60 to 60 from the normal (0), positive `spacing` (2.5). `chevrons`: 1–3 angled strokes (`count` 2), positive `spacing` (2.8).
- `breakMark`: paired `style` `wave` (default) or `zigzag` lines. A mark decorates the path; it is not a clipping operation.

No `-mark` query or params for `dash` (single dash), `openStar` (outlined star), `triangle` / `openTriangle` (solid / outline triangle), `pentagon` / `openPentagon` (solid / outline pentagon) and `bullseye` (target). Query `retikz schema extension ticks-mark chevrons-mark` for the specific objects, `retikz schema core path --path "marks,arrow"` for shared fields.
