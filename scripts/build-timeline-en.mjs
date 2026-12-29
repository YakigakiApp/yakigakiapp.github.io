#!/usr/bin/env node
/*
 * timeline-visualizer/index.html (日本語) から、英語ページ
 * timeline-visualizer/en/index.html を作る。
 *
 *   node scripts/build-timeline-en.mjs           作り直す
 *   node scripts/build-timeline-en.mjs --check   最新かどうかだけ調べる (古ければ終了コード 1)
 *
 * 作り方は english-page.mjs にある。
 *
 * このフォルダは公開されない (公開するフォルダは README の一覧だけ)。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { englishPage } from "./english-page.mjs";

const SRC = fileURLToPath(new URL("../timeline-visualizer/index.html", import.meta.url));
const OUT = fileURLToPath(new URL("../timeline-visualizer/en/index.html", import.meta.url));

const html = englishPage(readFileSync(SRC, "utf8"), {
  url: "https://path-biz.com/timeline-visualizer/", script: "build-timeline-en.mjs",
  image: "https://path-biz.com/timeline-visualizer/og-en.jpg",
});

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
