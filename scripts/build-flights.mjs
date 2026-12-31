#!/usr/bin/env node
/*
 * フライトのページ flight-log-visualizer/ (日本語と英語) を、timeline-visualizer/index.html
 * から作る。
 *
 *   node scripts/build-flights.mjs                 作り直す
 *   node scripts/build-flights.mjs --check         最新かどうかだけ調べる (古ければ終了コード 1)
 *   node scripts/build-flights.mjs --trial <場所>  試用版 (検索に出さず、計測と広告を外した 1 ページ) を書き出す
 *
 * 地図・再生・動画・画像の仕組みは Timeline Visualizer のものをそのまま使い、違う所だけを
 * ここで差し替える。向こうの直しは、作り直せばこちらにも入る。差し替える場所の書き方が
 * 変わっていたら、何も書かずに止まるので、ここも合わせて直す。
 *
 *   flights/strings.mjs  違う言葉 (5 言語)
 *   flights/colors.mjs   配色 (明るい地図と暗い地図)
 *   flights/parse.js     CSV を読んで、フライトを経路にする
 *   flights/labels.js    空港の印と名札
 *   flights/demo.js      見本のフライト
 *   build-airports.mjs   空港の位置の表 (flight-log-visualizer/airports.js) を作る
 *
 * このフォルダは公開されない。
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { englishPage, fail } from "./english-page.mjs";
import { DAY, MAP_COLORS, NIGHT, SHADE, VEIL } from "./flights/colors.mjs";
import { STRINGS } from "./flights/strings.mjs";

// ページの名前と場所。変えるときはここと、上のフォルダの名前
const NAME = "Flight Log Visualizer";
const SLUG = "flight-log-visualizer";
const URL_JA = `https://path-biz.com/${SLUG}/`;

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const read = (path) => readFileSync(here(path), "utf8");
const trial = process.argv.includes("--trial") ? process.argv[process.argv.indexOf("--trial") + 1] : null;

let html = read("../timeline-visualizer/index.html");

/** ちょうど count か所あるはずの文字列を置き換える */
function swap(from, to, count = 1) {
  const found = html.split(from).length - 1;
  if (found !== count) fail(`${JSON.stringify(from.slice(0, 120))} が ${found} か所あります (${count} か所のはず)`);
  html = html.replaceAll(from, () => to);
}
/** from から to の手前までを置き換える。どちらも 1 か所だけにあること */
function cut(from, to, text = "") {
  const a = html.indexOf(from), b = html.indexOf(to, a);
  if (a < 0 || b < 0 || html.indexOf(from, a + 1) >= 0) fail(`${JSON.stringify(from)} から ${JSON.stringify(to)} までが決まりません`);
  html = html.slice(0, a) + text + html.slice(b);
}
const escText = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s) => escText(s).replace(/"/g, "&quot;");

/* ---- 使い方の記事、よくある質問、共有したときの画像は、タイムラインのもの。こちらには出さない ---- */
swap('<meta name="robots" content="index, follow, max-image-preview:large" />\n', "");
cut('<meta property="og:image" content=', '<meta name="twitter:card"');
swap('<meta name="twitter:card" content="summary_large_image" />', '<meta name="twitter:card" content="summary" />');
swap('      <p class="guide"><a href="how-to/" data-guide data-i18n="guide.full">くわしい使い方と、うまくいかないとき</a></p>\n', "");
swap('    <a href="how-to/" data-guide data-i18n="guide.name">使い方</a>\n', "");
cut('    <details class="howto">\n      <summary><h2 data-i18n="faq.h">', "  </section>\n\n  <!-- ファイルを読むと出てくる、操作のすべて。");
cut("/** 使い方の記事の置き場所", "/**\n * 言語タグ (", "\n");
cut("  // 使い方の記事は言語ごとに別のページ。", "  // Passage のバナー画像も言語に合わせて差し替える。");
swap("  .howto a { color: var(--ink); text-underline-offset: 3px; }\n  .howto .guide { margin-top: 6px; }\n", "");
html = html.replace(/^    "(guide|faq)\.[^"]*": .*\n/gm, "");

/* ---- 言葉 ---- */
const langs = Object.keys(STRINGS);
const keys = Object.keys(STRINGS.ja);
for (const lang of langs) {
  const mine = Object.keys(STRINGS[lang]);
  if (mine.length !== keys.length || mine.some((k) => !keys.includes(k))) fail(`strings.mjs の ${lang} のキーが ja と揃っていません`);
}
const words = (lang) => Object.fromEntries(Object.entries(STRINGS[lang]).map(([k, v]) => [k, v.replaceAll("{NAME}", NAME)]));
const ja = words("ja");
for (const lang of langs) {
  const mark = `\n  ${/-/.test(lang) ? JSON.stringify(lang) : lang}: {\n`, at = html.indexOf(mark, html.indexOf("const I18N = {"));
  if (at < 0) fail(`辞書の ${lang} が見つかりません`);
  const end = html.indexOf("\n  },\n", at);
  let block = html.slice(at + mark.length, end);
  const extra = [];
  for (const [key, value] of Object.entries(words(lang))) {
    const line = new RegExp(`^(    ${JSON.stringify(key).replaceAll(".", "\\.")}: )"(?:[^"\\\\]|\\\\.)*",?$`, "m");
    if (line.test(block)) block = block.replace(line, (_, head) => `${head}${JSON.stringify(value)},`);
    else extra.push(`    ${JSON.stringify(key)}: ${JSON.stringify(value)},`);
  }
  html = html.slice(0, at + mark.length) + extra.join("\n") + "\n\n" + block + html.slice(end);
}

/* ---- head ---- */
const setMeta = (tag, value) => {
  const line = new RegExp(`(${tag} content=")[^"]*"`);
  if (!line.test(html)) fail(`${tag} が見つかりません`);
  html = html.replace(line, (_, head) => `${head}${escAttr(value)}"`);
};
html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${escText(ja["meta.title"])}</title>`);
setMeta('<meta name="description"', ja["meta.description"]);
setMeta('<meta property="og:title"', ja["meta.title"]);
setMeta('<meta property="og:description"', ja["meta.ogDescription"]);
setMeta('<meta name="twitter:title"', ja["meta.title"]);
setMeta('<meta name="twitter:description"', ja["meta.ogDescription"]);
html = html.replace(/(<script type="application\/ld\+json">\n)([\s\S]*?)(\n<\/script>)/, (_, open, json, close) => {
  const data = JSON.parse(json);
  for (const node of data["@graph"]) {
    if (node["@type"] === "WebPage") Object.assign(node, { name: ja["meta.title"], description: ja["meta.description"] });
    if (node["@type"] === "BreadcrumbList") node.itemListElement[1].name = NAME;
    if (node["@type"] === "WebApplication") Object.assign(node, { name: NAME, description: ja["meta.description"], featureList: [
      "Visualize a flight log on a map (CSV from myFlightradar24, Flighty or OpenFlights)",
      "Replay flights in the order they were flown",
      "Show departure and arrival airports",
      "Count up the distance flown",
      "Save the map as an image",
      "Export the playback as an MP4 video",
      "Process the selected file locally in the browser",
    ] });
  }
  return open + JSON.stringify(data, null, 2) + close;
});
html = html.replaceAll("https://path-biz.com/timeline-visualizer/", URL_JA);
swap("<!DOCTYPE html>\n", "<!DOCTYPE html>\n<!-- 自動で作ったファイルです。直接編集せず、../timeline-visualizer/index.html か ../scripts/flights/ を\n" +
  "     直してから node scripts/build-flights.mjs を実行してください。 -->\n");
swap("     英語ページ en/index.html は、このファイルから scripts/build-timeline-en.mjs で作る。\n     ここを直したら、必ず作り直して一緒にコミットする。 -->", "     英語ページ en/index.html も、同じ scripts/build-flights.mjs が作る。 -->");
swap("読み込んだタイムラインのファイルは", "読み込んだ CSV のファイルは");

/* ---- 地図の部品とバナーは、Timeline Visualizer のフォルダのものを使う ---- */
swap('href="vendor/maplibre-gl-', 'href="../timeline-visualizer/vendor/maplibre-gl-');
// 表の形が変わったあとに、端末に残った古い表と組み合わさらないよう、中身から作った版を付けて読む
const AIRPORTS = `airports.js?v=${createHash("sha256").update(read(`../${SLUG}/airports.js`)).digest("hex").slice(0, 8)}`;
swap('<script src="vendor/maplibre-gl-', `<script src="${AIRPORTS}"></script>\n<script src="../timeline-visualizer/vendor/maplibre-gl-`);
swap('src="promo-ja.jpg"', 'src="../timeline-visualizer/promo-ja.jpg"');
swap('"promo-ja.jpg"', '"../timeline-visualizer/promo-ja.jpg"');
swap('"promo-en.jpg"', '"../timeline-visualizer/promo-en.jpg"', 2);
swap('passageStore("timeline-visualizer")', `passageStore("${SLUG}")`);
swap('passageStore("timeline-visualizer-video")', `passageStore("${SLUG}-video")`);
// 案内を閉じたことは、Timeline Visualizer と別に覚える
swap('"tv-passage-closed"', `"${SLUG}-passage-closed"`);
swap('const SHARE_BRAND = "path-biz.com/timeline-visualizer"', `const SHARE_BRAND = "path-biz.com/${SLUG}"`);

/* ---- 配色 ---- */
function recolor(open, colors) { // :root の色の変数を入れ替え、無いものは足す
  const a = html.indexOf(open), b = html.indexOf("\n  }\n", a);
  if (a < 0 || b < 0) fail(`${open} が見つかりません`);
  let block = html.slice(a, b);
  for (const [name, value] of Object.entries(colors)) {
    const line = new RegExp(`^(    --${name}: +)[^;]+;`, "m");
    if (line.test(block)) block = block.replace(line, (_, head) => `${head}${value};`);
    else block += `\n    --${name}: ${value};`;
  }
  html = html.slice(0, a) + block + html.slice(b);
}
recolor("  :root {\n", DAY);
recolor('  :root[data-map="night"] {\n', NIGHT);
swap('<meta name="theme-color" content="#fbfaf8" />', `<meta name="theme-color" content="${DAY.bg}" />`);
// 塗りつぶしたボタンと印は、文字の色ではなく、このページの色にする
swap("background: var(--ink); color: var(--field)", "background: var(--brand); color: var(--on-brand)", 9);
swap("::selection { background: var(--brand); color: var(--on-brand); }", "::selection { background: var(--ink); color: var(--field); }");
swap("#play:hover:not(:disabled) { border-color: var(--ink); background: var(--ink); }", "#play:hover:not(:disabled) { border-color: var(--brand); background: var(--brand); }");
swap("#play:hover:not(:disabled)::before { border-left-color: var(--field); }", "#play:hover:not(:disabled)::before { border-left-color: var(--on-brand); }");
swap("#play.playing:hover::before { background: var(--field); box-shadow: 7px 0 0 var(--field); }", "#play.playing:hover::before { background: var(--on-brand); box-shadow: 7px 0 0 var(--on-brand); }");
swap("    background: var(--ink) url(", "    background: var(--brand) url(");
swap("::-webkit-progress-value { background: var(--ink); }", "::-webkit-progress-value { background: var(--brand); }");
swap("::-moz-progress-bar { background: var(--ink); }", "::-moz-progress-bar { background: var(--brand); }");
swap("stroke='%231c2333'", `stroke='%23${NIGHT["on-brand"].slice(1)}'`);
swap('rx="7" fill="var(--ink)" />', 'rx="7" fill="var(--brand)" />');
swap('21.5 4 24.5z" fill="var(--field)" />', '21.5 4 24.5z" fill="var(--on-brand)" />');
swap('stroke="var(--ink)" stroke-width="1.4" />', 'stroke="var(--brand)" stroke-width="1.4" />');
swap("fill='%2317191d'", `fill='%23${DAY.brand.slice(1)}'`);
swap("21.5 4 24.5z' fill='%23fff'", `21.5 4 24.5z' fill='%23${DAY["on-brand"].slice(1)}'`);
swap("stroke='%2317191d'", `stroke='%23${DAY.brand.slice(1)}'`);
html = html.replace(/rgba\(23, ?25, ?29,/g, `rgba(${SHADE},`).replaceAll("rgba(28, 35, 51,", `rgba(${VEIL},`);
swap("place-items: center; color: #333; }", "place-items: center; color: var(--ink); }");
cut("/** 暗い地図での、その層の色 */", "function paintMap(night) {", MAP_COLORS);
swap("night ? nightColor(layer, prop) : day);", "night ? nightColor(layer, prop) : dayColor(layer, prop, day));");
swap('    g.fillStyle = cssVar("field");\n    g.fillRect(0, y, W, h);', '    g.fillStyle = cssVar("bg");\n    g.fillRect(0, y, W, h);');

/* ---- 本文 ---- */
swap("  .editor select { font-size: 12px; }\n", `  .editor select { font-size: 12px; }
  .airport-tags { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  [data-i18n-html^="howto."] + [data-i18n-html^="howto."] { margin-top: 6px; }
  /* フライトには自宅も日常の移動も無く、手段は飛行機だけ。関係のない操作は出さない */
  .only, #hide-hint, #legend-section, #edit-fold, [data-pick="7"], [data-pick="30"] { display: none !important; }
`);
swap("<h1>Timeline Visualizer</h1>", `<h1>${NAME}</h1>`);
swap('accept=".json,application/json"', // CSV の種類は、端末やファイルの来た道によって違う名前で届く
  'accept=".csv,text/csv,text/comma-separated-values,application/csv,application/vnd.ms-excel,text/plain,application/octet-stream"');
cut('      <div id="howto-ios">', '      <p class="note" data-i18n="howto.note">', ["fr24", "flighty", "openflights"].map((app) => `      <p data-i18n-html="howto.${app}.html"></p>\n`).join(""));
swap('    <section>\n      <h2 data-i18n="legend.h">', '    <section id="legend-section">\n      <h2 data-i18n="legend.h">');
swap('id="hide-home" checked />', 'id="hide-home" />');
// JS が起動時に入れるのと同じ文を、初めから入れておく
html = html.replace(/<([a-z0-9]+)((?:\s[^<>]*)?\sdata-i18n="([^"]+)"[^<>]*)>[^<]*<\/\1>/g,
  (all, tag, attrs, key) => (ja[key] === undefined ? all : `<${tag}${attrs}>${escText(ja[key])}</${tag}>`));
html = html.replace(/<p data-i18n-html="([^"]+)">[\s\S]*?<\/p>/g,
  (all, key) => (ja[key] === undefined ? all : `<p data-i18n-html="${key}">${ja[key]}</p>`));

/* ---- 再生の設定 ----
 * 倍率、滞在を飛ばす、現在地を追う、縮尺、なめらかさ、誤差の除去、区間をつなぐ、は
 * 細かい位置の記録のためのもので、1 便を 1 本の線で描くフライトでは意味が無いか、
 * 飛んでいない距離まで数えてしまう。速さの 3 択だけを、再生ボタンのそばに置く。
 */
cut('    <details class="fold" id="settings-fold">', '    <details class="fold" id="edit-fold">');
swap('      <div id="clock"></div>\n', `      <div id="clock"></div>
      <div id="pace" role="group" data-i18n-aria="player.speed" aria-label="${escAttr(ja["player.speed"])}">
${["slow", "normal", "fast"].map((key) => `        <button type="button" data-pace="${key}" aria-pressed="${key === "normal"}" data-i18n="pace.${key}">${escText(ja[`pace.${key}`])}</button>`).join("\n")}
      </div>
`);
swap("  #elapsed:empty { display: none; }\n", `  #elapsed:empty { display: none; }
  #pace { display: flex; justify-content: center; gap: 4px; margin-top: 8px; }
  #pace button {
    min-width: 68px; padding: 6px 10px; border: 0; border-radius: 999px;
    background: none; color: var(--ink-2); font: inherit; font-size: 12px; cursor: pointer;
  }
  #pace button:hover { color: var(--ink); }
  #pace button[aria-pressed=true] { background: var(--sunken); color: var(--ink); font-weight: 600; }
`);
html = html.replace(/^    "(player\.(speed\.|skip|follow|zoom|hold|scale|hint)|options\.|settings\.|status\.(gapsConnected|despiked))[^"]*": .*\n/gm, "");
swap(' speedEl = $("speed"), clockEl', " clockEl");
swap(`const smoothEl = $("smooth"), despikeEl = $("despike"), followEl = $("follow"), connectEl = $("connect");
const gapStyleEl = $("gap-style");
const skipEl = $("skip"), holdEl = $("hold"), exportBtn`, "const exportBtn");
swap('const zoomAutoEl = $("zoom-auto"), zoomFixedEl = $("zoom-fixed"), scaleEl = $("scale");\n', "");
cut('smoothEl.addEventListener("change", render);', 'exportBtn.addEventListener("click", exportJSON);');
swap("  if (!smoothEl.checked) return 0;\n", "");
swap("  const rounds = !smoothEl.checked || total > 30000 ?", "  const rounds = total > 30000 ?");
swap("const points = despikeEl.checked && !track.straight ? despike(track.points).points : track.points;", "const points = track.points;");
swap("  if (analysis && analysis.despiked === despikeEl.checked) return analysis;", "  if (analysis) return analysis;");
swap("  return analysis = { despiked: despikeEl.checked, homes,", "  return analysis = { homes,");
cut("  // 飛び値の除去は絞り込んだ後にかける。", "  const { tracks: whole, total, thinned, original } = thin(selected);", "  const selected = raw;\n");
cut("  state.gaps = !connectEl.checked ?", "  // 統計 (距離は間引く前の", "  state.gaps = new Array(view.length).fill(null); // 便と便の間は飛んでいないので、つながない\n\n");
cut("/** 選択中の補完線に凡例の見本を合わせる */", "/** state.statusInfo から状態表示の文言を");
cut('  if (info.gapsCount) notes.push(t("status.gapsConnected"', "  if (info.thinned) notes.push(");
cut("  if (followEl.checked && !(autoSpeed() && zoomAutoEl.checked)) {", "  if (anim.camFrom) {\n    const from = nearCam(", "  cam = showCamera(anim.play);\n");
swap('gapStyleEl.value === "solid" ? 0 : 5 * ratio', "0");
swap("  updateGapStyleLabel();\n", "");
swap("    thinned, original, removed, rawPoints,\n", "    thinned, original,\n");
cut("  if (info.removed) {\n", "  if (info.unknownCount)");
swap("  removed: 0,      // 計測誤差として除去した地点数\n", "");
cut("/** 追尾中に縮尺を決めている leg。", "/** つまみより左を再生済みの色で塗る。");
cut("const SKIP_AFTER_MS = ", "// 補完線でつないだ空白のうち、");
cut("/** 経路をまたぐ空白が、移動ではなく滞在か */", "/** 再生を dt (ms) だけ進める。");
swap('/** 速度を「おまかせ」で流しているか。選んだときは、実際の時間に比例した再生になる */\nconst autoSpeed = () => speedEl.value === "auto";\n', `/** 速さの 3 択。ふつうを 1 とした倍率で、動画も同じ速さで作る */
const PACES = { slow: 2 / 3, normal: 1, fast: 3 / 2 };
let pace = PACES.normal;
`);
swap("  if (sc.flash && autoSpeed()) {", "  if (sc.flash) {");
cut("  if (autoSpeed()) {\n    anim.play = Math.min(show.total, anim.play + dt);", "  anim.index = indexAt(anim.t);\n  return anim.play >= show.total;", `  anim.play = Math.min(show.total, anim.play + dt * pace);
  anim.t = anim.play >= show.moveEnd ? anim.t1 : timeAtPlay(anim.play);
`);
cut("  // 追尾の縮尺が動いている間は時間を止める。", "  // 人に任せたカメラは、", "  const done = advance(dt);\n\n");
swap('  elapsedEl.textContent = autoSpeed() ? `${clock(at)} / ${clock(show.total)}` : "";\n', "  elapsedEl.textContent = `${clock(at / pace)} / ${clock(show.total / pace)}`;\n");
swap("  const span = autoSpeed() ? at / show.total : anim.resting ? Number(anim.finished) : (anim.t - anim.t0) / (anim.t1 - anim.t0);\n  seekEl.value = Math.round(span * 1000);", "  seekEl.value = Math.round((at / show.total) * 1000);");
swap("anim.play = autoSpeed() ? 0 : playAtTime(anim.t0);", "anim.play = 0;");
cut("  if (autoSpeed()) {\n    anim.play = at * show.total;", "  anim.index = indexAt(anim.t);\n  anim.camFrom = null;", `  anim.play = at * show.total;
  anim.t = anim.play >= show.moveEnd ? anim.t1 : timeAtPlay(anim.play);
`);
swap("    if (followEl.checked) { followEl.checked = false; syncFollowUI(); }\n", "");
cut("/*\n * 止まっている間に変えた縮尺は、追尾のものとして引き継ぐ。", "/* ============================================================\n * 端末と、保存できないときの案内");
cut("// 追尾・縮尺・速度の決め方を変えたら、", "/* ============================================================\n * 狭い画面での上下比率", `const paceBtns = [...document.querySelectorAll("[data-pace]")];
for (const btn of paceBtns) btn.addEventListener("click", () => {
  pace = PACES[btn.dataset.pace];
  for (const b of paceBtns) b.setAttribute("aria-pressed", String(b === btn));
  drawClock(0, true); // 残りの長さも変わる
});

`);
swap("    speed: speedEl.value, center:", "    center:");
swap('    speedEl.value = "auto";\n', "");
swap("    speedEl.value = back.speed;\n", "");
swap("  const count = Math.ceil(((show.total + FILM_HOLD_MS) / 1000) * FILM_FPS)", "  const length = show.total / pace, count = Math.ceil(((length + FILM_HOLD_MS) / 1000) * FILM_FPS)");
swap("      anim.resting = ms >= show.total;\n      anim.play = Math.min(ms, show.total);", "      anim.resting = ms >= length;\n      anim.play = Math.min(ms * pace, show.total);");

/* ---- 線の太さ ----
 * 同じ 2 つの空港の間を飛んだ回数で太くする。後の便ほど太い線を、前の便の上に重ねて
 * 描くので、再生が進むほど、よく飛ぶ路線が太く育つ。
 */
swap("const TRAIL_FLOATS = 10;\n", `const TRAIL_FLOATS = 11;
/*
 * 同じ路線 (往復は合わせる) の何便目かで決める、線の太さの倍率。はじめの数便で違いが
 * 分かり、その先はゆるやかに増えて、ROUTE_FULL 便で止まる。いちばん太くても空港の印
 * からはみ出さない。
 */
const ROUTE_FAT = 2, ROUTE_FULL = 30;
const routeFat = (n) => Math.round(10 + 10 * (ROUTE_FAT - 1) * Math.min(1, Math.log(n) / Math.log(ROUTE_FULL))) / 10;
`);
swap("    for (const sc of show.scenes) for (const part of sc.parts) {\n      part.laps =", `    const flown = new Map(); // 路線 → ここまでに飛んだ回数
    for (const sc of show.scenes) for (const part of sc.parts) {
      const { from, to } = view[part.s].flight, route = from < to ? from + to : to + from;
      flown.set(route, (flown.get(route) || 0) + 1);
      part.fat = routeFat(flown.get(route));
      part.laps =`);
swap("          // 両端の升目と手段を 1 つの数に畳む (52 ビットなので、まず衝突しない)", "          // 両端の升目と手段と太さを 1 つの数に畳む (52 ビットなので、まず衝突しない)");
swap("          let h1 = kind, h2 = kind;", "          let h1 = kind + part.fat * 100, h2 = h1;");
swap("len * (to - from), kind, gap ? 1 : 0);", "len * (to - from), kind, gap ? 1 : 0, part.fat);");
swap("attribute vec2 a_kind; // 移動手段の番号、補完した区間か", "attribute vec3 a_kind; // 移動手段の番号、補完した区間か、太さの倍率");
swap("varying float v_along; varying float v_scale;", "varying float v_along; varying float v_scale; varying float v_half;", 2);
swap("        float r = u_half + 1.0 + u_glow;", "        v_half = u_half * a_kind.z;\n        float r = v_half + 1.0 + u_glow;");
swap("      uniform float u_half; uniform float u_dash;", "      uniform float u_dash;");
swap("(d - u_half) / u_glow", "(d - v_half) / u_glow");
swap("(u_dash > 0.0 ? u_half : u_half * (1.0 - 0.2 * gap))", "(u_dash > 0.0 ? v_half : v_half * (1.0 - 0.2 * gap))");
swap('"a_kind", 2, stride, 32, 1)', '"a_kind", 3, stride, 32, 1)');

/* ---- 読み込み ---- */
swap("Timeline Visualizer map initialisation failed.", `${NAME} map initialisation failed.`);
cut("const READ_BYTES = ", "/* ============================================================\n * 日付索引 / 絞り込み", read("flights/parse.js") + "\n");
cut("    const segments = await readSegments(file", "  } catch (err) {\n    const key = readErrorKey(err);", `    await tick(t("status.loading", { mb: mb(file.size) }));
    if (file.size > 20 * 1048576) throw new UnreadableFile("err.badJson"); // 何万便あっても、ここまで大きくはならない
    const text = await file.text(), table = readFlightTable(text);
    if (!table) throw new UnreadableFile(!text.trim() ? "err.empty" : /"(semanticSegments|timelinePath)"/.test(text) ? "err.timeline" : "err.badJson");
    await tick(t("status.building"));
    parsed = parseFlights(table);
`);
swap(`    setStatus(t("err.noTracks"), true);`, `    setStatus([t("err.noTracks"), ...lostFlights(parsed)].join(" "), true);`);
swap(`  setRange("30"); // 初期表示は直近 30 日。全期間だと初回描画が重くなりがちなため`, `  setRange(hasTripYear() ? "trips" : "all");`);
swap("/** 読んだ記録に入れ替える。", `/** 地図に出せなかった便があれば、その説明 */
function lostFlights({ skipped, lost, canceled, unknownAirports }) {
  const count = (n) => n.toLocaleString(LOCALE), out = [];
  if (canceled) out.push(t("flights.canceled", { n: count(canceled) }));
  if (lost) out.push(t("flights.unknown", { n: count(lost), codes: unknownAirports.slice(0, 5).join(", ") }));
  if (skipped) out.push(t("flights.skipped", { n: count(skipped) }));
  return out;
}

/** 読んだ記録に入れ替える。`);
swap("  state.tracks = parsed.tracks;\n", "  state.tracks = parsed.tracks;\n  state.airports = parsed.airports;\n  state.left = parsed;\n");
swap("  hideEl.checked = true; // 見せたくない人が気づかずに見せてしまわないよう、いつも隠した状態から始める\n", "  hideEl.checked = false; // フライトの記録に自宅は出てこない\n");
swap("  demo: false,     // ", "  airports: new Map(), // 空港コード → 位置と街の名前\n  left: null,      // 読めなかった便の数 (parseFlights() の結果)\n  demo: false,     // ");
cut("/* ---- 見本 (デモ) ----", "async function playDemo() {", read("flights/demo.js") + "\n");
swap("adopt(parseTimeline(demoTimeline()), true);", "adopt(parseFlights(demoTable()), true);");
swap('if (IS_ANDROID) $("howto-ios").before($("howto-android"));\n', "");
swap("// 書き出し方は、今使っている端末のものを先に見せる\n", "");

/* ---- 期間 ----
 * 便は出発した日で数えるので、選ぶのは日付だけ。始めの日も終わりの日も、まる 1 日を含む。
 */
cut('      <div class="field">\n        <label for="from"', '    </details>\n\n    <details class="fold" id="edit-fold">', `      <div class="row">
${["from", "to"].map((id) => `        <div class="field">
          <label for="${id}" data-i18n="range.${id}">${escText(ja[`range.${id}`])}</label>
          <input type="date" id="${id}" />
        </div>`).join("\n")}
      </div>
`);
swap("  .row > input { flex: 1; min-width: 0; }\n  .row > select { flex: 0 0 92px; }\n", "  .row > .field { flex: 1; min-width: 0; }\n  .row > .field + .field { margin-top: 0; }\n");
html = html.replace(/^    "range\.(from|to)Aria": .*\n/gm, "");
cut("/*\n * 期間の時刻は 30 分刻みの一覧から選ぶ。", "/** 'YYYY-MM-DD' と 'HH:MM' を時刻へ。", 'const DAY_END_TIME = "24:00"; // 翌日の 0 時\n\n');
swap('const fromTimeEl = $("from-time"), toTimeEl = $("to-time");\nfillTimeOptions(fromTimeEl);\nfillTimeOptions(toTimeEl);\n', "");
swap('  fromTimeEl.value = "00:00";\n  toTimeEl.value = DAY_END_TIME;\n', "");
swap("// 日付と時刻を直接選んだときは、", "// 日付を直接選んだときは、");
swap("for (const el of [fromEl, toEl, fromTimeEl, toTimeEl]) {", "for (const el of [fromEl, toEl]) {");
cut('  const fromDay = fromEl.value || state.minDay;', "  // 日常の移動を除くときは、", `  let fromDay = fromEl.value || state.minDay, toDay = toEl.value || state.maxDay;
  if (fromDay > toDay) [fromEl.value, toEl.value] = [fromDay, toDay] = [toDay, fromDay]; // 逆に指定されたら入れ替える
  const fromMs = stampMs(fromDay, "00:00"), toMs = stampMs(toDay, DAY_END_TIME);

`);
swap(`    const from = new Date(TRIP_YEAR, 0, 1).getTime(), to = new Date(TRIP_YEAR + 1, 0, 1).getTime();
    if (!state.tracks.some((t) => t.end >= from && t.start < to)) { setNote("trips.noYear"); return; }
    onlyEl.checked = true;
  }
  await replay(pick);
}
`, `    if (!hasTripYear()) { setNote("trips.noYear"); return; }
  }
  await replay(pick);
}

const hasTripYear = () => state.tracks.some((t) => new Date(t.start).getFullYear() === TRIP_YEAR);
`);
swap('String(state.pick === pick && (pick !== "trips" || onlyEl.checked))', "String(state.pick === pick)");
swap("    : filterTracks(state.tracks, state.dayIndex, fromMs, toMs);", `    // 便は途中で切らない。出発した日がその期間にあるものを数える
    : state.tracks.filter((t) => t.start >= fromMs && t.start < toMs);`);
swap("      category: cur.category,\n      from: {", "      category: \"other\", // 便と便の間は、何で移動したか分からない\n      from: {");

/* ---- 数字と文字 ---- */
swap("    duration += Math.max(0, t.end - t.start);", "    duration += t.ms;");
swap("  state.stats = { hasView: view.length > 0,", "  const airports = new Set(view.flatMap((t) => [t.flight.from, t.flight.to])).size;\n  state.stats = { hasView: view.length > 0,");
swap("tracksCount: selected.length, pointsCount: total };", "tracksCount: selected.length, pointsCount: airports };");
swap("    trips: state.trips ? state.trips.list.length : 0 } : null;", "    trips: 0, flights: selected.length, airports } : null;");
swap("    tracksCount: selected.length, pointsCount: total,\n    gapsCount", "    tracksCount: selected.length, pointsCount: airports,\n    gapsCount");
swap(`  const notes = [t("status.tracksPoints", {
    tracks: info.tracksCount.toLocaleString(LOCALE), points: info.pointsCount.toLocaleString(LOCALE),
  })];`, "  const notes = [flightsCount(info.tracksCount), airportsCount(info.pointsCount), ...lostFlights(state.left)];");
swap("/** 今見ている期間。日付だけで書く */", `const flightsCount = (n) => t(n === 1 ? "flights.nOne" : "flights.n", { n: n.toLocaleString(LOCALE) });
const airportsCount = (n) => t(n === 1 ? "flights.airportsOne" : "flights.airports", { n: n.toLocaleString(LOCALE) });
/** フライトの数と期間。2026年のボタンで選んだときは、題名が期間を言う */
const flightsTitle = (n) => (state.pick === "trips" ? tripsTitle(n) : \`\${flightsCount(n)}  \${periodText()}\`);

/** 便の日付と区間 */
const flightRoute = ({ flight }) => \`\${flight.from} → \${flight.to}\`;
const flightDay = ({ start }) => dateRange(start, start);
/** 便名と日付。便名の無い便は日付だけ */
const flightTag = (track) => [track.flight.no, flightDay(track)].filter(Boolean).join(" · ");

/** 今見ている期間。日付だけで書く */`);
swap("function movingLabel() {\n  if (!state.trips) return dateRange(anim.t, anim.t);\n", `function movingLabel() {
  const now = flightNow(); // 一瞬で描く日は、区間を出しても読めない
  if (!state.trips) return now ? \`\${flightDay(now)}  \${flightRoute(now)}\` : flightDay(flightAt(anim.play));
`);
swap("    : state.trips ? tripsPeriod(state.trips.list.length) : periodText();\n  if (captionTextEl", "    : state.summary ? flightsTitle(state.summary.flights) : periodText();\n  if (captionTextEl");
swap(`  let text = fmtClock.format(new Date(anim.t));
  if (!anim.resting) text += \` · \${t("category." + currentCategory())}\`;
  if (followEl.checked && !autoSpeed() && !anim.resting) {
    const leg = state.legs[anim.leg];
    if (leg && leg.move > 0) text += \` \${Math.round((leg.dist / leg.move) * 3.6)}km/h\`;
    text += \` · z\${anim.zoom.toFixed(1)}\`;
  }
`, `  // 時刻は空港ごとの時計なので、飛んでいる途中の時刻は出さない
  const flying = anim.resting ? null : flightAt(anim.play);
  const text = flying ? \`\${flightDay(flying)}  \${flying.flight.cities.join(" → ")}  \${flying.flight.no}\`.trim() : dateRange(anim.t, anim.t);
`);
swap("  // 移動手段と、追尾の縮尺を決めている leg の実測速度を出す。なぜこの縮尺なのかを\n  // 画面で確かめられるようにしておく。\n", "");
swap("  if (state.pickingHome || state.demo) return; // 自宅を指しているときと見本では、経路の編集は開かない", "  return; // 手段は飛行機だけなので、直すものが無い");

/* ---- 便名: 地図の見出しでは距離の横に置き、狭い画面でも幅を広げない ---- */
swap('<b id="caption-meter"></b></span></button>', '<span id="caption-low"><b id="caption-meter"></b><small id="caption-no"></small></span></span></button>');
swap("  #caption b { display: block; margin-top: 2px;", `  #caption-low { display: flex; align-items: baseline; gap: 10px; margin-top: 2px; }
  #caption small { font-size: 12px; font-weight: 600; color: var(--ink-2); white-space: nowrap; }
  #caption small:empty { display: none; }
  #caption b {`);
swap('  if (captionTextEl.textContent !== text) captionTextEl.textContent = text;\n', `  if (captionTextEl.textContent !== text) captionTextEl.textContent = text;
  const no = moving && !state.pickingHome ? flightNow()?.flight.no || "" : "";
  if (captionNoEl.textContent !== no) captionNoEl.textContent = no;
`);
swap('captionMeterEl = $("caption-meter"),', 'captionMeterEl = $("caption-meter"), captionNoEl = $("caption-no"),');

/* ---- 場面と再生 ---- */
swap("    : (t) => Math.floor((solarMs(t.start, t.points[0].lng) - 3 * HOUR) / DAY_MS);", "    : (t) => dayKey(t.start - 3 * HOUR); // 時刻は、もう現地のものになっている");
swap("  maxZoom: 14, zoomStep: Infinity, maxMove: 3200,\n  width: [1.8, 3.2, 6],\n};\nconst SHOW_LONG_DAYS = 365;", `  maxZoom: 14, zoomStep: Infinity, maxMove: 3200,
  width: [1.8, 3.2, 6],
};
/*
 * フライト。1 本ずつが短く、国内線と大陸を越える便が混ざる。近距離の便が続く間は
 * その地域に寄ったまま次々に描き、長距離の便のときだけ引く。
 */
const SHOW_FLIGHTS = {
  target: 30000, longTarget: 60000,
  minScene: 320, maxScene: 5000,
  maxZoom: 6, zoomStep: Infinity, maxMove: 1700,
  width: [2.2, 4, 7],
};
const SHOW_LONG_DAYS = 120;`);
swap("const style = state.trips ? SHOW_TRIPS : SHOW_RANGE;", "const style = SHOW_FLIGHTS;");
swap("cam.z >= act.finest - 2.6 && z - cam.z < 3.2", "cam.z >= act.finest - 1.6 && z - cam.z < 1.8");
swap("  const first = show.scenes.find((sc) => sc.act).act;\n", "  stayWide(show);\n  const first = show.scenes.find((sc) => sc.act).act;\n");
swap("/** 2 つの視野 { x, y, z } の間を、", `/**
 * 長距離の便に挟まれた近距離の 1 日だけのために寄ってすぐ引くと、落ち着かない。
 * 前の広い視野にほぼ収まるなら、寄らずにそのまま見せる。
 */
function stayWide(show) {
  const acts = [...new Set(show.scenes.map((sc) => sc.act).filter(Boolean))];
  for (let i = 1; i < acts.length - 1; i++) {
    const act = acts[i], prev = acts[i - 1], next = acts[i + 1];
    if (Math.min(act.cam.z - prev.cam.z, act.cam.z - next.cam.z) < 1) continue;
    if (show.scenes.filter((sc) => sc.act === act && !sc.flash).length > 1) continue;
    const shift = Math.round((prev.west + prev.east - act.west - act.east) / 720) * 360;
    const box = { west: Math.min(prev.west, act.west + shift), east: Math.max(prev.east, act.east + shift),
      south: Math.min(prev.south, act.south), north: Math.max(prev.north, act.north) };
    const cam = cameraOf(new maplibregl.LngLatBounds([box.west, box.south], [box.east, box.north]), show.style);
    if (!cam || cam.z < prev.cam.z - 0.4) continue;
    Object.assign(prev, box, { cam });
    for (const sc of show.scenes) if (sc.act === act) sc.act = prev;
    acts.splice(i--, 1);
  }
}

/** 2 つの視野 { x, y, z } の間を、`);
swap("  planMoves(show);\n  trail.load(show, view);\n", "  show.airports = listAirports(view, show.startOf);\n  planMoves(show);\n  trail.load(show, view);\n");
swap("/* ---- 経路のポップアップ ---- */\n", "/* ---- 経路のポップアップ ---- */\n\n" + read("flights/labels.js"));

/* ---- 画像 ---- */
swap(`      copy.getContext("2d").drawImage(src, 0, 0);
`, `      const g = copy.getContext("2d");
      g.drawImage(src, 0, 0);
      drawAirports(g, copy.width / src.clientWidth, 0);
`);
swap("      const text = `${t(\"category.\" + m)} ${fmtDistance(sum.byCategory[m])}`;", "      const text = airportsCount(sum.airports);");
cut("    sum.trips ? tripsPeriod(sum.trips)\n", "    PAD + measure.measureText(periodLabel)", "    flightsTitle(sum.flights),\n");
swap('  if (sum.trips && state.pick === "trips") return `timeline-trips-${TRIP_YEAR}.${ext}`;', '  if (state.pick === "trips") return `flights-${TRIP_YEAR}.${ext}`;');
swap('  return `timeline-${sum.trips ? "trips-" : ""}${', "  return `flights-${");

/* ---- 動画の題名の帯: 1 段目に題名と期間、2 段目に距離と区間、3 段目に街の名前と便名と日付 ---- */
swap('  const year = state.pick === "trips" && state.trips;', '  const year = state.pick === "trips";');
swap('  head.title = t(year ? "video.titleYear" : state.trips ? "video.titleTrips" : "video.titleAll");', '  head.title = t(year ? "video.titleYear" : "video.titleAll");');
cut("  const labels = state.trips ? state.trips.list.map(", "  return head;\n}\n", `  const widest = (list, weight, px) => list.reduce((a, b) => (size(a, weight, px, Infinity).width >= size(b, weight, px, Infinity).width ? a : b));
  const total = fmtDistance(state.summary.distance);
  head.metersPx = size(total, 700, 30, room * 0.55).px;
  // 数字を同じ幅の枠に置くぶん、実際の幅より少し広く見ておく
  head.routePx = size(widest(state.view.map(flightRoute), 700, 20), 700, 20,
    room - size(total, 700, head.metersPx, Infinity).width * 1.08 - 16).px;
  head.dayWidth = size(widest(state.view.map(flightTag), 500, 12), 500, 12, Infinity).width;
  head.height = 96;
`);
cut("  const label = anim.play < state.show.moveEnd ? movingLabel()", "  // 出典は、地図を載せる条件なので必ず入れる", `  const flying = anim.play < state.show.moveEnd ? flightAt(anim.play) : null, now = flightNow();
  if (flying) { font(500, 12); end(now ? flightTag(now) : flightDay(flying), 83 * u); }
  let below = flying ? (now ? now.flight.cities.join(" → ") : "") : \`\${flightsCount(state.summary.flights)} · \${airportsCount(state.summary.airports)}\`;
  const span = right - left - (flying ? head.dayWidth + 14 : 0) * u;
  for (let px = 12.5; px >= 9; px -= 0.5) { font(500, px); if (g.measureText(below).width <= span) break; }
  while (g.measureText(below).width > span) below = below.replace(/.…?$/, "…"); // 長い街の名前は終わりを省く
  g.fillText(below, left, 83 * u);
  if (now) { g.fillStyle = ink; font(700, head.routePx); end(flightRoute(now), 59 * u); g.fillStyle = soft; }

`);
swap("  g.drawImage(map.getCanvas(), 0, 0, W, H);\n", "  g.drawImage(map.getCanvas(), 0, 0, W, H);\n  drawAirports(g, u, 1000 / FILM_FPS, head.height);\n");
swap("    prefetchTiles(state.show);\n    made = await shootFilm(config, head);", "    prefetchTiles(state.show);\n    tagStates = new Map(); // 名札は、始めから出し直す\n    made = await shootFilm(config, head);");

/* ---- 残っていないか ---- */
for (const old of ["#fbfaf8", "#17191d", "#ea2f62", "#141925", "#fb5573", "23, 25, 29", "28, 35, 51"]) if (html.includes(old)) fail(`前の色 ${old} が残っています`);
const plain = html.replace(/<!--[\s\S]*?-->/g, "");
for (const word of ["how-to/", "data-guide", "GUIDE_PATH", '"faq.', '"guide.', "og-ja", "summary_large_image", "autoSpeed", "speedEl", "smoothEl", "despikeEl", "followEl", "connectEl", "gapStyleEl", "skipEl", "holdEl", "zoomAutoEl", "zoomFixedEl", "scaleEl", "fromTimeEl", "toTimeEl", "fillTimeOptions", '"options.', '"settings.'])
  if (html.includes(word)) fail(`${word} が残っています`);
for (const word of ["location-history", "parseTimeline(", "DEMO_PLACES", "readSegments"]) if (plain.replace(/"[a-z]+\.[A-Za-z.]+": "[^\n]*/g, "").includes(word)) fail(`${word} が残っています`);

const pages = { "index.html": html, "en/index.html": englishPage(html, {
  url: URL_JA, script: "build-flights.mjs", assets: "../timeline-visualizer/", scripts: [AIRPORTS],
}) };

if (trial) {
  // 試用版: timeline-visualizer/ の中のフォルダに置く前提。言語はページの中で切り替える
  cut("<!-- Google タグ (gtag.js)", "<style>");
  html = html.replace(/<link rel="(canonical|alternate)"[^>]*>\n/g, "");
  swap('content="index, follow, max-image-preview:large"', 'content="noindex, nofollow"');
  cut('<script type="application/ld+json">', "</head>");
  swap('if (keep || (lang === "en") === (PAGE_LANG === "en")) return false;', "return false;");
  swap('    <a href="en/" lang="en" hreflang="en">English</a>\n', "");
  html = html.replaceAll("../timeline-visualizer/", "../").replace('src="../path/', 'src="/path/');
  for (const word of ["googletag", "adsbygoogle"]) if (html.includes(word)) fail(`試用版に ${word} が残っています`);
  mkdirSync(trial, { recursive: true });
  writeFileSync(resolve(trial, "index.html"), html);
  writeFileSync(resolve(trial, "airports.js"), read(`../${SLUG}/airports.js`));
  console.log(`試用版を ${trial} に作りました。`);
} else if (process.argv.includes("--check")) {
  const old = Object.keys(pages).filter((file) => !existsSync(here(`../${SLUG}/${file}`)) || read(`../${SLUG}/${file}`) !== pages[file]);
  if (old.length) { console.error(`${old.join(" と ")} が古くなっています。node scripts/build-flights.mjs を実行してください。`); process.exit(1); }
  console.log("フライトのページは最新です。");
} else {
  for (const [file, text] of Object.entries(pages)) {
    mkdirSync(dirname(here(`../${SLUG}/${file}`)), { recursive: true });
    writeFileSync(here(`../${SLUG}/${file}`), text);
  }
  console.log(`${SLUG}/ の ${Object.keys(pages).join(" と ")} を作りました。`);
}
