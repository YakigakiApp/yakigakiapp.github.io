/*
 * 日本語のページ (HTML の文字列) から、英語のページを作る。Timeline Visualizer と、
 * それを元にするフライトのページで使う。
 *
 * 動きも見た目も元のまま、JS 実行前の HTML を英語にし、検索向けの設定と相対パスを
 * 1 階層下に合わせる。英文は、元のページの辞書 I18N.en から取る。置き換え先が
 * 見つからないときや、日本語が残ったときは、何も書かずに止まる。
 */
export function fail(message) {
  console.error("ページを作れませんでした: " + message);
  process.exit(1);
}

/**
 * url: 日本語のページの URL / script: 作り直すときに動かすもの / assets: 地図の部品と
 * バナーの置き場所 / scripts: 同じフォルダに置いて読むスクリプト /
 * image: 共有したときに出す画像 (あるときだけ)
 */
export function englishPage(html, { url: JA_URL, script, assets = "", scripts = [], image }) {
  const EN_URL = JA_URL + "en/";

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
    `     node scripts/${script} を実行してください。 -->`);
  html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${escText(t("meta.title"))}</title>`);
  setAttr('<meta name="description"', "content", t("meta.description"));
  setAttr('<meta property="og:title"', "content", t("meta.title"));
  setAttr('<meta property="og:description"', "content", t("meta.ogDescription"));
  setAttr('<meta name="twitter:title"', "content", t("meta.title"));
  setAttr('<meta name="twitter:description"', "content", t("meta.ogDescription"));
  setAttr('<meta property="og:locale"', "content", "en_US");
  setAttr('<meta property="og:url"', "content", EN_URL);
  setAttr('<link rel="canonical"', "href", EN_URL);
  if (image) setAttr('<meta property="og:image" ', "content", image);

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
  swap(`href="${assets}vendor/maplibre-gl-`, `href="../${assets}vendor/maplibre-gl-`);
  swap(`src="${assets}vendor/maplibre-gl-`, `src="../${assets}vendor/maplibre-gl-`);
  for (const file of scripts) swap(`src="${file}"`, `src="../${file}"`);
  swap(`src="${assets}promo-ja.jpg"`, `src="../${assets}promo-en.jpg"`);
  swap(`"${assets}promo-ja.jpg"`, `"../${assets}promo-ja.jpg"`);
  swap(`"${assets}promo-en.jpg"`, `"../${assets}promo-en.jpg"`, 2);

  /* ---- 本文。JS が起動時に入れるのと同じ英文を、初めから入れておく ---- */
  html = html.replace(/<([a-z0-9]+)((?:\s[^<>]*)?\sdata-i18n="([^"]+)"[^<>]*)>[^<]*<\/\1>/g,
    (_, tag, attrs, key) => `<${tag}${attrs}>${escText(t(key))}</${tag}>`);
  html = html.replace(/<p data-i18n-html="([^"]+)">[\s\S]*?<\/p>/g,
    (_, key) => `<p data-i18n-html="${key}">${t(key)}</p>`);
  html = html.replace(/(\sdata-i18n-aria="([^"]+)"\s+aria-label=")[^"]*"/g,
    (_, head, key) => head + escAttr(t(key)) + '"');
  setAttr('<button id="play"', "aria-label", t("player.playAria"));
  setAttr(`<img src="../${assets}promo-en.jpg"`, "alt", t("promo.alt"));

  /* ---- 行き先。英語のページがあるものは、そちらへ ---- */
  swap('<a id="promo" href="https://path-biz.com"', '<a id="promo" href="https://path-biz.com/?lang=en"');
  swap('<a href="/">PATH</a>', '<a href="/?lang=en">PATH</a>');
  swap('<a href="/passage/">Passage</a>', '<a href="/passage/en/">Passage</a>');
  swap('<a href="/ratiofit/">RatioFit</a>', '<a href="/ratiofit/en/">RatioFit</a>');
  swap('    <a href="en/" lang="en" hreflang="en">English</a>\n', "");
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
  return html;
}
