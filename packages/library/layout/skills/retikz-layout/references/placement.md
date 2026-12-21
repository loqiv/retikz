# Placement recipes

Use `namespace:'layout'` with one of the four container types below. Each entry in `children` needs the matching `kind` and either one `child` (Flex, Grid, Overlay) or an array of `slots` (Track). A child can itself be a container. Examples are JavaScript fragments for a JSON generator.

## Common box

- **Allocation.** Each axis of `size` defaults to `{kind:'content'}`. Use `size:{x:{kind:'fixed',value:360}}` for a 360-unit box including padding. A parent can assign an exact slot to content. Use `{kind:'fill'}` only with finite space on that axis. Content and fill accept nonnegative `min` and `max` with `min <= max`. Use `overflow:'clip'` to crop to the allocation; the default `'visible'` lets ink extend beyond it.
- **Spacing.** Container `padding` is inside; item `margin` is outside. A number sets all sides. For objects, each side resolves in order: explicit side → axis (`x` or `y`) → `default` → 0. For example, `padding:{default:2,x:4,right:8}` gives left 4, right 8, top and bottom 2. Flex, Grid and Track take a nonnegative `gap` (default 0): use `8` for both axes or `{row:8,column:12}` for vertical and horizontal gaps respectively. Overlay has no gap.
- **Identity.** Keep element `id` values unique in their Core namespace. A container's `key` identifies it among siblings; an item's optional nonblank `key` must be unique within its container. Use `pointerEvents:'none'` to disable targeting, or `paintOnly:true` to draw without publishing names or layout contributions.

## Alignment and distribution

Use `start`, `center`, `end` or `stretch` to align a child in its slot. Stretch proposes space, not a scale transform. For text of different sizes use `first-baseline` or `last-baseline` on vertical `alignItems` or `alignSelf` (row Flex, Grid, aligned Overlay, Track). See the Overlay restrictions below.

Content distribution defaults to `start`. Use `center` or `end` to move a group, `space-between` for extra space only between entries, `space-around` for half as much at the edges, or `space-evenly` for equal spaces. Distribution also accepts `stretch` except for Flex `justifyContent`. Give the group spare space to distribute.

## flex · flow and wrap

Start with `direction:'row'` and `wrap:'nowrap'` (defaults). Use `column` for a stack, `row-reverse` or `column-reverse` to reverse the main axis. Set a finite width for rows or height for columns before using `wrap:'wrap'`; `wrap-reverse` reverses line stacking. Use `justifyContent` along the main axis, `alignItems` (default `stretch`) across it and `alignContent` for lines. Column directions reject baseline alignment, including item overrides.

Items start at `basis:'content'` with `grow:0,shrink:1`. Use `{kind:'flex',child,basis:90,grow:1,shrink:0}` for a 90-unit base that shares extra space but resists shrinking. Shrink is weighted by base size. Use nonnegative `min` and `max` to bound the main slot (max ≥ min), and `alignSelf` to override cross-axis alignment.

## Shared track sizes · Grid and Track

- `{kind:'fixed',value:100}` reserves 100 units. Use `{kind:'content',mode:'natural'}` for measured width or height, or `mode:'minimum'` for the minimum contribution.
- `{kind:'fraction',factor:2}` takes two shares of remaining space; the factor must be positive. Give the axis a finite size for predictable shares.
- `{kind:'minmax',min:{kind:'fixed',value:80},max:{kind:'fraction',factor:1}}` sets a floor before sharing space. The minimum must be fixed or content; the maximum may also be fractional. A fixed maximum cannot be below a fixed minimum.

## grid · panels and spans

Supply at least one column. Try `columns:[{kind:'fixed',value:100},{kind:'fraction',factor:1}]`. Omit `rows` to create them as needed. `implicitColumn` and `implicitRow` default to natural content. Fully automatic items flow by `autoFlow:'row'` (default) or `'column'`, without dense backfilling.

Put a heading across both columns with `{kind:'grid',column:{start:0,span:2},row:{start:0},child}`. Specify only `row:{start:1}` to search for a free column in row 1, or only `column:{start:1}` to search for a free row in column 1. Starts are zero-based; spans default to 1 and include intervening gaps. Keep each axis within 10,000 tracks, including start + span. Fully explicit collisions default to `overlap:'reject'`; use `'allow'` only for intentional overlap.

`justifyItems` and `alignItems` default to stretch horizontally and vertically. Override per cell with `justifySelf` and `alignSelf`. To move the tracks themselves, use `justifyContent` for columns and `alignContent` for rows.

## overlay · badges and layers

`placement:{kind:'aligned'}` is the default. `justifyItems` and `alignItems` center items on both axes. Inset a badge from the top right with `{kind:'overlay',child,justifySelf:'end',alignSelf:'start',offset:{x:-6,y:6},zIndex:1,sizeParticipation:'exclude'}`. Exclusion keeps the badge out of intrinsic sizing (default `include`); supply a base or fixed size. Offset translates after placement. Larger integer `zIndex` paints later (default 0, ties in author order).

For exact placement use `placement:{kind:'positioned',at:{x:80,y:32},self:'center'}`. The target is relative to the content origin. Optional `width` and `height` inside placement size the slot. Its `self` can be a named anchor (default center), a normalized point `{kind:'fraction',x:1,y:0.5}` or a local point `{kind:'position',x:12,y:6}` from the slot's top left.

Baseline-aligned items require zero vertical offset. Positioned items cannot use baselines: if the container requests one, override it with e.g. `alignSelf:'center'`.

## track · align repeated rows

Use `children:[{kind:'track',slots:[icon,label,value]},{kind:'track',slots:[null,otherLabel,otherValue]}]`. Preserve missing positions with `null`; each item needs at least one real child. Both `tracks` and each slot list are limited to 10,000 entries. Set `slotGap` (default 0) between slots and `gap` between items and lines.

Slot 0 defaults to natural width and start alignment; later slots use one fractional share each and stretch. With a fixed width, try `tracks:[{kind:'fixed',value:24},{kind:'fraction',factor:1},{size:{kind:'content',mode:'natural'},justify:'end'}]`. An alignment-only override preserves the size for that index: `tracks:[{justify:'end'}]` keeps slot 0 natural and right-aligns it. Use `slots:[icon,null,value]` or `slots:[icon,{child:null},value]` to reserve the middle position. A slot wrapper such as `{child,justify:'center'}` overrides the track's horizontal alignment. Use `alignItems` (default start) or item `alignSelf` for vertical alignment within the item.

Slots always run horizontally. Whole items flow down by default (`direction:'vertical'`) or across (`'horizontal'`). To wrap whole items into columns or rows, limit the flow axis and switch from `nowrap` to `wrap:'wrap'`. Use `trackScope:'uniform'` (default) for shared content widths across all items. With `'per-line'`, vertical flow measures each column independently; horizontal flow measures each item independently, even within one row. `justifyContent` distributes horizontally and `alignContent` vertically regardless of direction.

## Diagnose a rejected scene

Query the container, not the nested child's fields. For example:

```sh
retikz schema layout grid --path 'implicitColumn,implicitRow,overlap' --json
retikz schema layout overlay --path children.placement.self --json
retikz schema layout track --path padding,children.margin,tracks --json
retikz schema layout track --path children.slots.justify --json
```

Field queries show shapes, not all cross-field rules. Run `retikz validate scene.json --json` to check without rendering. If an `IR_SCHEMA` error lacks a separate path, find the named provider in the message, then read the issue path relative to that container. For `LAYOUT_PLACEMENT_INVALID` check occupied cells and spans. For a fill error, supply finite parent space on the named axis or choose content or fixed sizing.
