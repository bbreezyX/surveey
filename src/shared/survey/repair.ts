export const REPAIR_KINDS = ['Lampu mati', 'Lampu redup', 'Panel surya', 'Baterai', 'Tiang', 'Lainnya'] as const;
function wrenchIcon(fill: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="-1 -1 26 26" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="${fill}" stroke="white" stroke-width="1.5"/><path fill="white" d="M18.8 5.9a5 5 0 0 1-6 6.4l-6.1 6.1a1.85 1.85 0 0 1-2.6-2.6l6.1-6.1a5 5 0 0 1 6.4-6L13 7.3l.5 2 2 .4z"/></svg>`;
}
export const REPAIR_ICON = wrenchIcon('#ce5705');
export const FINISHING_ICON = wrenchIcon('#006bbb');
