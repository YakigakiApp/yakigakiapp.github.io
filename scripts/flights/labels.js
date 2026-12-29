/* ============================================================
 * 空港の印と名札
 *
 * 飛んだ空港に点を打ち、コードの名札を添える。今飛んでいる便の出発地と到着地は、
 * 色を反転して目立たせる。地図の文字には頼らず、地図の上に重ねた canvas へ自分で
 * 描く。動画と画像にも、同じ関数で描く。
 *
 * 全部は並ばないので、今の便、いま出ている名札、よく使う空港の順に置いていき、重なる
 * ものは出さない。いま出ている名札を優先し、出し入れをぼかすのは、縮尺が変わる間に
 * ちらつかせないため。
 * ============================================================ */

const TAG_H = 17;       // 名札の高さ (CSS px)
const TAG_GAP = 7;      // 点から名札までの間
const TAG_ROOM = 5;     // 新しく出す名札が、ほかの名札との間に空ける幅
const TAG_FADE_MS = 220;
const TAG_WAIT_MS = 300; // 今の便でない名札は、これだけ続けて置き場所が空いてから出す
const TAG_SIDES = [[0, -1], [0, 1], [1, 0], [-1, 0]]; // 点の上、下、右、左

const tagLayer = document.createElement("canvas");
tagLayer.className = "airport-tags";
map.getCanvasContainer().appendChild(tagLayer);
let tagStates = new Map(); // コード → { alpha, side }
let tagPaintedAt = 0;

/** 期間の中の空港を、初めて出てくる便の順に並べる: [{ code, lat, lng, n (発着の回数), from (出す時刻) }] */
function listAirports(view, startOf) {
  const found = new Map();
  view.forEach(({ flight }, s) => {
    for (const code of [flight.from, flight.to]) {
      const a = found.get(code);
      if (a) a.n++; else found.set(code, { code, ...state.airports.get(code), n: 1, from: startOf[s] });
    }
  });
  tagStates = new Map();
  return [...found.values()];
}

/** 再生を始めて ms 後に飛んでいる便 */
function flightAt(ms) {
  const { startOf } = state.show;
  let lo = 0, hi = startOf.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (startOf[mid] <= ms) lo = mid; else hi = mid - 1;
  }
  return state.view[lo];
}

/** 流している最中なら、今の便。止まって全体を見ているときや、一瞬で描く日には無い */
function flightNow() {
  if (!state.show || anim.resting || anim.play >= state.show.moveEnd) return null;
  return sceneAt(anim.play).flash ? null : flightAt(anim.play);
}

/**
 * 空港の印を g に描く。u は CSS の 1px が何画素か、dt は前に描いてからの ms、top は
 * 題名の帯に隠れるので名札を置かない高さ。
 */
function drawAirports(g, u, dt, top = 0) {
  const { show } = state;
  if (!show || !show.airports) return;
  const W = g.canvas.width / u, H = g.canvas.height / u;
  const ms = anim.resting ? Infinity : anim.play, now = flightNow();
  const ends = now ? [now.flight.from, now.flight.to] : [];
  const mid = map.getCenter().lng;
  const face = getComputedStyle(document.documentElement).getPropertyValue("--font").replace(/\s+/g, " ").trim();
  const ink = cssVar("ink"), field = cssVar("field"), line = cssVar("air"), brand = cssVar("brand"), onBrand = cssVar("on-brand"), plain = cssVar("tag");

  g.save();
  g.scale(u, u);
  g.font = `700 11px ${face}`;
  g.textBaseline = "middle";
  g.textAlign = "center";

  const spots = [];
  for (const a of show.airports) {
    if (a.from > ms && !ends.includes(a.code)) continue;
    const { x, y } = map.project([mid + wrap180(a.lng - mid), a.lat]);
    if (x < -40 || y < -40 || x > W + 40 || y > H + 40) { tagStates.delete(a.code); continue; }
    if (!tagStates.has(a.code)) tagStates.set(a.code, { alpha: 0, side: 0 });
    a.w ??= g.measureText(a.code).width + 11;
    spots.push({ a, x, y, tag: tagStates.get(a.code), rank: ends.includes(a.code) ? 1e9 : 0 });
  }

  spots.sort((p, q) => p.rank - q.rank); // 今の発着地の点を上に
  g.lineWidth = 1.6;
  for (const { x, y, rank } of spots) {
    g.beginPath();
    g.arc(x, y, rank ? 4 : 2.8, 0, 2 * Math.PI);
    g.fillStyle = field;
    g.fill();
    g.strokeStyle = rank ? ink : line;
    g.stroke();
  }

  // 置く順: 今の便、いま出ているもの、よく使う空港。最後に全体を見せるときは、よく使う空港から
  const keep = now ? 1e6 : anim.resting ? 1 : 2;
  const weight = (s) => s.rank + s.a.n * (s.tag.shown ? keep : 1);
  spots.sort((p, q) => weight(q) - weight(p));
  const boxes = spots.filter((s) => s.rank).map(({ x, y }) => [x - 6, y - 6, x + 6, y + 6]); // 今の発着地の点は隠さない
  let headBox = null; // ほかの空港の名札は、現在地にも重ねない
  if (now) {
    const head = showHead(anim.play), { x, y } = map.project([mid + wrap180(lngOfX(head.x) - mid), latOfY(head.y)]);
    headBox = [x - 8, y - 8, x + 8, y + 8];
  }
  for (const s of spots) {
    const { a, x, y, tag } = s;
    const at = ([dx, dy]) => {
      const cx = x + dx * (TAG_GAP + a.w / 2), cy = y + dy * (TAG_GAP + TAG_H / 2);
      return [cx - a.w / 2, cy - TAG_H / 2, cx + a.w / 2, cy + TAG_H / 2];
    };
    const free = (b, room) => b[0] >= 2 && b[2] <= W - 2 && b[1] >= top && [...boxes, ...(headBox && !s.rank ? [headBox] : [])].every((o) =>
      b[2] + room <= o[0] || b[0] - room >= o[2] || b[3] + room <= o[1] || b[1] - room >= o[3]);
    const sides = [tag.side, ...TAG_SIDES.keys()].filter((v, i, all) => all.indexOf(v) === i);
    const side = sides.find((i) => free(at(TAG_SIDES[i]), tag.shown || s.rank ? 0 : TAG_ROOM));
    tag.wait = side === undefined ? 0 : (tag.wait || 0) + dt;
    tag.shown = side !== undefined && (tag.shown || !!s.rank || tag.wait >= TAG_WAIT_MS);
    if (tag.shown) { tag.side = side; boxes.push(at(TAG_SIDES[side])); }
    tag.alpha = Math.min(1, Math.max(0, tag.alpha + (tag.shown ? dt : -dt) / TAG_FADE_MS));
    s.box = at(TAG_SIDES[tag.side]);
  }
  for (const { a, box: [x0, y0], tag, rank } of spots.reverse()) { // 今の便をいちばん上に
    if (!tag.alpha) continue;
    g.globalAlpha = tag.alpha;
    g.beginPath();
    g.roundRect(x0, y0, a.w, TAG_H, 4);
    g.fillStyle = rank ? brand : plain;
    g.shadowColor = "rgba(18, 48, 44, .28)";
    g.shadowBlur = 3 * u;
    g.shadowOffsetY = u;
    g.fill();
    g.shadowColor = "transparent";
    g.fillStyle = rank ? onBrand : ink;
    g.fillText(a.code, x0 + a.w / 2, y0 + TAG_H / 2 + 0.5);
  }
  g.restore();
}

/** 画面の地図に重ねた canvas を描き直す。動画を作っている間は、コマの側で描く */
function paintAirports() {
  const base = map.getCanvas(), u = Math.min(window.devicePixelRatio || 1, 3);
  const w = Math.round(base.clientWidth * u), h = Math.round(base.clientHeight * u);
  if (tagLayer.width !== w || tagLayer.height !== h) { tagLayer.width = w; tagLayer.height = h; }
  const g = tagLayer.getContext("2d");
  g.clearRect(0, 0, w, h);
  if (film || !state.show) return;
  const now = performance.now(), dt = anim.playing ? Math.min(100, now - tagPaintedAt) : Infinity;
  tagPaintedAt = now;
  drawAirports(g, u, dt);
}
map.on("render", paintAirports);
