import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { INVITE, IS_OPEN, REPO, SITE, content, documents, type Block, type Lang } from "./content.ts";

const root = import.meta.dirname;
const out = path.join(root, "dist");
const home = (lang: Lang) => (lang === "ja" ? "/" : "/en/");
const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const logo = `<img class="logo" src="/img/logo.svg" width="433" height="108" alt="HotCue">`;

function page(lang: Lang, route: string, title: string, description: string, body: string, isHome = false): string {
  const t = content[lang];
  const other: Lang = lang === "ja" ? "en" : "ja";
  const anchor = (id: string) => (isHome ? `#${id}` : `${home(lang)}#${id}`);
  const sections = Object.entries(t.nav).map(([id, label]) => `<a href="${anchor(id)}">${label}</a>`).join("");
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${escape(description)}">
<meta name="theme-color" content="#ffffff">
<link rel="canonical" href="${SITE}${home(lang)}${route}">
<link rel="alternate" hreflang="ja" href="${SITE}${home("ja")}${route}">
<link rel="alternate" hreflang="en" href="${SITE}${home("en")}${route}">
<link rel="alternate" hreflang="x-default" href="${SITE}${home("ja")}${route}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="HotCue">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:url" content="${SITE}${home(lang)}${route}">
<meta property="og:locale" content="${lang === "ja" ? "ja_JP" : "en_US"}">
<meta property="og:image" content="${SITE}/img/og-${lang}.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${t.title}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/img/favicon.png">
<link rel="apple-touch-icon" href="/img/icon-180.png">
<link rel="stylesheet" href="/style.css">
</head>
<body id="top">
<header class="head">
<a href="${home(lang)}">${logo}</a>
<nav>${sections}</nav>
<a class="lang" href="${home(other)}${route}" lang="${other}" hreflang="${other}">${t.footer.other}</a>
</header>
<main>
${body}
</main>
<footer>
<div class="wrap">
<div><a href="${home(lang)}">${logo}</a><p>${t.footer.about}</p></div>
<nav><h2>${t.footer.page}</h2><a href="${home(lang)}">${t.footer.home}</a>${sections}</nav>
<nav><h2>${t.footer.bot}</h2>${IS_OPEN ? `<a href="${INVITE}">${t.add}</a>` : ""}<a href="${REPO}">${t.footer.source}</a><a href="${REPO}/issues">${t.footer.report}</a></nav>
<nav><h2>${t.footer.rules}</h2><a href="${home(lang)}terms/">${t.footer.terms}</a><a href="${home(lang)}privacy/">${t.footer.privacy}</a></nav>
<p class="credit">${t.footer.credit}${isHome ? `<br>${t.footer.works}` : ""}<br>© 2026 Aki</p>
<a class="up" href="#top">${t.footer.top}</a>
</div>
</footer>
</body>
</html>
`;
}

const PANEL_HEIGHT: Record<Lang, number> = { ja: 725, en: 743 };

function landing(lang: Lang): string {
  const t = content[lang];
  const add = IS_OPEN ? `<a class="add" href="${INVITE}">${t.add}</a>` : `<span class="add soon">${t.soon}</span>`;
  const way = ([name, text]: string[], image: string, height: number, alt: string) =>
    `<div><h3>${name}</h3><p>${text}</p><img class="shot" src="/img/way-${image}-${lang}.webp" width="1090" height="${height}" loading="lazy" alt="${alt}"></div>`;
  const body = `<section class="hero split">
<div class="words"><h1>${t.h1}</h1><p>${t.lead}</p><p class="actions">${add}<span>${IS_OPEN ? t.free : t.soonNote}</span></p></div>
<img class="panel" src="/img/player2-${lang}.webp" width="500" height="${PANEL_HEIGHT[lang]}" alt="${t.panelAlt}">
</section>
<section class="ways" id="ways"><div class="wrap"><h2>${t.ways.title}</h2>
<div class="pair"><div>${way(t.ways.link, "link", 226, t.ways.linkAlt)}
${way(t.ways.playlist, "list", 326, t.ways.playlistAlt)}</div>
<div>${way(t.ways.find, "find", 847, t.ways.findAlt)}</div></div></div></section>
<section class="wrap queue"><img class="shot" src="/img/queue-${lang}.webp" width="860" height="503" loading="lazy" alt="${t.queue.alt}">
<div><h2>${t.queue.title}</h2><p>${t.queue.text}</p><p>${t.queue.more}</p></div></section>
<section class="more" id="features"><div class="wrap"><h2>${t.features.title}</h2>
<dl>${t.features.items.map(([name, text]) => `<div><dt>${name}</dt><dd>${text}</dd></div>`).join("")}</dl></div></section>
<section class="commands" id="commands"><div class="wrap"><h2>${t.commands.title}</h2><p class="lead">${t.commands.lead}</p>
<div class="groups">${t.commands.groups.map(([name, items]) => `<div><h3>${name}</h3><dl>${items.map(([command, text]) => `<div><dt><code>${command}</code></dt><dd>${text}</dd></div>`).join("")}</dl></div>`).join("")}</div></div></section>
<section class="faq" id="faq"><div class="wrap"><h2>${t.faq.title}</h2>
<div class="answers">${t.faq.items.map(([question, answer]) => `<div><h3>${question}</h3><p>${answer}</p></div>`).join("")}</div></div></section>
<section class="end"><div class="wrap"><div><h2>${t.end.title}</h2><p>${IS_OPEN ? t.end.text : t.soonNote}</p></div>${add}</div></section>`;
  return page(lang, "", t.title, t.description, body, true);
}

function documentPage(lang: Lang, name: "terms" | "privacy"): string {
  const t = documents[name][lang];
  const block = (value: Block): string => {
    if (typeof value === "string") return `<p>${value}</p>`;
    if (Array.isArray(value)) return `<ul>${value.map((item) => `<li>${item}</li>`).join("")}</ul>`;
    const [head = [], ...rows] = value.table;
    return `<table><thead><tr>${head.map((cell) => `<th scope="col">${cell}</th>`).join("")}</tr></thead><tbody>${rows
      .map((row) => `<tr>${row.map((cell, i) => `<td data-label="${head[i]}">${cell}</td>`).join("")}</tr>`)
      .join("")}</tbody></table>`;
  };
  const body = `<header class="wrap title"><h1>${t.title}</h1><p>${t.intro}</p><p class="updated">${t.updated}</p></header>
<div class="wrap document">
<nav aria-label="${t.contents}"><h2>${t.contents}</h2><ol>${t.sections.map(([title], i) => `<li><a href="#s${i + 1}">${title}</a></li>`).join("")}</ol></nav>
<article>${t.sections.map(([title, blocks], i) => `<section id="s${i + 1}"><h2>${i + 1}. ${title}</h2>${blocks.map(block).join("")}</section>`).join("\n")}</article>
</div>`;
  return page(lang, `${name}/`, `${t.title}${lang === "ja" ? "｜" : " – "}HotCue`, t.intro, body);
}

function notFound(lang: Lang): string {
  const { missing: t, footer } = content[lang];
  const body = `<section class="hero split missing">
<div class="words"><p class="code">404</p><h1>${t.title}</h1><p>${t.lead}</p><p class="actions"><a class="add" href="${home(lang)}">${footer.home}</a></p></div>
<img class="panel" src="/img/player2-${lang}.webp" width="500" height="${PANEL_HEIGHT[lang]}" alt="">
</section>`;
  return page(lang, "404.html", `${t.title.replace("<br>", "")}${lang === "ja" ? "｜" : " – "}HotCue`, t.lead, body)
    .replace(/<link rel="(canonical|alternate)"[^>]*>\n/g, "")
    .replace(/<meta property="og:url"[^>]*>\n/, "");
}

const pages = new Map<string, string>();
for (const lang of ["ja", "en"] as const) {
  const folder = lang === "ja" ? "" : "en/";
  pages.set(`${folder}index.html`, landing(lang));
  pages.set(`${folder}404.html`, notFound(lang));
  for (const name of ["terms", "privacy"] as const) {
    pages.set(`${folder}${name}/index.html`, documentPage(lang, name));
  }
}

rmSync(out, { recursive: true, force: true });
cpSync(path.join(root, "public"), out, { recursive: true });
for (const [name, html] of pages) {
  mkdirSync(path.dirname(path.join(out, name)), { recursive: true });
  writeFileSync(path.join(out, name), html);
}
const urls = [...pages.keys()].filter((name) => !name.endsWith("404.html")).map((name) => `${SITE}/${name.replace("index.html", "")}`);
writeFileSync(path.join(out, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
writeFileSync(
  path.join(out, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((url) => `<url><loc>${url}</loc></url>`).join("")}</urlset>\n`
);
console.log(`Built ${pages.size} pages`);
