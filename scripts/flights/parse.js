/* ============================================================
 * フライトの記録 (CSV) → 同じ内部モデル
 *
 * myFlightradar24、Flighty、OpenFlights の書き出しを読む。どれのものかは、1 行目の
 * 列の名前で見分ける。列の意味の違いは FLIGHT_LOGS が吸収し、その先は共通。
 *
 * 1 便を、空港から空港への大圏航路 1 本にする。CSV には空港の位置が無いので、
 * コードから表で引く。どこにも問い合わせないので、どの空港へ行ったかは
 * 端末の外に出ない。
 *
 * 時刻は、出発も到着もその空港の時計で書いてある。時差を直して世界時にすると、画面の
 * 日付が CSV と 1 日ずれることがあるので、書いてある数字のまま端末の時刻として扱う。
 * こうして作る start と end は、並べる順と日付のためだけのもの。飛んでいた時間は、
 * ms に持つ。CSV に所要時間があればそれを、無ければ発着の時刻と空港の時差から出す。
 * ============================================================ */

/** 空港の位置と時差の地域。表は airports.js にある (scripts/build-airports.mjs が作る) */
let airportSpots = null;
function airportAt(code) {
  if (!airportSpots) {
    const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    airportSpots = new Map();
    // 1 空港は、コード、緯度 3 文字、経度 3 文字 (0.002° 刻みの 64 進数)、時差の地域の番号 2 文字
    for (const [table, size] of [[AIRPORTS_IATA, 3], [AIRPORTS_ICAO, 4]]) {
      const num = (i, length) => { let n = 0; for (let k = 0; k < length; k++) n = n * 64 + DIGITS.indexOf(table[i + k]); return n; };
      for (let i = 0; i < table.length; i += size + 8) {
        airportSpots.set(table.slice(i, i + size),
          { lat: num(i + size, 3) * 0.002 - 90, lng: num(i + size + 3, 3) * 0.002 - 180, zone: AIRPORT_ZONES[num(i + size + 6, 2)] });
      }
    }
  }
  return airportSpots.get(code);
}

/**
 * コードしか書かれていない記録のために、定期便のある空港の街の名前と、ICAO コード → IATA コードの
 * 対応を持つ: { cities, iata }
 */
let airportBook = null;
function airportInfo() {
  if (!airportBook) {
    airportBook = { cities: new Map(), iata: new Map() };
    for (const s of AIRPORT_CITIES.split("|")) { // コード 3 文字、ICAO 4 文字、街の名前
      airportBook.cities.set(s.slice(0, 3), s.slice(7));
      airportBook.iata.set(s.slice(3, 7), s.slice(0, 3));
    }
  }
  return airportBook;
}

/**
 * CSV を行と列に分ける。引用符の中の区切りと改行 (メモに入りうる) は、ただの文字として読む。
 * 引用符は、欄の始めにあるものだけを囲みとみなす。OpenFlights は、メモの中の引用符を
 * そのまま書き出すので、途中のものまで囲みの始まりとみなすと、次の行までつながってしまう
 */
function csvRows(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  const endRow = () => {
    row.push(cell.trim());
    if (row.length > 1) rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false;
    } else if (c === '"' && !cell.trim()) { cell = ""; quoted = true; }
    else if (c === ",") { row.push(cell.trim()); cell = ""; }
    else if (c === "\n") endRow();
    else cell += c;
  }
  endRow();
  return rows;
}

/** フライトの記録なら、どのアプリのものかと、行と、列の名前 → 番号の対応を返す。違えば null */
function readFlightTable(text) {
  const first = text.replace(/^\uFEFF/, "").trimStart();
  if (!/^"?date"?\s*,/i.test(first)) return null;
  const rows = csvRows(first);
  const col = new Map(rows[0].map((name, i) => [name.toLowerCase(), i]));
  const app = Object.keys(FLIGHT_LOGS).find((key) => FLIGHT_LOGS[key].columns.every((name) => col.has(name)));
  return app ? { app, rows: rows.slice(1), col } : null;
}

const FLIGHT_HOUR = 3600000;
const FLIGHT_NOON = 12 * FLIGHT_HOUR; // 時刻の書かれていない便だけの日は、正午に置く

/** "HH:MM(:SS)" → ms。書かれていなければ null */
function clockMs(text) {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text || "");
  return m ? ((Number(m[1]) * 60 + Number(m[2])) * 60 + Number(m[3] || 0)) * 1000 : null;
}

/**
 * 日付 (と時刻) → { day: "YYYY-MM-DD", ms: その日の 0 時から。時刻が無ければ null }。
 * 日付として読めなければ null。loose なら、OpenFlights が認める MM/DD/YYYY、DD.MM.YYYY、
 * 年だけの書き方も読む
 */
function readDay(text, loose) {
  const [, date, clock] = /^(\S+?)(?:[T ]+(\d{1,2}:\d{2}(?::\d{2})?))?$/.exec(text) || [];
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(date), ymd = m && [m[1], m[2], m[3]];
  if (!ymd && loose) {
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(date))) ymd = [m[3], m[1], m[2]];
    else if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(date))) ymd = [m[3], m[2], m[1]];
    else if (/^\d{4}$/.test(date)) ymd = [date, "1", "1"];
  }
  if (!ymd || !(ymd[1] >= 1 && ymd[1] <= 12 && ymd[2] >= 1 && ymd[2] <= 31)) return null;
  return { day: ymd.map((v) => v.padStart(2, "0")).join("-"), ms: clockMs(clock) };
}

/** その地域の時計が、世界時より何 ms 進んでいるか。wall は、その時計の読みを世界時とみなした値 */
const zoneClocks = new Map();
function zoneOffset(zone, wall) {
  if (!zoneClocks.has(zone)) {
    let clock = null;
    try {
      clock = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23",
        year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
    } catch { /* 古いブラウザーは、新しくできた地域の名前を知らない */ }
    zoneClocks.set(zone, clock);
  }
  const clock = zoneClocks.get(zone);
  if (!clock) return NaN;
  const at = (utc) => {
    const p = Object.fromEntries(clock.formatToParts(utc).map(({ type, value }) => [type, Number(value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - utc;
  };
  return at(wall - at(wall)); // 夏時間の変わり目をまたがないよう、一度直してから見る
}

/** 発着の時刻 (それぞれの空港の時計) → 飛んでいた時間。距離に見合わなければ、書き間違いとみて 0 */
function flownMs(from, to, dep, arr) {
  if (!dep || !arr || from.lat === undefined || to.lat === undefined) return 0;
  const wall = ({ day, ms }) => Date.parse(`${day}T00:00:00Z`) + ms;
  const a = wall(dep), b = wall(arr);
  const ms = b - zoneOffset(to.zone, b) - (a - zoneOffset(from.zone, a));
  const usual = (haversine(from, to) / 235) * 1000 + FLIGHT_HOUR / 2;
  return ms > usual * 0.5 && ms < usual * 2 + FLIGHT_HOUR ? ms : 0;
}

/**
 * 1 行の読み方。columns がすべてあれば、そのアプリの書き出しとみなす。
 * read(cell) は { date, from, to, no, ms, dep, arr } を返す。dep と arr は、出発した日の
 * 0 時から数えた ms (書かれていなければ null)。canceled なら飛んでいない
 */
const FLIGHT_LOGS = {
  // https://my.flightradar24.com の Settings → Export
  myflightradar24: {
    columns: ["date", "from", "to", "flight number"],
    read: (cell) => ({
      date: readDay(cell("date")), from: readAirport(cell("from")), to: readAirport(cell("to")), no: cell("flight number"),
      ms: clockMs(cell("duration")) || 0, dep: clockMs(cell("dep time")), arr: clockMs(cell("arr time")),
    }),
  },
  // Flighty。時刻は YYYY-MM-DDTHH:MM で、それぞれの空港の時計。所要時間は書かれていない
  flighty: {
    columns: ["date", "from", "to", "airline", "flight"],
    read: (cell) => {
      const date = readDay(cell("date")), diverted = cell("diverted to"); // 行き先を変えた便は、実際に降りた空港まで
      const from = readAirport(cell("from")), to = readAirport(diverted || cell("to"));
      const time = (name) => { const at = readDay(cell(name)); return at && at.ms !== null ? at : null; };
      const [dep, arr] = ["gate departure", "gate arrival"].map((name) => ({ plan: time(`${name} (scheduled)`), real: time(`${name} (actual)`) }));
      if (diverted) arr.plan = null; // 予定の到着は、もとの行き先のもの
      // 時刻を入れなかった便は、発着とも 00:00 で書き出される
      const blank = [dep.plan || dep.real, arr.plan || arr.real].every((at) => !at || !at.ms);
      const since = (at) => { // 遅れて日付が変わっても、出発した日から数える
        const ms = !at || !date ? null : (Date.parse(at.day) - Date.parse(date.day)) + at.ms;
        return ms === null || Math.abs(ms) > 3 * 24 * FLIGHT_HOUR ? null : ms;
      };
      return {
        date, from, to, no: [cell("airline"), cell("flight")].join(""), canceled: /^(true|yes|1)$/i.test(cell("canceled")),
        // 実際の時刻を先に見る。書き間違いらしければ、予定のほうで
        ms: blank ? 0 : flownMs(from, to, dep.real, arr.real) || flownMs(from, to, dep.plan, arr.plan) || flownMs(from, to, dep.real || dep.plan, arr.real || arr.plan),
        dep: blank ? null : since(dep.plan || dep.real), arr: blank ? null : since(arr.plan || arr.real),
      };
    },
  },
  // https://openflights.org/help/csv.php 。日付のあとに出発時刻が付くことがある。到着の時刻は無い
  openflights: {
    columns: ["date", "from", "to", "flight_number"],
    read: (cell, row) => {
      const date = readDay(cell("date"), true), clock = /^\d{1,3}:\d{2}(:\d{2})?$/;
      // 航空会社の名前にカンマがあると、囲まずに書き出されて後ろの列がずれる。所要時間は形で探す
      const length = clock.test(cell("duration")) ? cell("duration") : row.slice(5).find((v) => clock.test(v));
      return {
        date, from: readAirport(cell("from")), to: readAirport(cell("to")), no: cell("flight_number"),
        ms: clockMs(length) || 0, dep: date && date.ms, arr: null,
      };
    },
  },
};

/**
 * "New York / John F. Kennedy (JFK/KJFK)" の形から、街の名前とコードと位置を読む。
 * 名前の中にもかっこが入ることがある。3 文字の IATA が無い空港は、4 文字の ICAO で引く。
 * コードだけのときは、街の名前も表から引く
 */
function readAirport(text) {
  const [, iata, icao] = /\(([A-Z0-9]{3})?\s*\/\s*([A-Z0-9]{4})?\)$/.exec(text) || /^([A-Z0-9]{3})?([A-Z0-9]{4})?$/.exec(text) || [];
  const code = [iata, icao, airportInfo().iata.get(icao)].find((c) => c && airportAt(c)) || iata || icao;
  const city = text.includes(" / ") ? text.split(" / ")[0].trim() : airportInfo().cities.get(code) || "";
  return { code, text, city, ...(code && airportAt(code)) };
}

/** 便名を "NH 22" の形にそろえる。航空会社のコード (2 文字か 3 文字) と数字に分けられなければ、そのまま */
function flightNo(text) {
  const [, airline, number] = /^([A-Z]{3}|[A-Z][A-Z0-9]|[0-9][A-Z])\s*-?\s*0*(\d{1,4}[A-Z]?)$/.exec(text.trim().toUpperCase()) || [];
  return airline ? `${airline} ${number}` : text.trim().slice(0, 12);
}

function parseFlights({ app = "myflightradar24", rows, col }) {
  const unknown = new Set(); // 位置の分からない空港
  let skipped = 0, lost = 0, canceled = 0;

  const days = new Map(); // "YYYY-MM-DD" → その日の便
  for (const row of rows) {
    const read = FLIGHT_LOGS[app].read((name) => row[col.get(name)] || "", row);
    const { date, from, to, no, ms } = read;
    let { dep, arr } = read;
    if (!date || !from.text || !to.text) { skipped++; continue; }
    if (read.canceled) { canceled++; continue; }
    for (const airport of [from, to]) if (airport.lat === undefined) unknown.add(airport.code || airport.text.slice(0, 24));
    if (from.lat === undefined || to.lat === undefined) { lost++; continue; }

    if (!dep && !arr) dep = arr = null; // 時刻を入れなかった便は、両方 00:00 で書き出される
    const { day } = date;
    if (!days.has(day)) days.set(day, []);
    days.get(day).push({ day, no: flightNo(no), from, to, ms, dep, arr });
  }

  const flights = [];
  const keys = [...days.keys()].sort();
  keys.forEach((key, i) => {
    const next = days.get(keys[i + 1])?.filter((f) => f.dep !== null).sort((a, b) => a.dep - b.dep)[0];
    flights.push(...orderDay(days.get(key), flights[flights.length - 1], next));
  });
  timeFlights(flights);

  const tracks = flights.map((f, i) => ({
    id: i, seg: i, start: f.start, end: f.end, ms: f.ms, type: "FLYING", category: "air", straight: true,
    flight: { no: f.no, from: f.from.code, to: f.to.code, cities: [f.from.city || f.from.code, f.to.city || f.to.code] },
    points: unwrapLngs(straightPoints(f.from, f.to, f.start, f.end)),
  }));
  const airports = new Map(flights.flatMap((f) => [f.from, f.to]).map((a) => [a.code, a]));
  return { tracks, visits: [], moves: [], segments: [], unknownTypes: [], airports, skipped, lost, canceled, unknownAirports: [...unknown] };
}

/**
 * 1 日の便を、飛んだ順に並べる。時刻のある便は出発の順。時刻の無い便は、前の便が
 * 着いた空港から出て、次の便が出る空港に着くように、つながりのいちばん良い所へ入れる。
 */
function orderDay(list, before, after) {
  const out = list.filter((f) => f.dep !== null).sort((a, b) => a.dep - b.dep);
  const rest = list.filter((f) => f.dep === null);
  const jump = (a, b) => (a && b ? haversine(a.to, b.from) : 0);
  while (rest.length) {
    let best = null;
    rest.forEach((f, k) => {
      for (let i = 0; i <= out.length; i++) {
        const prev = out[i - 1] || before, next = out[i] || after;
        const cost = jump(prev, f) + jump(f, next) - jump(prev, next);
        if (!best || cost < best.cost) best = { cost, i, k };
      }
    });
    out.splice(best.i, 0, ...rest.splice(best.k, 1));
  }
  return out;
}

/** 飛んだ順に並んだ便へ start と end を振る。前の便と重ならず、必ず後へ進むようにする */
function timeFlights(flights) {
  const wall = (day, ms) => {
    const [y, mo, d] = day.split("-").map(Number);
    return new Date(y, mo - 1, d, 0, 0, 0, ms).getTime();
  };
  let last = -Infinity;
  flights.forEach((f, i) => {
    const hours = f.ms || (haversine(f.from, f.to) / 220) * 1000; // 所要時間が無ければ、距離から見当をつける
    if (f.dep !== null) {
      f.start = wall(f.day, f.dep);
      // 到着の日付は書かれていない。時差を経度で見積もり、いちばん近い日を選ぶ
      const guess = f.dep + hours + ((f.to.lng - f.from.lng) / 15) * FLIGHT_HOUR;
      const arr = f.arr === null ? guess : f.arr + Math.round((guess - f.arr) / 86400000) * 86400000;
      // 日付変更線を東へ越えると、出発より前の時刻に着く。時計を戻さず、飛んだ時間だけ進める
      f.end = arr > f.dep ? wall(f.day, arr) : f.start + hours;
    } else {
      // 時刻の無い便は、前後の便の間に置く
      const open = Math.max(wall(f.day, 0), last);
      const next = flights.slice(i + 1).find((g) => g.dep !== null);
      const shut = next && next.day === f.day ? wall(f.day, next.dep) : wall(f.day, 86400000);
      const alone = flights[i - 1]?.day !== f.day && next?.day !== f.day;
      f.start = Math.max(open, alone ? wall(f.day, FLIGHT_NOON) : open + (shut - open - hours) / 2);
      f.end = f.start + hours;
    }
    const prev = flights[i - 1];
    if (prev && f.start <= prev.start) f.start = prev.start + 60000;
    if (prev && prev.end > f.start) prev.end = f.start;
    f.end = Math.max(f.end, f.start + 60000);
    last = f.end;
  });
}
