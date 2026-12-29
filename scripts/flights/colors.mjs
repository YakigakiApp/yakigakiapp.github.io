/*
 * フライトのページの配色「朝の滑走路」: 深緑と真鍮。Timeline Visualizer と見分けがつくよう、
 * 画面と地図の色をまとめて差し替える。使うのは build-flights.mjs。
 *
 * 飛んだ線だけが真鍮色で、ほかは緑に寄せた静かな色にする。--brand は主なボタンと今の便の
 * 名札の色で、--on-brand はその上の文字。
 */
export const DAY = {
  "bg": "#f6f6f1",
  "field": "#ffffff",
  "sunken": "#ecefe7",
  "line": "#e0e3da",
  "line-2": "#c8d0c5",

  "ink": "#12302c",
  "ink-2": "#5b706b",
  "ink-3": "#7f918b",

  "brand": "#17453e",
  "on-brand": "#f6f1e2",
  "tag": "#ffffff", // 今の便でない空港の名札

  // 線。明るい地図の上でも見えるよう、少し濃くした真鍮色
  "air": "#b27212",
  "other": "#8c9f98", // 便と便の間
  "glow": ".42", // 線の縁に付ける淡い光の強さ
  "played": "#b27212",
  "danger": "#a8322a",
};

export const NIGHT = {
  "bg": "#0f211e",
  "field": "#18332e",
  "sunken": "#0b1a17",
  "line": "#25413b",
  "line-2": "#3a5851",
  "ink": "#f0f0e6",
  "ink-2": "#abbcb5",
  "ink-3": "#738a82",
  "brand": "#e2b35c",
  "on-brand": "#14231f",
  "tag": "#2c4d45",
  "air": "#f0b955",
  "other": "#76897f",
  "glow": ".5",
  "played": "#f0b955",
  "danger": "#ff9d8a",
};

/** 影と、地図に重ねる半透明の面 */
export const SHADE = "18, 48, 44", VEIL = "24, 51, 46";

/** 地図の塗り替え。層の名前は、配信元の positron のもの */
export const MAP_COLORS = `/** 明るい地図での、その層の色。道路などの無彩色は、元のまま使う */
function dayColor({ id, type }, prop, original) {
  if (prop === "text-halo-color") return "#fafaf6";
  if (type === "symbol") return /water/.test(id) ? "#4d7a74" : /highway|airport/.test(id) ? "#71827c"
    : /country|city/.test(id) ? "#1d3d38" : "#48605a";
  if (id === "waterway") return "#bccbc5";
  if (id === "water") return "#ccd8d3";
  if (/boundary/.test(id)) return "#b3c0b9";
  if (type === "background" || /pier/.test(id)) return "#f7f7f2";
  if (prop === "fill-outline-color") return "#dcdfd4";
  if (/building|residential/.test(id)) return "#eeefe7";
  return /wood|park/.test(id) ? "#e5ebe0" : original;
}

/** 暗い地図での、その層の色 */
function nightColor({ id, type }, prop) {
  if (prop === "text-halo-color") return "#10231f";
  if (type === "symbol") return /water/.test(id) ? "#5f948a" : /highway|airport/.test(id) ? "#7c9189"
    : /country|city/.test(id) ? "#c6d2ca" : "#98aca4";
  if (/^water/.test(id)) return "#0a1715";
  if (/boundary/.test(id)) return "#4f6d64";
  if (type === "line") return /dashline|casing|pier/.test(id) ? "#1c342f" : /railway/.test(id) ? "#28443d"
    : /motorway|major|runway/.test(id) ? "#2f4e46" : "#243e38";
  return /building/.test(id) ? "#203a34" : /wood|park/.test(id) ? "#1a372d" : /glacier|ice|aeroway/.test(id) ? "#29463f" : "#1c342f";
}

`;
