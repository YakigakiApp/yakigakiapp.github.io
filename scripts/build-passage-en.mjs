#!/usr/bin/env node
/*
 * passage/index.html (日本語と英語が入っている) から、英語だけのページ
 * passage/en/index.html を作る。
 *
 *   node scripts/build-passage-en.mjs           作り直す
 *   node scripts/build-passage-en.mjs --check   最新かどうかだけ調べる (古ければ終了コード 1)
 *
 * class="lang-ja" の要素を取り除き、画像と代替テキストを data-en / data-alt-en に差し替え、
 * 検索向けの設定を英語ページのものにする。題名と説明文は script.js の英文から取る。
 * 置き換え先が見つからないときや、日本語が残ったときは、何も書かずに止まる。
 *
 * このフォルダは公開されない (公開するフォルダは README の一覧だけ)。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const path = (relative) => fileURLToPath(new URL("../" + relative, import.meta.url));
const OUT = path("passage/en/index.html");
const JA_URL = "https://path-biz.com/passage/";
const EN_URL = JA_URL + "en/";

function fail(message) {
  console.error("英語ページを作れませんでした: " + message);
  process.exit(1);
}

let html = readFileSync(path("passage/index.html"), "utf8");
const script = readFileSync(path("script.js"), "utf8");

/** script.js の「legal ? (…) : (english ? '英文' : '和文')」から Passage の英文を取る */
function english(name) {
  const found = script.match(new RegExp(`const ${name} = legal\\n.*\\n\\s*: \\(english \\? '([^'\\\\]+)' : `));
  if (!found) fail(`script.js に英語の ${name} が見つかりません`);
  return found[1];
}
const title = english("title");
const description = english("description");

const escAttr = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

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

/* ---- 日本語の要素を、入れ子も含めて丸ごと取り除く ---- */
const jaOpen = /<([a-z0-9]+)(?=\s)[^<>]*\sclass="(?:[^"]*\s)?lang-ja(?:\s[^"]*)?"[^<>]*>/;
const bodyAt = html.indexOf(">", html.indexOf("<body ")) + 1;
const head = html.slice(0, bodyAt);
let body = html.slice(bodyAt);
for (let open; (open = jaOpen.exec(body)); ) {
  const tags = new RegExp(`<(/?)${open[1]}(?=[\\s>])[^<>]*>`, "g");
  tags.lastIndex = open.index;
  let depth = 0, tag;
  while ((tag = tags.exec(body))) if ((depth += tag[1] ? -1 : 1) === 0) break;
  if (!tag) fail(`${open[0]} の閉じタグがありません`);
  body = body.slice(0, open.index) + body.slice(tags.lastIndex);
}

/* ---- 画像と代替テキスト ---- */
body = body.replace(/<(?:img|source)\s[^<>]*\sdata-[^<>]*>/g, (tag) => {
  const src = tag.match(/\sdata-en="([^"]+)"/)?.[1];
  const alt = tag.match(/\sdata-alt-en="([^"]+)"/)?.[1];
  if (/\sdata-ja="/.test(tag) && !src) fail(`英語の画像がありません: ${tag}`);
  if (/\sdata-alt-ja="/.test(tag) && !alt) fail(`英語の代替テキストがありません: ${tag}`);
  if (src && !existsSync(path(src.slice(1)))) fail(`画像がありません: ${src}`);
  if (src) tag = tag.replace(/(\s(?:src|srcset)=")[^"]*"/, (_, start) => start + src + '"');
  if (alt) tag = tag.replace(/(\salt=")[^"]*"/, (_, start) => start + alt + '"');
  return tag.replace(/\sdata-(?:alt-)?(?:ja|en)="[^"]*"/g, "");
});
html = head + body;

/* ---- head ---- */
swap('<html lang="ja">', '<html lang="en" data-fixed-lang="en">\n' +
  "<!-- 自動で作ったファイルです。直接編集せず、../index.html を直してから\n" +
  "     node scripts/build-passage-en.mjs を実行してください。 -->");
swap('<body class="lang-ja passage-page">', '<body class="lang-en passage-page">');
html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${escAttr(title)}</title>`);
setAttr('<meta name="description"', "content", description);
setAttr('<meta property="og:title"', "content", title);
setAttr('<meta property="og:description"', "content", description);
setAttr('<meta name="twitter:title"', "content", title);
setAttr('<meta name="twitter:description"', "content", description);
setAttr('<meta property="og:locale"', "content", "en_US");
setAttr('<meta property="og:locale:alternate"', "content", "ja_JP");
setAttr('<meta property="og:url"', "content", EN_URL);
setAttr('<link rel="canonical"', "href", EN_URL);

html = html.replace(/(<script type="application\/ld\+json">\n)([\s\S]*?)(\n<\/script>)/, (_, open, json, close) => {
  const data = JSON.parse(json.replaceAll(JA_URL, EN_URL));
  for (const node of data["@graph"]) {
    if (node["@type"] === "WebPage") {
      node.name = title;
      node.inLanguage = "en";
    }
    if (node["@type"] === "WebPage" || node["@type"] === "MobileApplication") node.description = description;
  }
  return open + JSON.stringify(data, null, 2) + close;
});

/* ---- 言語の切り替え。JS が起動時に付けるのと同じ状態にしておく ---- */
swap('hreflang="ja" class="active" aria-current="true">JP</a>', 'hreflang="ja">JP</a>');
swap('hreflang="en">EN</a>', 'hreflang="en" class="active" aria-current="true">EN</a>');

/* ---- 行き先。英語のページや英語表示があるものは、そちらへ ---- */
swap('href="/" data-lang-link="hub"', 'href="/?lang=en" data-lang-link="hub"', 2);
swap('href="/timeline-visualizer/" data-lang-link="timeline"', 'href="/timeline-visualizer/en/" data-lang-link="timeline"', 2);
swap('href="/ratiofit/" data-lang-link="ratiofit"', 'href="/ratiofit/en/" data-lang-link="ratiofit"', 3);
swap('href="/legal/" data-lang-link="legal"', 'href="/legal/?lang=en" data-lang-link="legal"');
swap('<a href="/privacy/">プライバシー情報 / Privacy</a>', '<a href="/privacy/">Privacy information</a>');
// 評価は日本のストアの数字なので、国は日本のまま、表示だけ英語にする。
// レビューのリンクは、日本語の原文が見られるように変えない。
swap('<a href="https://apps.apple.com/jp/app/id6761323054"><span class="proof-rating-store">',
  '<a href="https://apps.apple.com/jp/app/id6761323054?l=en-US"><span class="proof-rating-store">');
swap('&amp;hl=ja&amp;gl=JP"><span class="proof-rating-store">', '&amp;hl=en&amp;gl=JP"><span class="proof-rating-store">');

/* ---- 日本語が残っていないか。コメントと、JSON-LD 以外のスクリプトは除く ---- */
const visible = html
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/<script(?! type="application\/ld\+json")[^>]*>[\s\S]*?<\/script>/g, "");
const left = visible.split("\n").filter((line) => /lang-ja|[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(line));
if (left.length) fail("日本語が残っています\n" + left.join("\n"));

if (process.argv.includes("--check")) {
  if (!existsSync(OUT) || readFileSync(OUT, "utf8") !== html) {
    console.error("英語ページが古くなっています。node scripts/build-passage-en.mjs を実行してください。");
    process.exit(1);
  }
  console.log("英語ページは最新です。");
} else {
  mkdirSync(path("passage/en/"), { recursive: true });
  writeFileSync(OUT, html);
  console.log("passage/en/index.html を作りました。");
}
