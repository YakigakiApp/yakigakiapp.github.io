#!/usr/bin/env node
/*
 * timeline-visualizer/index.html (日本語) から、英語ページ
 * timeline-visualizer/en/index.html を作る。
 *
 *   node scripts/build-timeline-en.mjs           作り直す
 *   node scripts/build-timeline-en.mjs --check   最新かどうかだけ調べる (古ければ終了コード 1)
 *
 * 動きも見た目も元のファイルのまま、JS 実行前の HTML を英語にし、検索向けの設定と
 * 相対パスを 1 階層下に合わせる。英文は元のファイルの辞書 I18N.en から取る。
 * 置き換え先が見つからないときや、日本語が残ったときは、何も書かずに止まる。
 *
 * このフォルダは公開されない (公開するフォルダは README の一覧だけ)。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("../timeline-visualizer/index.html", import.meta.url));
const OUT = fileURLToPath(new URL("../timeline-visualizer/en/index.html", import.meta.url));
const JA_URL = "https://path-biz.com/timeline-visualizer/";
const EN_URL = JA_URL + "en/";

function fail(message) {
  console.error("英語ページを作れませんでした: " + message);
  process.exit(1);
}

let html = readFileSync(SRC, "utf8");

const dictSource = html.match(/^const I18N = (\{\n[\s\S]*?\n\});$/m);
if (!dictSource) fail("辞書 I18N が見つかりません");
const en = new Function("return " + dictSource[1])().en;

function t(key) {
  if (typeof en[key] !== "string") fail(`辞書の en に "${key}" がありません`);
  return en[key];
}
const escText = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s) => escText(s).replace(/"/g, "&quot;");

/** ちょうど count か所あるはずの文字列を置き換える。数が違えば、元の書き方が変わっている */
function swap(from, to, count = 1) {
  const found = html.split(from).length - 1;
  if (found !== count) fail(`${JSON.stringify(from)} が ${found} か所あります (${count} か所のはず)`);
  html = html.replaceAll(from, () => to);
}
/** 1 つだけあるはずのタグの属性を差し替える */
function setAttr(tagStart, attr, value) {
  const at = html.indexOf(tagStart);
  if (at < 0 || html.indexOf(tagStart, at + 1) >= 0) fail(`${tagStart} が 1 つに決まりません`);
  const end = html.indexOf(">", at) + 1;
  const tag = html.slice(at, end);
  const next = tag.replace(new RegExp(`(\\s${attr}=")[^"]*"`), (_, head) => head + escAttr(value) + '"');
  if (next === tag) fail(`${tagStart} の ${attr} を差し替えられません`);
  html = html.slice(0, at) + next + html.slice(end);
}

/* ---- head ---- */
swap('<html lang="ja">', '<html lang="en">\n' +
  "<!-- 自動で作ったファイルです。直接編集せず、../index.html を直してから\n" +
  "     node scripts/build-timeline-en.mjs を実行してください。 -->");
html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${escText(t("meta.title"))}</title>`);
setAttr('<meta name="description"', "content", t("meta.description"));
setAttr('<meta property="og:title"', "content", t("meta.title"));
setAttr('<meta property="og:description"', "content", t("meta.ogDescription"));
setAttr('<meta name="twitter:title"', "content", t("meta.title"));
setAttr('<meta name="twitter:description"', "content", t("meta.ogDescription"));
setAttr('<meta property="og:locale"', "content", "en_US");
setAttr('<meta property="og:url"', "content", EN_URL);
setAttr('<link rel="canonical"', "href", EN_URL);
setAttr('<meta property="og:image" ', "content", JA_URL + "og-en.jpg");

html = html.replace(/(<script type="application\/ld\+json">\n)([\s\S]*?)(\n<\/script>)/, (_, open, json, close) => {
  const data = JSON.parse(json.replaceAll(JA_URL, EN_URL));
  for (const node of data["@graph"]) {
    if (node["@type"] === "WebPage") {
      node.name = t("meta.title");
      node.inLanguage = "en";
    }
    if (node["@type"] === "WebPage" || node["@type"] === "WebApplication") node.description = t("meta.description");
  }
  return open + JSON.stringify(data, null, 2) + close;
});

/* ---- 1 階層下から見た相対パス ---- */
swap('src="../path/flight-transition.js"', 'src="../../path/flight-transition.js"');
swap('href="vendor/maplibre-gl-', 'href="../vendor/maplibre-gl-');
swap('src="vendor/maplibre-gl-', 'src="../vendor/maplibre-gl-');
swap('src="promo-ja.jpg"', 'src="../promo-en.jpg"');
swap('"promo-ja.jpg"', '"../promo-ja.jpg"');
swap('"promo-en.jpg"', '"../promo-en.jpg"', 2);

/* ---- 本文。JS が起動時に入れるのと同じ英文を、初めから入れておく ---- */
html = html.replace(/<([a-z0-9]+)((?:\s[^<>]*)?\sdata-i18n="([^"]+)"[^<>]*)>[^<]*<\/\1>/g,
  (_, tag, attrs, key) => `<${tag}${attrs}>${escText(t(key))}</${tag}>`);
html = html.replace(/<p data-i18n-html="([^"]+)">[\s\S]*?<\/p>/g,
  (_, key) => `<p data-i18n-html="${key}">${t(key)}</p>`);
html = html.replace(/(\sdata-i18n-aria="([^"]+)"\s+aria-label=")[^"]*"/g,
  (_, head, key) => head + escAttr(t(key)) + '"');
setAttr('<button id="play"', "aria-label", t("player.playAria"));
setAttr('<img src="../promo-en.jpg"', "alt", t("promo.alt"));

/* ---- 行き先。英語のページがあるものは、そちらへ ---- */
swap('<a id="promo" href="https://path-biz.com"', '<a id="promo" href="https://path-biz.com/?lang=en"');
swap('<a href="/">PATH</a>', '<a href="/?lang=en">PATH</a>');
swap('<a href="/passage/">Passage</a>', '<a href="/passage/en/">Passage</a>');
swap('<a href="/ratiofit/">RatioFit</a>', '<a href="/ratiofit/en/">RatioFit</a>');
swap('    <a href="en/" lang="en" hreflang="en">English</a>\n', "");
swap('      <p class="ja-only"><a href="how-to/">くわしい使い方と、うまくいかないとき</a></p>\n', ""); // 記事は日本語だけ
swap('      <p class="ja-only"><a href="how-to/">使い方をくわしく見る</a></p>\n', "");
swap('    <a class="ja-only" href="how-to/">使い方</a>\n', "");
swap('<a href="/privacy/">プライバシー情報 / Privacy</a>', '<a href="/privacy/">Privacy information</a>');
swap('<a href="/legal/">特定商取引法に基づく表記 / Legal</a>', '<a href="/legal/?lang=en">Legal information</a>');

/* ---- 日本語が残っていないか。コメント・スタイル・スクリプトと、言語名の一覧は除く ---- */
const visible = html
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/<style>[\s\S]*?<\/style>/g, "")
  .replace(/<script(?! type="application\/ld\+json")[^>]*>[\s\S]*?<\/script>/g, "")
  .replace(/<select id="lang"[\s\S]*?<\/select>/, (s) => s.replace(/<option[\s\S]*?<\/option>/g, ""));
const left = visible.split("\n").filter((line) => /[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(line));
if (left.length) fail("日本語が残っています\n" + left.join("\n"));

if (process.argv.includes("--check")) {
  if (!existsSync(OUT) || readFileSync(OUT, "utf8") !== html) {
    console.error("英語ページが古くなっています。node scripts/build-timeline-en.mjs を実行してください。");
    process.exit(1);
  }
  console.log("英語ページは最新です。");
} else {
  mkdirSync(fileURLToPath(new URL(".", new URL("../timeline-visualizer/en/index.html", import.meta.url))), { recursive: true });
  writeFileSync(OUT, html);
  console.log("timeline-visualizer/en/index.html を作りました。");
}
