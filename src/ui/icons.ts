// UI のアイコン。24×24 の線画で、色は文字色に合わせる
const PATHS = {
  play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  step: '<path d="M6 5l9 7-9 7zM18 5v14" fill="currentColor"/>',
  restart: '<path d="M5 12a7 7 0 1 0 2-4.9M7 3v4h4"/>',
  book: '<path d="M12 6c-2-1.6-5-2-8-1v14c3-1 6-.6 8 1 2-1.6 5-2 8-1V5c-3-1-6-.6-8 1zm0 0v14"/>',
  edit: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  clock: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l3 2M9 3h6"/>',
  miss: '<path d="M7 7l10 10M17 7L7 17"/>',
  chef: '<path d="M7 14a4 4 0 0 1 0-8 5 5 0 0 1 10 0 4 4 0 0 1 0 8v5H7zM7 16h10"/>',
  eye: '<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6-4.5-4.2 6.1-.8z" fill="currentColor"/>',
  gear: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  auto: '<path d="M4 6l7 6-7 6zM13 6l7 6-7 6z" fill="currentColor"/>',
};

export type IconName = keyof typeof PATHS;

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = PATHS[name];
  return svg;
}
