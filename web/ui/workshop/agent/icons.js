// 工坊的线描小图（国师席、卷首横栏同用）：24 格、描线不填，随字色。图上不写字——名目在 aria-label / title 里。
const SVG = 'http://www.w3.org/2000/svg';

// 每样一组 path（d）；圆点之类用很短的线段画
const PATHS = {
  plus: ['M12 5v14', 'M5 12h14'],
  clip: ['M15.5 7.5 8.6 14.4a1.9 1.9 0 0 0 2.7 2.7l7.3-7.3a3.7 3.7 0 0 0-5.2-5.2l-7.6 7.6a5.5 5.5 0 0 0 7.8 7.8l6-6'],
  doc: ['M7 3.5h7l4 4v13H7z', 'M14 3.5v4h4', 'M9.8 11.5h5.4', 'M9.8 14.5h5.4', 'M9.8 17.5h3.4'],
  chip: ['M7.5 7.5h9v9h-9z', 'M10.5 10.5h3v3h-3z', 'M10 4v3.5', 'M14 4v3.5', 'M10 16.5V20', 'M14 16.5V20', 'M4 10h3.5', 'M4 14h3.5', 'M16.5 10H20', 'M16.5 14H20'],
  compass: ['M12 20.2a8.2 8.2 0 1 0 0-16.4 8.2 8.2 0 0 0 0 16.4z', 'M12 6.3v.6', 'M12 17.1v.6', 'M6.3 12h.6', 'M17.1 12h.6', 'm15.3 8.7-2.1 4.5-4.5 2.1 2.1-4.5z'],
  up: ['M12 19V5.5', 'm6.5 11 5.5-5.5 5.5 5.5'],
  pen: ['m14.5 5.5 4 4L9 19H5v-4z', 'm12.5 7.5 4 4'],
  search: ['M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'm20 20-4.5-4.5'],
  book: ['M4 5.5c2.8-1.4 5.4-1.4 8 0v14c-2.6-1.4-5.2-1.4-8 0z', 'M12 5.5c2.6-1.4 5.2-1.4 8 0v14c-2.8-1.4-5.4-1.4-8 0'],
  back: ['m14.5 5.5-6.5 6.5 6.5 6.5'],
  next: ['m9.5 5.5 6.5 6.5-6.5 6.5'],
  undo: ['M8.5 5.5 4 10l4.5 4.5', 'M4.5 10h9.25a4.75 4.75 0 0 1 0 9.5H10.5'],
  redo: ['M15.5 5.5 20 10l-4.5 4.5', 'M19.5 10h-9.25a4.75 4.75 0 0 0 0 9.5h3.25'],
  more: ['M5.5 12h.01', 'M12 12h.01', 'M18.5 12h.01'],
  play: ['M8 5.5v13l10.5-6.5z'],
  side: ['M4 5h16v14H4z', 'M14 5v14', 'M16.25 8.5h1.5', 'M16.25 11.5h1.5'],
  check: ['m5.5 12.5 4.25 4.25 8.75-9.5']
};

export function icon(name, cls = '') {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'ag-ic' + (cls ? ' ' + cls : ''));
  for (const d of PATHS[name] || []) {
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}
