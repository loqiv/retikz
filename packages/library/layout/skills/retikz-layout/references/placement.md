# Placement recipes

Use `namespace: 'layout'` with the container `type` below. Give each item a matching `kind` and optionally a unique `key` within the container. Keep element IDs unique in their Core namespace. Examples use JavaScript object fragments for a JSON generator.

## Common box

`size.x` and `size.y` default to `{kind:'content'}`. Use `{kind:'fixed',value:360}` to allocate exactly 360 units including `padding`, or `{kind:'fill'}` inside a finite parent slot. Content and fill accept `min` and `max`. Item `margin` sits outside its allocation. For adjacent items use `gap:8` or `gap:{row:8,column:12}`. Overflow is visible by default. `overflow:'clip'` hides excess and can cut off labels. Alignment changes placement, without scaling a drawing to fit.

## flex · flow and wrap

Choose `direction:'row'` (default), `'column'` or their `-reverse` forms. Give the main axis a limit before using `wrap:'wrap'` or `'wrap-reverse'`. Use `justifyContent:'space-between'` for main-axis distribution, `alignItems:'center'` across it and `alignContent` for multiple lines. Use `{kind:'flex',child,basis:90,grow:1,shrink:0}` for a slot that starts at 90 and shares extra space. `min`, `max` and `alignSelf` adjust one item. Content basis uses the measured child.

## grid · panels and spans

Set `columns` to a nonempty array, e.g. `[{kind:'fixed',value:100},{kind:'fraction',factor:1}]`. Use `{kind:'content',mode:'natural'}` for measured tracks or `minmax` with a fixed or content minimum. `rows` can be implicit. `autoFlow` defaults to `row`. Put a heading across both columns with `{kind:'grid',column:{start:0,span:2},row:{start:0},child}`. Starts are zero-based. Explicit cells reject collisions by default. Use `justifyItems` horizontally and `alignItems` vertically, or override with `justifySelf` and `alignSelf`. Query `implicitColumn,implicitRow,overlap` for less common placement rules.

## overlay · badges and layers

Items default to centered alignment. Place a badge over the top-right edge with `{kind:'overlay',child,justifySelf:'end',alignSelf:'start',offset:{x:-6,y:6},zIndex:1,sizeParticipation:'exclude'}`. A base item or fixed box should establish the size. For exact placement use `placement:{kind:'positioned',at:{x:80,y:32},self:'center'}` relative to the content origin. `self` also accepts fractional or local points. Use `width` and `height` inside positioned placement for exact slot sizes. Higher `zIndex` paints later.

## track · align repeated rows

Use `children:[{kind:'track',slots:[icon,label,value]},{kind:'track',slots:[null,otherLabel,otherValue]}]`. A slot holds a child, `null` or `{child,justify:'end'}`. Include at least one child per row. Set `slotGap` within rows and `gap` between rows. Use `tracks:[{kind:'fixed',value:24},{kind:'fraction',factor:1},{size:{kind:'content',mode:'natural'},justify:'end'}]` with a fixed width. For wrapped groups choose `direction`, `wrap:'wrap'` and `trackScope:'uniform'` (shared across lines) or `'per-line'`.

## Outside the CLI

The package root exports `createFlexLayout`, `createGridLayout`, `createOverlayLayout` and `createTrackLayout` for typed authors. Each adds the matching namespace and type. Direct hosts supply the matching definitions to the Reconciler or compose their dependency providers. Layout guides are per-instance host inputs. Measurement helpers, solved placements and collected layout artifacts belong to host code. Keep them outside scene JSON.
