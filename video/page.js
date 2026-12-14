// Deterministic frame renderer for the daily answers video.
// make.ts calls setup(data) once (returns layout errors, if any), then render(scene, t) per frame.
// Every visible property is a pure function of (scene, t): no CSS transitions, timers or randomness.

const $ = (id) => document.getElementById(id);
const FILES = "abcdefgh";
const SQ = 90; // px per square (720 / 8)
const BOARD_TOP = 540, BOARD_H = 720;
const SAFE_BOTTOM = 1920 - 350;

let D = null;
let builtBoard = -1;
let builtArrowsP = -1;

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ramp = (t, a, b) => clamp01((t - a) / (b - a));
const easeOut = (p) => 1 - Math.pow(1 - p, 3);
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function fadeUp(el, p, dy = 26, mul = 1) {
  const e = easeOut(p);
  el.style.opacity = String(e * mul);
  el.style.transform = `translateY(${((1 - e) * dy).toFixed(2)}px)`;
}

/** Square name → [col, row] on screen (0..7 from top-left), given which side is at the bottom. */
function cell(sq, blackBottom) {
  const f = FILES.indexOf(sq[0]);
  const r = Number(sq[1]) - 1;
  return blackBottom ? [7 - f, r] : [f, 7 - r];
}

window.setup = async (data) => {
  D = data;
  for (const [k, v] of Object.entries(data.colors)) document.documentElement.style.setProperty(`--${k}`, v);
  for (const url of data.fontUrls) {
    const face = new FontFace("Inter Variable", `url(${url})`, { weight: "100 900" });
    await face.load();
    document.fonts.add(face);
  }
  await document.fonts.ready;
  await Promise.all(
    Object.values(data.pieces).map((src) => {
      const im = new Image();
      im.src = src;
      return im.decode();
    }),
  );

  const wm = `<span class="wm-a">${esc(data.wordmark[0])}</span><span class="wm-b">${esc(data.wordmark[1])}</span>`;
  $("i-wm").innerHTML = `${wm} <span class="num">#${data.number}</span>`;
  $("i-title").innerHTML = `${esc(data.intro.title)}<br><em>explained.</em>`;
  $("i-cap").innerHTML = `Evals by ${esc(data.engine)}.<br>+ means White is better, ${data.minus} means Black.`;
  $("b-wm").innerHTML = wm;
  $("o-title").textContent = data.outro.title;
  $("o-rows").innerHTML = data.boards
    .map((b, k) => `<div class="row"><span class="l">${k + 1} · ${esc(b.phase)}</span><span class="v">${esc(b.evalText)}</span></div>`)
    .join("");
  $("o-line").textContent = data.outro.line;
  $("o-url").textContent = data.urlText;

  // Layout pass: trim each Best line to fit, and refuse notes that would not fit the frame.
  const errors = [];
  showScene("board");
  for (let k = 0; k < data.boards.length; k++) {
    const b = data.boards[k];
    buildBoard(k);
    const stmW = $("b-stm").getBoundingClientRect().width;
    const room = 790 - stmW - 36;
    let n = b.bestTokens.length;
    for (; n >= 1; n--) {
      $("b-best").innerHTML = `<span class="muted">Best:</span> <b>${b.bestTokens.slice(0, n).map(esc).join(" ")}</b>`;
      if ($("b-best").getBoundingClientRect().width <= room) break;
    }
    if (n < 1) errors.push(`${b.id}: even the first best move does not fit next to the side-to-move label`);
    b.bestHtml = $("b-best").innerHTML;
    b.bestShown = n;

    const head = $("b-head-in");
    const headLines = Math.round(head.getBoundingClientRect().height / (64 * 1.12));
    if (headLines > 2) errors.push(`${b.id}: "head" wraps to ${headLines} lines (max 2)`);
    if (head.scrollWidth > 840) errors.push(`${b.id}: "head" is wider than the text area`);
    const sub = $("b-sub").getBoundingClientRect();
    const subLines = Math.round(sub.height / (37 * 1.36));
    if (subLines > 3) errors.push(`${b.id}: "sub" wraps to ${subLines} lines (max 3)`);
    if (sub.bottom > SAFE_BOTTOM) errors.push(`${b.id}: "sub" reaches y=${Math.round(sub.bottom)}, inside the bottom UI zone`);
  }
  builtBoard = -1;
  return { errors, best: data.boards.map((b) => b.bestShown) };
};

function showScene(id) {
  for (const s of ["intro", "board", "outro"]) $(s).style.display = s === id ? "block" : "none";
}

function buildBoard(k) {
  const b = D.boards[k];
  const blackBottom = b.sideToMove === "b";
  $("b-hdr").innerHTML = `DAY #${D.number} · BOARD <span class="k">${k + 1}</span> / ${D.boards.length} · ${esc(b.phase.toUpperCase())}`;
  $("b-head-in").innerHTML = b.head;
  $("b-sub").innerHTML = b.sub;
  $("b-stm-t").textContent = blackBottom ? "Black to move" : "White to move";
  $("b-dot").style.background = blackBottom ? "transparent" : "var(--bar-white)";
  $("b-dot").style.borderColor = blackBottom ? "var(--muted)" : "var(--bar-white)";
  if (b.bestHtml) $("b-best").innerHTML = b.bestHtml;
  $("b-marker").textContent = `${D.engineShort} ${b.evalText}`;

  let html = "";
  // Squares + coordinates (ranks down the left column, files along the bottom row).
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const file = blackBottom ? 7 - col : col;
      const rank = blackBottom ? row : 7 - row;
      const light = (file + rank) % 2 === 1;
      const bg = light ? "var(--sq-light)" : "var(--sq-dark)";
      const fg = light ? "var(--sq-dark)" : "var(--sq-light)";
      let co = "";
      if (col === 0) co += `<span class="co rk" style="color:${fg}">${rank + 1}</span>`;
      if (row === 7) co += `<span class="co fl" style="color:${fg}">${FILES[file]}</span>`;
      html += `<div class="sq" style="left:${col * SQ}px;top:${row * SQ}px;background:${bg}">${co}</div>`;
    }
  }
  html += `<div id="b-hls"></div>`;
  // Pieces from the FEN placement field.
  const rows = b.fen.split(" ")[0].split("/");
  rows.forEach((r, i) => {
    let f = 0;
    for (const ch of r) {
      if (/\d/.test(ch)) { f += Number(ch); continue; }
      const sq = FILES[f] + (8 - i);
      const [c, rr] = cell(sq, blackBottom);
      const key = (ch === ch.toUpperCase() ? "w" : "b") + ch.toUpperCase();
      html += `<img class="pc" src="${D.pieces[key]}" style="left:${c * SQ}px;top:${rr * SQ}px">`;
      f++;
    }
  });
  html += `<svg id="b-arrows" viewBox="0 0 720 720"></svg>`;
  $("b-board").innerHTML = html;
  $("b-hls").innerHTML = b.highlights
    .map((sq) => {
      const [c, r] = cell(sq, blackBottom);
      return `<div class="hl" style="left:${c * SQ}px;top:${r * SQ}px"></div>`;
    })
    .join("");
  builtBoard = k;
  builtArrowsP = -1;
}

function drawArrows(b, p) {
  if (p === builtArrowsP) return;
  builtArrowsP = p;
  const blackBottom = b.sideToMove === "b";
  const e = easeOut(p);
  let svg = "";
  for (const [from, to, tone] of b.arrows) {
    const [c1, r1] = cell(from, blackBottom);
    const [c2, r2] = cell(to, blackBottom);
    const ax = (c1 + 0.5) * SQ, ay = (r1 + 0.5) * SQ;
    const bx = (c2 + 0.5) * SQ, by = (r2 + 0.5) * SQ;
    const L = Math.hypot(bx - ax, by - ay);
    const ux = (bx - ax) / L, uy = (by - ay) / L;
    const nx = -uy, ny = ux;
    const len = Math.max(0, (L - 14) * e);
    const headL = Math.min(38, len), headW = 25, shaftW = 8.5;
    const tx = ax + ux * len, ty = ay + uy * len;
    const sx = tx - ux * headL, sy = ty - uy * headL;
    const pts = [
      [ax + nx * shaftW, ay + ny * shaftW],
      [sx + nx * shaftW, sy + ny * shaftW],
      [sx + nx * headW, sy + ny * headW],
      [tx, ty],
      [sx - nx * headW, sy - ny * headW],
      [sx - nx * shaftW, sy - ny * shaftW],
      [ax - nx * shaftW, ay - ny * shaftW],
    ];
    const color = tone === "r" ? "var(--tier-red)" : "var(--accent)";
    svg += `<polygon points="${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")}" fill="${color}" fill-opacity="0.9" stroke-linejoin="round"/>`;
  }
  $("b-arrows").innerHTML = svg;
}

window.render = (scene, t) => {
  const last = D.boards.length + 1;
  if (scene === 0) {
    showScene("intro");
    const out = 1 - ramp(t, 2.6, 3.0);
    fadeUp($("i-wm"), ramp(t, 0.1, 0.6), 26, out);
    fadeUp($("i-title"), ramp(t, 0.4, 0.9), 26, out);
    fadeUp($("i-cap"), ramp(t, 0.7, 1.2), 26, out);
    return;
  }
  if (scene === last) {
    showScene("outro");
    fadeUp($("o-title"), ramp(t, 0.1, 0.5));
    [...$("o-rows").children].forEach((row, k) => fadeUp(row, ramp(t, 0.3 + 0.12 * k, 0.7 + 0.12 * k), 20));
    fadeUp($("o-line"), ramp(t, 1.2, 1.6));
    const pu = easeOut(ramp(t, 1.5, 2.0));
    $("o-url").style.opacity = String(pu);
    $("o-url").style.transform = `scale(${(0.85 + 0.15 * pu).toFixed(4)})`;
    return;
  }

  // Board segment (8 s).
  const k = scene - 1;
  const b = D.boards[k];
  showScene("board");
  if (builtBoard !== k) buildBoard(k);
  const blackBottom = b.sideToMove === "b";
  const cin = easeOut(ramp(t, 0, 0.35));
  const out = 1 - ramp(t, 7.6, 8.0);
  const content = cin * out;

  const chrome = (k === 0 ? cin : 1) * (k === D.boards.length - 1 ? out : 1);
  $("b-wm").style.opacity = String(chrome);
  $("b-hdr").style.opacity = String(chrome);

  for (const id of ["b-bar", "b-board", "b-stm"]) $(id).style.opacity = String(content);

  // Eval bar: 0.0 (half) → answer, in the site's win% space.
  const f = 0.5 + (b.barFraction - 0.5) * easeInOut(ramp(t, 0.6, 2.0));
  const whitePx = f * BOARD_H;
  const fill = $("b-fill");
  fill.style.height = `${whitePx.toFixed(2)}px`;
  fill.style.top = blackBottom ? "0px" : "";
  fill.style.bottom = blackBottom ? "" : "0px";
  const edgeY = blackBottom ? whitePx : BOARD_H - whitePx;
  $("b-edge").style.top = `${edgeY.toFixed(2)}px`;
  $("b-edge").style.opacity = String(ramp(t, 0.6, 0.9));
  const marker = $("b-marker");
  marker.style.top = `${(BOARD_TOP + Math.max(23, Math.min(BOARD_H - 23, edgeY))).toFixed(2)}px`;
  const pm = easeOut(ramp(t, 1.9, 2.3));
  marker.style.opacity = String(pm * out);
  marker.style.transform = `translateX(${((1 - pm) * 16).toFixed(2)}px)`;

  fadeUp($("b-head"), ramp(t, 2.1, 2.5), 26, out);
  const pa = ramp(t, 3.0, 3.6);
  drawArrows(b, pa);
  $("b-arrows").style.opacity = String(Math.min(1, pa * 3) * out);
  $("b-hls").style.opacity = String(easeOut(pa) * out);
  fadeUp($("b-best"), ramp(t, 3.9, 4.3), 14, out);
  fadeUp($("b-sub"), ramp(t, 4.7, 5.1), 20, out);
};
