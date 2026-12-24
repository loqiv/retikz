# Code diagrams

Use one [part](../SKILL.md) per entity; place the whole card with at. The component computes the header, section order, rows and signatures. No block wrapper, source parser or manual field positions. Supply a name, optional description and id. For a fixed width add `size:{x:{kind:'fixed',value:240}}`; height fits content. See [frame](cards.md) only for custom styling. Member IDs identify rows, not names.

```js
const param = { name: 'count', type: 'number' };
part('packageBlock', { name: 'tools', description: 'v2.0', exports: ['read'] }); // version below the name
part('moduleBlock', { name: 'input', imports: ['Reader'] });
part('typeBlock', { name: 'Limit', attributes: [param] });
part('objectBlock', { name: 'limit', attributes: [{ name: 'count', value: 8 }] });
part('functionBlock', { name: 'read', params: [param], returns: 'string' });
part('logicBlock', { name: 'Validate', body: 'Check bounds' });
```

- **typeBlock**: `{name:'Tag',definition:'string | number'}` or a structure with attributes and methods, never both. For a generic, `templates:['T']` or `[{id:'t',text:'T'}]`.
- **objectBlock**: `{name:'entry',attributes:[{name:'enabled',type:'boolean',value:false}]}`. Keep literal values, including 0 and null. Strings display as supplied: use `value:JSON.stringify(s)` if the quotes must be visible. Optional attributes use `optional:true`.
- **classBlock**: `{name:'Reader',constructor:[{params:['url']}],attributes:[{name:'url',type:'string',visibility:'private'}],methods:[{name:'read',params:[{name:'n',type:'number',defaultValue:1}],returns:'string',visibility:'public'}]}`. Omit constructor if absent. Separate staticAttributes and staticMethods. Use public, private or protected; `showVisibility:true` forces markers even for all-public members. Inline signature parameters cannot carry row IDs.
- **instanceBlock**: `{name:'r',className:'Reader',constructors:[{params:['url']}],attributes:[{name:'open',value:true}]}`. Use plural constructors for calls and templates for concrete bindings.
- **functionBlock**: use templates, params, body and returns. Return a text signature or `{fields:[{name:'ok',type:'boolean'}]}`. Parameters use defaultValue, not value.
- **logicBlock**: use a name and body without function parameters. Both bodies take text, a list of strings, fields or child drawings, or `{sections:[{title:'Guard',items:[{label:'Empty',value:'Stop'}],footnote:'Before parsing'}]}`. With grouped sections put IDs, titles and footnotes on each section, not on the whole body.
- **packageBlock**: distinguish dependencies, entries (public paths), modules and exports (package-level names). **moduleBlock** groups imports, modules, exports and internals. Entries are bare names or `{name:'read',value:'(url): string',direction:'column'}`. Keep detail with its name.

Prefer `description` for version text so font differences cannot crowd the name. Use `note` for an explicitly inline annotation.

Use `sectionOrder` to put selected section keys first. Other nonempty sections follow. Use sectionIds, sectionTitles, sectionFootnotes and sectionFieldDirections keyed by those roles, e.g. `sectionTitles:{methods:'Operations'}`. hiddenSectionTitles accepts a boolean or a list of keys. Query a concrete entity such as `retikz schema standard classBlock --path "constructor,methods"` for its exact roles.
