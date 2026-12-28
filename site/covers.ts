/** Small pictures for the features, like the covers of tracks. */
const cover = (background: string, shapes: string) =>
  `<svg class="cover" viewBox="0 0 96 96" aria-hidden="true" fill="none" stroke="#000" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><rect width="96" height="96" rx="12" fill="${background}" stroke="none"/>${shapes}</svg>`;

const ORANGE = "#f2701d";
const GREY = "#e4e4e4";
const BLACK = "#000";

export const covers = {
  buttons: cover(ORANGE, '<circle cx="48" cy="48" r="28" fill="#fff"/><path d="M41 38v20M55 38v20"/>'),
  suggest: cover(GREY, '<rect x="16" y="20" width="64" height="18" rx="9" fill="#fff"/><path d="M27 29h16"/><path d="M22 54h52M22 72h34" stroke-width="8"/>'),
  heart: cover(BLACK, `<path fill="${ORANGE}" stroke="#fff" d="M48 72 24 48a14 14 0 0 1 24-18 14 14 0 0 1 24 18z"/>`),
  autoplay: cover(GREY, '<path d="M26 48a22 22 0 0 1 38-15l6 6M70 48a22 22 0 0 1-38 15l-6-6"/><path d="M70 24v15H55M26 72V57h15"/>'),
  queue: cover(BLACK, `<g stroke="none"><rect x="18" y="20" width="60" height="14" rx="5" fill="${ORANGE}"/><rect x="18" y="41" width="60" height="14" rx="5" fill="#fff"/><rect x="18" y="62" width="60" height="14" rx="5" fill="#fff"/></g>`),
  history: cover(ORANGE, '<circle cx="48" cy="48" r="28" fill="#fff"/><path d="M48 32v17l11 7"/>'),
  resume: cover(BLACK, `<path d="M26 26v44" stroke="${ORANGE}" stroke-width="9"/><path d="M42 28v40l30-20z" fill="#fff" stroke="#fff"/>`),
  language: cover(GREY, '<path d="M18 28h40v28H38L26 67V56h-8z" fill="#fff"/><path d="M66 40h12v28h-6v10L61 68H46" fill="none"/>')
};
