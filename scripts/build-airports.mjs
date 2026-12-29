#!/usr/bin/env node
/*
 * flight-log-visualizer/airports.js (空港の位置) を作る。
 *
 *   node scripts/build-airports.mjs airports.csv airports.json
 *
 * 元のデータは OurAirports の airports.csv (パブリックドメイン)。時差の地域と街の名前は
 * mwgg/Airports の airports.json (MIT) から引く。
 *   https://github.com/davidmegginson/ourairports-data
 *   https://github.com/mwgg/Airports
 *
 * 入れるのは次の 3 つ。
 *   - IATA コード (3 文字) のある空港すべて
 *   - 閉港してコードの欄が消えた空港。昔の便の記録には残っているので、検索用の
 *     キーワード欄から拾う。今の空港が使っているコードと、建設中のものは除く
 *   - IATA コードは無いが ICAO コード (4 文字) のある飛行場
 *
 * 1 空港を、コード + 緯度 3 文字 + 経度 3 文字 + 時差の地域の番号 2 文字で持つ。位置は
 * 0.002° (約 200m) 刻みの 64 進数。時差の地域が書かれていない空港は、いちばん近い空港と
 * 同じとみなす。街の名前と、対応する ICAO コードは、定期便のある空港だけ。
 * 読む側は scripts/flights/parse.js の airportAt() と airportInfo()。
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../flight-log-visualizer/airports.js", import.meta.url));
const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

const [, , file, extra] = process.argv;
if (!file || !extra) { console.error("airports.csv と airports.json の場所を指定してください"); process.exit(1); }

function csv(text) {
  const rows = [[]];
  let cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") { rows.at(-1).push(cell); cell = ""; }
    else if (c === "\n") { rows.at(-1).push(cell); cell = ""; rows.push([]); }
    else if (c !== "\r") cell += c;
  }
  return rows.filter((r) => r.length > 1);
}

const [head, ...rows] = csv(readFileSync(file, "utf8"));
const at = Object.fromEntries(head.map((name, i) => [name, i]));
const spot = (r) => [Number(r[at.latitude_deg]), Number(r[at.longitude_deg])];
const open = rows.filter((r) => r[at.type] !== "closed");

const iata = new Map(), icao = new Map();
for (const r of open) if (/^[A-Z0-9]{3}$/.test(r[at.iata_code])) iata.set(r[at.iata_code], spot(r));

// 閉港した空港。3 文字のコードが 1 つだけ決まり、ICAO らしい 4 文字も並んでいるものに限る
const old = new Map();
for (const r of rows) {
  if (r[at.type] !== "closed" || /under construction|duplicate/i.test(r[at.name])) continue;
  const words = [...new Set(`${r[at.iata_code]},${r[at.keywords]}`.split(/[,;/\s]+/))];
  const codes = words.filter((w) => /^[A-Z]{3}$/.test(w) && !iata.has(w) && !/^(RAF|USA|AFB|DEW|IATA)$/.test(w));
  if (codes.length !== 1 || !words.some((w) => /^[A-Z]{4}$/.test(w) && !/^(IATA|ICAO)$/.test(w))) continue;
  old.set(codes[0], old.has(codes[0]) ? null : spot(r)); // 2 か所あるコードは、どちらか決められない
}
let closed = 0;
for (const [code, where] of old) if (where) { iata.set(code, where); closed++; }

for (const r of open) if (!r[at.iata_code] && /^[A-Z]{4}$/.test(r[at.icao_code])) icao.set(r[at.icao_code], spot(r));

const pack = (deg) => {
  const n = Math.round(deg / 0.002);
  return DIGITS[n >> 12] + DIGITS[(n >> 6) & 63] + DIGITS[n & 63];
};

/* ---- 時差の地域と街の名前 ---- */
const others = Object.values(JSON.parse(readFileSync(extra, "utf8"))).filter((a) => a.tz);
const byIcao = new Map(others.map((a) => [a.icao, a])), byIata = new Map();
for (const a of others) if (/^[A-Z0-9]{3}$/.test(a.iata) && !byIata.has(a.iata)) byIata.set(a.iata, a);
const apart = ([lat, lng], a) => {
  const dx = Math.abs(((a.lon - lng + 540) % 360) - 180) * Math.cos((lat * Math.PI) / 180);
  return Math.hypot(a.lat - lat, dx);
};
let borrowed = 0;
const zoneOf = (code, where) => {
  const own = (code.length === 3 ? byIata : byIcao).get(code);
  if (own && apart(where, own) < 0.5) return own.tz; // 同じコードの別の空港でないこと
  borrowed++;
  return others.reduce((best, a) => { const d = apart(where, a); return d < best.d ? { d, tz: a.tz } : best; }, { d: Infinity }).tz;
};
const all = [iata, icao].map((map) => [...map].sort(([a], [b]) => (a < b ? -1 : 1)).map(([code, where]) => [code, where, zoneOf(code, where)]));
const zones = [...new Set(all.flat().map(([, , tz]) => tz))].sort();
const table = (list) => list.map(([code, [lat, lng], tz]) => {
  const z = zones.indexOf(tz);
  return code + pack(lat + 90) + pack(lng + 180) + DIGITS[z >> 6] + DIGITS[z & 63];
}).join("");

// 空港のある町ではなく、行き先として呼ばれる街の名前にする
const KNOWN_AS = Object.fromEntries(`NRT Tokyo|CTS Sapporo|NGO Nagoya|KMQ Komatsu|KCZ Kochi|FKS Fukushima|IBR Ibaraki|MMB Memanbetsu
TNE Tanegashima|MMY Miyakojima|SHI Miyakojima|XIY Xi'an|MFM Macau|CEB Cebu|PQC Phu Quoc|USM Koh Samui|GOI Goa|GOX Goa|GUM Guam|ROR Koror
CIA Rome|FLR Florence|NAP Naples|GOA Genoa|TRN Turin|VCE Venice|SVQ Seville|FRA Frankfurt|BSL Basel|MLA Malta|CFU Corfu|RHO Rhodes|CHQ Chania
JTR Santorini|EAS San Sebastian|JER Jersey|IST Istanbul|DMM Dammam|DSS Dakar|BKO Bamako|PTY Panama City|SAL San Salvador|EZE Buenos Aires
MDE Medellin|KUM Yakushima`.split(/[|\n]/).map((s) => [s.slice(0, 3), s.slice(4)]));
const cities = open.filter((r) => r[at.scheduled_service] === "yes" && iata.has(r[at.iata_code])).map((r) => {
  const code = r[at.iata_code], own = byIata.get(code), four = r[at.icao_code];
  let name = (own && apart(iata.get(code), own) < 0.5 ? own.city : "") || r[at.municipality];
  name = name.split(/[/(,|]/)[0].trim().replace(/(-.+)? Island$/, "");
  if (/^(JP|KR|TW|CN|PH)$/.test(r[at.iso_country])) name = name.replace(/ City$/, "");
  // 4 文字の ICAO コードも持つ。OpenFlights の形では、どちらで書いてもよいため
  return [code, /^[A-Z]{4}$/.test(four) ? four : "----", KNOWN_AS[code] || name];
}).sort(([a], [b]) => (a < b ? -1 : 1));

const js = `/* 空港の位置。scripts/build-airports.mjs が OurAirports (パブリックドメイン) から作る。直接編集しない。
   時差の地域と街の名前: mwgg/Airports, Copyright (c) 2014 mwgg, MIT License (https://github.com/mwgg/Airports/blob/master/LICENSE) */
const AIRPORTS_IATA = "${table(all[0])}";
const AIRPORTS_ICAO = "${table(all[1])}";
const AIRPORT_ZONES = ${JSON.stringify(zones)};
const AIRPORT_CITIES = ${JSON.stringify(cities.map((row) => row.join("")).join("|"))};
`;
mkdirSync(fileURLToPath(new URL("../flight-log-visualizer/", import.meta.url)), { recursive: true });
writeFileSync(OUT, js);
console.log(`${iata.size + icao.size} 空港 (IATA ${iata.size}、うち閉港 ${closed} / ICAO だけ ${icao.size})、時差の地域 ${zones.length} (近くの空港から ${borrowed})、街の名前 ${cities.length}、${(js.length / 1024).toFixed(0)} KB`);
