import { writeFileSync } from 'node:fs';

// Change this list to resize the frame and generate one route per destination.
const destinations = ['Search', 'Storage', 'Analytics', 'Archive'];
const rowHeight = 72;
const height = destinations.length * rowHeight;
const children = [{ type: 'node', id: 'source', class: 'router', position: [96, height / 2], text: 'Router' }];

for (const [index, text] of destinations.entries()) {
  const id = `target-${index}`;
  const y = (index + 0.5) * rowHeight;
  children.push(
    { type: 'node', id, position: [384, y], text },
    {
      type: 'path',
      arrow: { end: { shape: 'stealth' } },
      children: [
        { type: 'step', kind: 'move', to: { id: 'source', anchor: 'right' } },
        {
          type: 'step',
          kind: 'cubic',
          control1: [224, height / 2],
          control2: [256, y],
          to: { id, anchor: 'left' },
        },
      ],
    },
  );
}

const scene = {
  type: 'scene',
  version: 1,
  viewBox: { x: 0, y: 0, width: 480, height },
  theme: {
    tokens: {
      color: {
        foreground: { primary: '#183b39', secondary: '#486476' },
        custom: { surface: '#e5f2f1', router: '#20565c' },
      },
      radius: 8,
      stroke: 2,
    },
    defaults: {
      node: {
        shape: { type: 'rectangle', params: { cornerRadius: '$radius.md' } },
        layout: { minimumSize: { width: 128, height: 44 } },
        style: {
          fill: '$color.custom.surface',
          stroke: '$color.custom.router',
          textColor: '$color.foreground.primary',
          font: { family: '$font.sans', size: 16 },
        },
      },
      path: { style: { color: '$color.foreground.secondary', strokeWidth: '$stroke.normal' } },
    },
    classes: {
      router: { node: { style: { fill: '$color.custom.router', textColor: 'contrast' } } },
    },
  },
  children,
};
writeFileSync('scene.json', JSON.stringify(scene), 'utf8');
