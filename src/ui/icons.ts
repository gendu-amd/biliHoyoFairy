// 只使用本地路径，颜色沿用控件的 currentColor。
const paths = {
  plus: 'M5 12h14M12 5v14',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.4M4 12h.4M4 18h.4',
  video: 'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2M10 9l5 3-5 3Z',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21c0-8 16-8 16 0',
  check: 'M4 12l5 5L20 6',
  arrow: 'M9 5l7 7-7 7',
  chat: 'M4 4h16q2 0 2 2v10q0 2-2 2H9l-6 3V6q0-2 1-2ZM8 9h8M8 13h5',
  ban: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M6 6l12 12',
  star: 'M10 4l2.1 6L18 12l-5.9 2L10 20l-2-6-6-2 6-2ZM19 2v6m-3-3h6',
  shield: 'M12 2 3.5 5.5v6C3.5 17 8 20.3 12 22c4-1.7 8.5-5 8.5-10.5v-6L12 2ZM8 11.5l2.8 2.8L16 9',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
  close: 'M6 6l12 12M18 6 6 18',
  external: 'M13 4h7v7M20 4l-10 10M9 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-4',
  sliders: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0ZM13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7ZM3 14h7v7H3zM14 14h7v7h-7Z',
  play: 'M6 4v16l13-8Z',
  more: 'M5 12h.6m6.1 0h.6m6.1 0h.6',
  batch: 'M7 3h10q4 0 4 4v10q0 4-4 4H7q-4 0-4-4V7q0-4 4-4ZM7.5 12l3 3 6-6',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  pause: 'M8 5v14M16 5v14',
  warning: 'M12 3 2 21h20L12 3ZM12 10v4m0 3v.1',
};
export function glyph(name: keyof typeof paths) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="${paths[name]}"/></svg>`;
}
