const SVG_NS = 'http://www.w3.org/2000/svg';

type Shape = readonly [tag: 'rect' | 'path', attrs: Record<string, string>];

const SHAPES: readonly Shape[] = [
  ['rect', { width: '32', height: '32', rx: '7', fill: '#2e3f66' }],
  [
    'rect',
    {
      x: '4.5',
      y: '8.6',
      width: '23',
      height: '14.8',
      rx: '1.9',
      fill: '#fff',
    },
  ],
  [
    'rect',
    {
      x: '6.5',
      y: '11',
      width: '5.8',
      height: '7',
      rx: '0.9',
      fill: '#c9d0de',
    },
  ],
  [
    'rect',
    {
      x: '13.8',
      y: '11.4',
      width: '8',
      height: '1.3',
      rx: '0.65',
      fill: '#c9d0de',
    },
  ],
  [
    'rect',
    {
      x: '13.8',
      y: '13.8',
      width: '11.9',
      height: '2.4',
      rx: '0.5',
      fill: '#1d2a47',
    },
  ],
  [
    'rect',
    {
      x: '13.8',
      y: '17.3',
      width: '7.5',
      height: '1.3',
      rx: '0.65',
      fill: '#c9d0de',
    },
  ],
  [
    'rect',
    {
      x: '6.5',
      y: '19.5',
      width: '19.2',
      height: '2.3',
      rx: '0.5',
      fill: '#1d2a47',
    },
  ],
  [
    'rect',
    { x: '22', y: '7.2', width: '6', height: '6', rx: '3', fill: '#d2402a' },
  ],
  [
    'path',
    {
      d: 'M23.6 10.3l1 1 1.9-2.1',
      fill: 'none',
      stroke: '#fff',
      'stroke-width': '0.9',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    },
  ],
];

export function brandMark(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 32 32');
  svg.setAttribute('class', 'brand-mark');
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of SHAPES) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attrs)) {
      node.setAttribute(name, value);
    }
    svg.append(node);
  }
  return svg;
}
