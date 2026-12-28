// A small copy of the panel in Discord. Nothing is played and nothing is sent.
const box = document.getElementById("demo");
const text = JSON.parse(document.getElementById("demo-text").textContent);
const library = text.tracks.map(([title, author, seconds], index) => ({ title, author, seconds, index }));
const isJapanese = document.documentElement.lang === "ja";
const state = { current: library[0], past: [], next: [library[1], library[2]], at: 41, paused: false, volume: 80, autoplay: true, saved: new Set([3]), view: null, query: "", notice: "" };
let noticeTimer;

const ICONS = {
  previous: "M5 4h3v16H5zM20 4v16L9 12z",
  pause: "M6 4h4v16H6zM14 4h4v16h-4z",
  resume: "M6 3v18l15-9z",
  skip: "M16 4h3v16h-3zM4 4l11 8-11 8z",
  stop: "M5 5h14v14H5z",
  like: "M12 21 3.5 12.5a5.4 5.4 0 0 1 0-7.6 5.2 5.2 0 0 1 7.5 0l1 1 1-1a5.2 5.2 0 0 1 7.5 0 5.4 5.4 0 0 1 0 7.6z"
};

/** Creates an element. Text is never read as HTML, because visitors can type it. */
function el(name, options = {}, ...children) {
  const { on, ...attributes } = options;
  const node = document.createElement(name);
  for (const [key, value] of Object.entries(attributes)) {
    if (value === true) node.setAttribute(key, "");
    else if (value !== false && value !== undefined) node.setAttribute(key, value);
  }
  if (on) node.addEventListener(name === "form" ? "submit" : "click", on);
  node.append(...children.filter((child) => child !== null));
  return node;
}

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const button = (id, label, on, kind = "", disabled = false) => el("button", { type: "button", "data-id": id, class: kind, disabled, on }, label);

function icon(id, shape, on, kind = "", disabled = false) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[shape]);
  svg.append(path);
  const node = button(id, svg, on, `icon ${kind}`, disabled);
  node.setAttribute("aria-label", text.buttons[id]);
  return node;
}

function art(track) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 72 72");
  svg.setAttribute("class", "art");
  svg.setAttribute("aria-hidden", "true");
  const shapes = [
    ["circle", { cx: 50, cy: 24, r: 13, fill: "#f2701d" }], ["path", { d: "M0 50h72v8H0z", fill: "#fff" }],
    ["path", { d: "M0 72 36 14l36 58z", fill: "#f2701d" }], ["path", { d: "M14 20h44v32H14z", fill: "#fff" }],
    ["path", { d: "M10 36c18-24 36-24 52 0-16 24-34 24-52 0z", fill: "#fff" }], ["path", { d: "M0 58C24 58 12 16 72 16v14C34 30 40 72 0 72z", fill: "#f2701d" }]
  ];
  const [name, attributes] = shapes[track.index];
  const shape = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) shape.setAttribute(key, value);
  svg.append(shape);
  return svg;
}

function change(action) {
  return () => {
    action();
    render();
  };
}

function notify(message) {
  state.notice = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(change(() => (state.notice = "")), 4000);
}

function start(track) {
  Object.assign(state, { current: track, at: 0, paused: false });
}

function skip() {
  state.past.push(state.current);
  const following = state.next.shift() ?? (state.autoplay ? library[(state.current.index + 1) % library.length] : null);
  if (following) start(following);
  else state.current = null;
}

function add(track) {
  if (state.current) {
    state.next.push(track);
    notify(`${text.added}: ${track.title}`);
  } else {
    start(track);
    notify(`${text.started}: ${track.title}`);
  }
}

function toggleSaved() {
  const { index } = state.current;
  const removed = state.saved.delete(index);
  if (!removed) state.saved.add(index);
  notify(removed ? text.removed : text.saved);
}

const open = (view) => change(() => (state.view = state.view === view ? null : view));
const close = () => button("close", text.close, change(() => (state.view = null)));
const card = (quiet, ...children) => el("div", { class: quiet ? "card quiet" : "card" }, ...children);
const row = (...children) => el("div", { class: "row" }, ...children);
const list = (tracks, action) =>
  el("ol", { class: "list" }, ...tracks.map((track, i) => el("li", {}, el("div", {}, track.title, el("small", {}, `${track.author} ・ ${clock(track.seconds)}`)), action?.(track, i) ?? "")));

function message(content, onlyYou = false) {
  return el("div", { class: "message" },
    el("img", { src: "/img/icon-96.png", width: 40, height: 40, alt: "" }),
    el("div", {}, el("div", { class: "who" }, "HotCue", el("span", {}, text.app)), content, onlyYou ? el("p", { class: "small" }, text.onlyYou) : null));
}

function panel() {
  const { current, next } = state;
  const addButton = (kind) => button("add", text.add, open("add"), kind);
  const favorites = button("favorites", text.favorites, open("favorites"));
  const settings = button("settings", text.settings, open("settings"));
  if (!current) {
    return card(true, el("h4", {}, text.idle), el("p", {}, text.idleHint), row(addButton("main"), favorites, settings));
  }
  const requester = isJapanese ? `${text.you} ${text.by}` : text.you;
  return card(state.paused,
    el("div", { class: "song" },
      el("div", {}, el("p", { class: "small" }, state.paused ? text.paused : text.now), el("b", {}, current.title), current.author, el("p", { class: "small" }, requester)),
      art(current)),
    el("div", {}, el("div", { class: "time" }, el("span", { id: "demo-at" }, clock(state.at)), el("i", { id: "demo-bar" }), clock(current.seconds)),
      el("p", { class: "small" }, [`${text.volume} ${state.volume}%`, state.autoplay ? text.autoplay : ""].filter(Boolean).join(" ・ "))),
    next.length > 0 ? el("div", {}, el("b", { class: "who" }, text.next), ...next.slice(0, 3).map((track, i) => el("div", {}, `${i + 1}. ${track.title}　${clock(track.seconds)}`))) : null,
    row(
      icon("previous", "previous", change(() => { state.next.unshift(state.current); start(state.past.pop()); }), "", state.past.length === 0),
      icon("pause", state.paused ? "resume" : "pause", change(() => (state.paused = !state.paused)), "main"),
      icon("skip", "skip", change(skip)),
      icon("stop", "stop", change(() => Object.assign(state, { current: null, next: [], past: [], view: null }))),
      icon("like", "like", change(toggleSaved), state.saved.has(current.index) ? "like liked" : "like")),
    row(addButton(""), button("queue", next.length > 0 ? `${text.queue} ${next.length}` : text.queue, open("queue")), favorites, settings));
}

const views = {
  queue: () => card(false, el("h4", {}, text.queue), state.next.length > 0 ? list(state.next) : el("p", {}, text.empty),
    row(button("shuffle", text.shuffle, change(() => state.next.push(state.next.shift())), "", state.next.length < 2), close())),
  favorites: () => card(false, el("h4", {}, text.favorites),
    state.saved.size > 0 ? list(library.filter(({ index }) => state.saved.has(index)), (track) => button(`play${track.index}`, text.play, change(() => { add(track); state.view = null; }), "main")) : el("p", {}, text.empty), row(close())),
  settings: () => card(false, el("h4", {}, text.settings),
    el("p", {}, `${text.volume} ${state.volume}%`),
    row(button("quieter", text.quieter, change(() => (state.volume = Math.max(0, state.volume - 10)))), button("louder", text.louder, change(() => (state.volume = Math.min(100, state.volume + 10))))),
    row(el("span", {}, text.auto), button("autoplay", state.autoplay ? text.on : text.off, change(() => (state.autoplay = !state.autoplay)), state.autoplay ? "on" : "")), row(close())),
  results: () => {
    const query = state.query.toLowerCase();
    const matches = library.filter(({ title, author }) => `${title} ${author}`.toLowerCase().includes(query));
    const tracks = [...matches, ...library.filter((track) => !matches.includes(track))].slice(0, 3);
    const heading = isJapanese ? `「${state.query}」${text.results}` : `${state.query}${text.results}`;
    return card(false, el("h4", {}, heading), list(tracks, (track) => button(`play${track.index}`, text.play, change(() => { add(track); state.view = null; }), "main")), row(close()));
  }
};

function form() {
  const input = el("input", { type: "text", maxlength: 60, placeholder: text.placeholder, autocomplete: "off", required: true });
  const node = el("form", { on: (event) => {
    event.preventDefault();
    state.query = input.value.trim();
    if (state.query) change(() => (state.view = "results"))();
  } }, el("h4", {}, text.add), el("label", {}, text.label, input),
    row(button("cancel", text.cancel, change(() => (state.view = null))), el("button", { type: "submit", class: "main" }, text.submit)));
  node.addEventListener("keydown", (event) => event.key === "Escape" && change(() => (state.view = null))());
  return node;
}

function render() {
  const focused = box.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  const view = views[state.view];
  box.replaceChildren(...[
    message(panel()),
    view ? message(view(), true) : null,
    state.notice ? message(card(false, state.notice), true) : null,
    state.view === "add" ? form() : null
  ].filter(Boolean));
  tick(0);
  if (state.view === "add") box.querySelector("input").focus({ preventScroll: true });
  else if (focused) (box.querySelector(`[data-id="${focused}"]`) ?? box.querySelector('[data-id="add"]'))?.focus({ preventScroll: true });
}

function tick(seconds) {
  const { current } = state;
  if (!current) return;
  if (!state.paused) state.at += seconds;
  if (state.at >= current.seconds) {
    skip();
    if (state.view !== "add") render();
    return;
  }
  const at = document.getElementById("demo-at");
  if (!at) return;
  at.textContent = clock(state.at);
  document.getElementById("demo-bar").style.setProperty("--at", ((state.at / current.seconds) * 100).toFixed(1));
}

render();
setInterval(() => tick(1), 1000);
