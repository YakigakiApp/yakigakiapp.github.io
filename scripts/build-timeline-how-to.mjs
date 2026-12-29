#!/usr/bin/env node
/*
 * timeline-visualizer/how-to/index.html (日本語の記事) を型にして、ほかの言語の記事を作る。
 *
 *   node scripts/build-timeline-how-to.mjs           作り直す
 *   node scripts/build-timeline-how-to.mjs --check   最新かどうかだけ調べる (古ければ終了コード 1)
 *
 * 見た目・計測・hreflang・言語の一覧は日本語の記事のものをそのまま使い、
 * 題名や本文は scripts/how-to/<言語>.html から取る。本文の <img> の絵は、
 * できたページと同じフォルダに置く (このスクリプトは絵を作らない)。
 * 置き換え先が見つからないときや、日本語が残ったときは、何も書かずに止まる。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const path = (p) => fileURLToPath(new URL("../" + p, import.meta.url));
const SITE = "https://path-biz.com/";
const JA = "timeline-visualizer/how-to/";
const PAGES = [
  { lang: "en", dir: "timeline-visualizer/en/how-to/", tool: "timeline-visualizer/en/", locale: "en_US", og: "og-en.jpg",
    font: 'Arial', css: "body { line-height: 1.75; }" },
  { lang: "ko", dir: "timeline-visualizer/ko/how-to/", tool: "timeline-visualizer/?lang=ko", locale: "ko_KR", og: "og-ko.jpg",
    font: '"Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", Arial', css: "body { word-break: keep-all; }" },
  { lang: "zh-Hans", dir: "timeline-visualizer/zh-hans/how-to/", tool: "timeline-visualizer/?lang=zh-Hans", locale: "zh_CN", og: "og-zh-hans.jpg",
    font: '"PingFang SC", "Noto Sans SC", "Microsoft YaHei", Arial', css: "" },
  { lang: "zh-Hant", dir: "timeline-visualizer/zh-hant/how-to/", tool: "timeline-visualizer/?lang=zh-Hant", locale: "zh_TW", og: "og-zh-hant.jpg",
    font: '"PingFang TC", "Noto Sans TC", "Microsoft JhengHei", Arial', css: "" },
];

const template = readFileSync(path(JA + "index.html"), "utf8");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function build(page) {
  const fail = (message) => { console.error(`${page.lang} の記事を作れませんでした: ${message}`); process.exit(1); };
  const source = readFileSync(path(`scripts/how-to/${page.lang}.html`), "utf8");
  const parts = source.match(/^<!-- meta\n([\s\S]*?)\n-->\n([\s\S]*)$/);
  if (!parts) fail("先頭の meta が読めません");
  const meta = JSON.parse(parts[1]);
  const url = SITE + page.dir;
  let html = template;
  /** ちょうど 1 か所あるはずのものを置き換える */
  const swap = (pattern, to) => {
    const found = html.match(new RegExp(pattern.source, pattern.flags + "g")) || [];
    if (found.length !== 1) fail(`${pattern} が ${found.length} か所あります (1 か所のはず)`);
    html = html.replace(pattern, () => to);
  };
  const content = (selector, value) => swap(new RegExp(`<meta ${selector} content="[^"]*" />`), `<meta ${selector} content="${esc(value)}" />`);

  swap(/<html lang="ja">/, `<html lang="${page.lang}">\n<!-- 自動で作ったファイルです。直接編集せず、scripts/how-to/${page.lang}.html を直してから\n     node scripts/build-timeline-how-to.mjs を実行してください。 -->`);
  swap(/<title>[^<]*<\/title>/, `<title>${esc(meta.title)}</title>`);
  content('name="description"', meta.description);
  content('property="og:title"', meta.title);
  content('property="og:description"', meta.ogDescription);
  content('property="og:locale"', page.locale);
  content('property="og:url"', url);
  content('property="og:image"', SITE + "timeline-visualizer/" + page.og);
  swap(/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`);
  swap(/"Hiragino Sans", "Noto Sans JP", "Yu Gothic", Arial/, page.font);
  if (page.css) swap(/<\/style>/, `  ${page.css}\n</style>`);

  const ld = html.match(/(<script type="application\/ld\+json">\n)([\s\S]*?)(\n<\/script>)/);
  if (!ld) fail("構造化データが見つかりません");
  const data = JSON.parse(ld[2].replaceAll(SITE + JA, url).replace("og-ja.jpg", page.og));
  const [article, crumbs] = data["@graph"];
  article.headline = meta.title;
  article.inLanguage = page.lang;
  crumbs.itemListElement[1].item = SITE + page.tool;
  crumbs.itemListElement[2].name = meta.crumb;
  html = html.replace(ld[0], () => ld[1] + JSON.stringify(data, null, 2) + ld[3]);

  swap(/<nav class="crumbs"[\s\S]*?<\/nav>/, `<nav class="crumbs" aria-label="${esc(meta.crumbs)}"><a href="/?lang=en">PATH</a><span aria-hidden="true">/</span><a href="/${page.tool}">Timeline Visualizer</a><span aria-hidden="true">/</span>${esc(meta.crumb)}</nav>`);
  swap(/<main>[\s\S]*?<\/main>/, `<main>\n${parts[2]}  </main>`);
  swap(/<nav class="site"[\s\S]*?<\/nav>/, `<nav class="site" aria-label="${esc(meta.footer)}">
      <a href="/?lang=en">PATH</a>
      <a href="/${page.tool}">Timeline Visualizer</a>
      <a href="/passage/en/">Passage</a>
      <a href="/privacy/">${esc(meta.privacy)}</a>
      <a href="/legal/?lang=en">${esc(meta.legal)}</a>
    </nav>`);
  swap(/<nav class="langs" aria-label="[^"]*">/, `<nav class="langs" aria-label="${esc(meta.language)}">`);
  swap(/ aria-current="page"/, "");
  swap(new RegExp(`<a href="/${page.dir}" lang="${page.lang}" hreflang="${page.lang}"`), `<a href="/${page.dir}" lang="${page.lang}" hreflang="${page.lang}" aria-current="page"`);

  const visible = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<nav class="langs"[\s\S]*?<\/nav>/, "");
  if (/[\u3040-\u30fa\u30fc-\u30ff]/.test(visible)) fail("日本語が残っています: " + visible.match(/.*[\u3040-\u30fa\u30fc-\u30ff].*/)[0].trim());
  return html;
}

const check = process.argv.includes("--check");
const outputs = PAGES.map((page) => ({ file: page.dir + "index.html", html: build(page) })); // 全部できてから書く
let stale = 0;
for (const { file, html } of outputs) {
  if (check) {
    if (!existsSync(path(file)) || readFileSync(path(file), "utf8") !== html) { stale++; console.error(file + " が古くなっています。"); }
  } else {
    mkdirSync(dirname(path(file)), { recursive: true });
    writeFileSync(path(file), html);
    console.log(file + " を作りました。");
  }
}
if (stale) { console.error("node scripts/build-timeline-how-to.mjs を実行してください。"); process.exit(1); }
if (check) console.log("各言語の記事は最新です。");
