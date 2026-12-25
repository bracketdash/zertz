const Z = window.Zertz;
const STORAGE_KEY = "zertz";
const DOWN = Math.sqrt(3) / 2; // from one row of rings to the next, when rings are 1 apart

const $ = (id) => document.getElementById(id);
const boardEl = $("board"), statusEl = $("status"), hintEl = $("hint"), poolEl = $("pool"), paletteEl = $("palette");
const wonEls = { 1: $("won1"), 2: $("won2") }, undoEl = $("undo"), turnEl = $("switch-turn"), editEl = $("edit"), clearEl = $("clear");

let scores = null; // every move with its score, best first, for the board shown
let color = "k";   // the marble a tap puts down
let put = -1;      // where one has just gone down, while its loose ring is being picked
let path = null;   // the spots of the jump being made so far
let brush = "w";   // what a tap puts there while editing
let cells = [];
let played = null; // the move just tapped in, whose first part has been shown already
let tapped = null; // the same move, kept while it's the last one

const current = (minnie) => {
  const { state, player } = minnie.getState();
  return { state, player: player === 2 ? 2 : 1 };
};
/** What the board shows: the game, or the board being edited. */
const shown = (minnie) => (minnie.editing ? { state: Z.stateFor(minnie.editing.state.b, minnie.editing.state.c, minnie.editing.player), player: minnie.editing.player } : current(minnie));

/** Is the board being edited still the way it was? Then Done just goes back to the game, even one that's over. */
const asItWas = (minnie) => JSON.stringify(minnie.editing.state) === JSON.stringify(current(minnie).state);

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const colorName = (c) => Z.COLOR_NAMES[c];
const nameOf = (c) => (c === "x" ? "no ring" : c === "." ? "empty ring" : `${colorName(c)} marble`);
const marble = (c) => `<span class="marble ${c}"></span>`;

/* ---------- the board ---------- */

/** Where a spot is, in rings across and down. */
const placeOf = (i) => ({ x: Z.POINTS[i].q + Z.POINTS[i].r / 2 + 3.5, y: (Z.POINTS[i].r + 3) * DOWN + 0.5 });

function build() {
  cells = Z.POINTS.map((_, i) => {
    const el = document.createElement("button"), { x, y } = placeOf(i);
    el.type = "button";
    el.dataset.i = i;
    el.style.left = `calc(var(--u) * ${(x - 0.5).toFixed(3)})`;
    el.style.top = `calc(var(--u) * ${(y - 0.5).toFixed(3)})`;
    el.innerHTML = '<span class="ring"></span><span class="marble" hidden></span>';
    boardEl.append(el);
    return el;
  });
  poolEl.innerHTML = [...Z.COLORS].map((c) => `<button type="button" class="ps-plain" data-color="${c}">${marble(c)}<span></span></button>`).join("");
  paletteEl.innerHTML = [..."wgk.x"].map((c) => `<button type="button" class="ps-plain" data-piece="${c}" aria-label="${nameOf(c)}">${c === "." ? '<span class="ring"></span>' : c === "x" ? '<svg viewBox="0 0 24 24" aria-hidden="true" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>' : marble(c)}</button>`).join("");
}

/** Which way an arrow key goes from a spot: to the nearest one that can be used, more that way than sideways. */
const AIM = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
function towards(i, { key }) {
  const aim = AIM[key];
  if (!aim) return undefined;
  const from = placeOf(i);
  let best = i, least = Infinity;
  cells.forEach((el, j) => {
    if (j === i || el.disabled) return;
    const at = placeOf(j), x = at.x - from.x, y = at.y - from.y, ahead = x * aim[0] + y * aim[1], aside = Math.abs(x * aim[1]) + Math.abs(y * aim[0]);
    if (ahead < 0.1 || aside > ahead * 1.8) return;
    if (ahead + aside * 1.5 < least) { least = ahead + aside * 1.5; best = j; }
  });
  return best;
}
const keys = Playset.grid.keys(boardEl, { cells: () => cells, cols: 7, to: towards });

/** The jumps that go on from the hops made so far. */
const goingOn = (moves) => moves.filter((m) => m.path && path.every((i, k) => m.path[k] === i));

/* ---------- drawing ---------- */

function render(minnie) {
  const { state, player } = shown(minnie), editing = !!minnie.editing;
  const drawn = !editing && minnie.isDrawByRepetition(); // the same position came up a third time
  const over = !editing && (Z.isOver(state) || drawn), aiTurn = minnie.isAiTurn(); // MinnieMax is choosing its own move
  const live = !editing && !over && !aiTurn, jumping = live && Z.canJump(state.b), moves = jumping ? Z.allMoves(state, player) : [];
  const usable = Z.colorsFor(state, player);
  if (!usable.includes(color)) color = usable[usable.length - 1] || "k";
  const best = live && scores ? scores[0].move : null;

  // The board as far as this turn has got.
  const b = [...state.b];
  if (put >= 0) b[put] = color;
  if (path) {
    for (const i of Z.jumpedBy(path)) b[i] = ".";
    b[path[0]] = ".";
    b[path[path.length - 1]] = state.b[path[0]];
  }
  const loose = new Set(put >= 0 ? b.map((_, i) => i).filter((i) => Z.isLoose(b, i)) : []);
  const targets = new Set(path ? goingOn(moves).map((m) => m.path[path.length]).filter((i) => i !== undefined) : []), jumpers = new Set(moves.map((m) => m.path[0]));
  const last = editing || path || put >= 0 ? null : lastOf(minnie), lastAt = last ? last.path ? [last.path[0], last.path[last.path.length - 1]] : [last.at, last.out] : [];

  // The best move, as long as what's been done so far is part of it.
  const marks = new Map(); // spot: { faint, ring, badge, out, say }
  if (best && best.path && (!path || path.every((i, k) => best.path[k] === i))) {
    if (!path) marks.set(best.path[0], { ring: true, say: "this marble" });
    best.path.slice(path ? path.length : 1).forEach((i, k, list) => marks.set(i, { ...(marks.get(i) || {}), faint: state.b[best.path[0]], badge: list.length > 1 ? k + 1 : "", say: "to here" }));
  } else if (best && best.put && (put < 0 || (put === best.at && color === best.put))) {
    if (put < 0) marks.set(best.at, { faint: best.put, ring: true, badge: "+", say: `put a ${colorName(best.put)} marble here` });
    if (best.out >= 0) marks.set(best.out, { out: true, say: "take this ring away" });
  }

  cells.forEach((el, i) => {
    const c = b[i], ball = el.children[1], mark = marks.get(i), has = Z.isMarble(c), isLast = lastAt.includes(i);
    const faint = !has && mark && mark.faint;
    ball.className = `marble ${has ? c : faint ? `${faint} faint` : ""}${mark && (mark.ring || faint) ? " is-suggested" : ""}`;
    ball.hidden = !has && !faint;
    if (el.children[2]) el.children[2].remove();
    if (mark && (mark.badge || mark.out)) el.insertAdjacentHTML("beforeend", `<span class="badge${mark.out ? " out" : ""}">${mark.out ? "×" : mark.badge}</span>`);
    const target = targets.has(i), isLoose = loose.has(i), held = i === put || (path && i === path[path.length - 1]);
    el.className = `ps-plain spot${c === "x" ? " gone" : ""}${isLast ? " last" : ""}${held ? " is-picked" : ""}${target ? " target" : ""}${isLoose ? " loose" : ""}${mark && mark.out ? " lift" : ""}`;
    el.disabled = !(editing || target || isLoose || (held && (put >= 0 || path.length === 1)) || (jumping && (!path || path.length === 1) && jumpers.has(i)) || (live && !jumping && put < 0 && c === "."));
    let label = `Row ${Z.POINTS[i].r + 4}, ${Z.POINTS[i].q + Math.min(3, 3 + Z.POINTS[i].r) + 1}: ${nameOf(c)}`;
    if (editing) label += ", tap to change";
    else if (target) label += ", jump to here";
    else if (isLoose) label += ", take this ring away";
    else if (i === put) label += ", tap to take it back";
    if (mark) label += `, best move: ${mark.say}`;
    if (isLast) label += ", last move";
    el.setAttribute("aria-label", label);
  });
  boardEl.classList.toggle("editing", editing);

  for (const p of [1, 2]) {
    const el = wonEls[p], tag = editing ? "button" : "span";
    const html = `<span>Player ${p}</span>${[...Z.COLORS].map((c, k) => `<${tag} ${editing ? `type="button" data-k="${k}" aria-label="Player ${p} has ${state.c[p - 1][k]} ${colorName(c)}, tap to change"` : `role="img" aria-label="${state.c[p - 1][k]} ${colorName(c)}"`} class="count">${marble(c)}${state.c[p - 1][k]}</${tag}>`).join("")}`;
    if (el.dataset.html !== html) {
      const at = [...el.children].indexOf(document.activeElement);
      el.dataset.html = html;
      el.innerHTML = html;
      if (at > 0) el.children[at].focus();
    }
    el.classList.toggle("is-turn", !over && p === player);
  }
  const own = !state.p.some((n) => n > 0);
  poolEl.hidden = editing || over || jumping;
  poolEl.querySelectorAll("button").forEach((el, k) => {
    const c = Z.COLORS[k], n = own ? state.c[player - 1][k] : state.p[k];
    el.querySelector("span:last-child").textContent = n;
    el.setAttribute("aria-label", `${colorName(c)}, ${n} left`);
    el.setAttribute("aria-pressed", String(c === color));
    el.disabled = aiTurn || !n || put >= 0;
  });
  paletteEl.hidden = !editing;
  paletteEl.querySelectorAll("button").forEach((el) => el.setAttribute("aria-pressed", String(el.dataset.piece === brush)));

  statusEl.classList.toggle("is-over", over);
  if (drawn) statusEl.textContent = "A draw: the same position came up three times.";
  else if (over) statusEl.textContent = state.w === 3 ? "A draw" : `Player ${state.w} wins!`;
  else statusEl.textContent = `Player ${player}'s turn`;
  hintEl.textContent = hintText(minnie, state, player, { over, drawn, aiTurn, jumping });
  undoEl.disabled = !minnie.canUndo();
  turnEl.textContent = `Player ${Z.other(player)}'s turn instead`;
  turnEl.disabled = aiTurn || over;
  editEl.textContent = editing ? "Done" : "Edit board";
  editEl.disabled = editing ? !asItWas(minnie) && !!Z.problemWith(state.b, state.c) : aiTurn;
  editEl.classList.toggle("ps-btn--primary", editing);
  clearEl.hidden = !editing;
  keys.keep();
}

function hintText(minnie, state, player, { over, drawn, aiTurn, jumping }) {
  if (minnie.editing) {
    const wrong = !asItWas(minnie) && Z.problemWith(state.b, state.c);
    if (wrong === "many") return "That's too many marbles: there are 6 white, 8 gray and 10 black, with the ones that have been won.";
    if (wrong === "over") return "Someone has enough marbles to have won, so that game would be over.";
    if (wrong === "apart") return "Marbles cut off on rings of their own, with none empty, have been won. Take those rings away and add the marbles to a count.";
    if (wrong === "none") return "There has to be a ring to put a marble on, or a jump to make.";
    return "Pick a marble, a ring or ✕ for no ring, then tap the board. Tap the counts to change what each player has won.";
  }
  if (drawn) return "Undo a move, edit the board or start a new game.";
  if (over) {
    if (state.w === 3) return "Nobody can go on.";
    const won = state.c[state.w - 1], k = Z.GOALS.findIndex((n, j) => won[j] >= n);
    return k < 0 ? "Three of each color." : `${won[k]} ${colorName(Z.COLORS[k])} marbles.`;
  }
  if (aiTurn) return `MinnieMax is choosing Player ${player}'s move…`;
  if (put >= 0) return "Now tap one of the red rings to take it away. Tap the marble to take it back.";
  if (path) return path.length > 1 ? "Keep jumping: tap where to land next." : "Tap where to jump, or another marble.";
  if (!scores) return jumping ? "There's a jump, so one has to be made. Thinking…" : "Thinking…";
  const { move, depth } = scores[0];
  let what;
  if (move.path) what = `jump with the outlined marble, winning ${Z.jumpedBy(move.path).map((i) => colorName(state.b[i])).join(", ").replace(/, (?!.*, )/, " and ")}`;
  else what = `put a ${colorName(move.put)} marble at the +${move.out < 0 ? "" : ", then take away the ring marked ×"}`;
  // MinnieMax isn't shown every move, so a win further off than this one is only likely.
  const { outcome, moves } = MinnieMax.readScore(scores[0], Z.WIN), mine = Math.ceil(moves / 2);
  if (outcome === "win") return moves === 1 ? `Best move: ${what}. That wins!` : `Best move: ${what}. Player ${player} should win ${mine === 1 ? "from here" : `in ${mine} moves`}.`;
  if (outcome === "lose") return `Best try: ${what}. Player ${Z.other(player)} should win from here.`;
  return `Best move, looking ${plural(depth, "move")} ahead: ${what}.`;
}

/* ---------- showing a move happen ---------- */

/** How many times normal speed to play: the switch in the header (speed.js, shared by all the apps). */
const rate = () => window.AnimationSpeed?.rate() ?? 1;
const isCalm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let seen = null; // the last step drawn, so only a new move is animated
let moving = []; // the animations running now

function run(el, frames, options) {
  const a = el.animate(frames, { fill: "backwards", ...options });
  a.playbackRate = rate();
  moving.push(a);
  return a;
}

/** Stop what's playing: the board is up to date already, so it's just drawn as it is. */
function stopMoving() {
  moving.forEach((a) => a.cancel());
  moving = [];
  boardEl.querySelectorAll(".ghost").forEach((el) => el.remove());
}

/** The move that made the last step. Two can make the same board, so it's the one tapped in if there is one. */
function lastOf(minnie) {
  const list = Z.lastMoves(minnie.history);
  return list.find((m) => Z.sameMove(m, tapped)) || list[0] || null;
}

const HOP = 300, LAND = 200;
const land = (i) => run(cells[i].children[1], [{ transform: "translateY(-12px) scale(1.25)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: LAND, easing: "ease-in" });

/** Something that's leaving the board, fading where it was: a marble as it's won, or a ring sliding off. */
function leave(i, html, delay, away = false) {
  const el = document.createElement("span"), { x, y } = placeOf(i);
  el.className = "spot ghost";
  el.setAttribute("aria-hidden", "true");
  el.style.left = cells[i].style.left;
  el.style.top = cells[i].style.top;
  el.innerHTML = html;
  boardEl.append(el);
  const far = Math.hypot(x - 3.5, y - 3.1) || 1, out = away ? `translate(${((x - 3.5) / far) * 34}px, ${((y - 3.1) / far) * 34}px)` : "scale(0.5)";
  const a = run(el, [{ transform: "none", opacity: 1 }, { transform: out, opacity: 0 }], { delay, duration: 280, easing: "ease-in", fill: "both" });
  a.onfinish = a.oncancel = () => el.remove();
}

/** Hop a marble along a path, from its `first` hop on, taking what it jumps. `was` is the board before it. */
function hop(spots, was, first = 0) {
  const end = spots[spots.length - 1], ball = cells[end].children[1], hops = spots.length - 1 - first, taken = Z.jumpedBy(spots);
  const at = (i, up = "") => `translate(${cells[i].offsetLeft - cells[end].offsetLeft}px, ${cells[i].offsetTop - cells[end].offsetTop}px)${up}`;
  const frames = [];
  for (let k = first; k < spots.length - 1; k++) {
    frames.push({ transform: at(spots[k]), offset: (k - first) / hops, easing: "ease-in" });
    frames.push({ transform: at(taken[k], " scale(1.2)"), offset: (k - first + 0.5) / hops, easing: "ease-out" });
    leave(taken[k], `<span class="ring"></span>${marble(was[taken[k]])}`, (k - first) * HOP + HOP * 0.45);
  }
  frames.push({ transform: "none", offset: 1 });
  run(ball, frames, { duration: HOP * hops });
  run(cells[end], [{ zIndex: 4 }, { zIndex: 4 }], { duration: HOP * hops });
  return HOP * hops;
}

/** Show the last move: a marble drops and a ring slides off, or a marble hops. Marbles cut off go last. */
function animate(minnie, before, already) {
  const move = lastOf(minnie);
  if (!move) return; // the board was edited, or the turn handed over
  const was = before.state.b, now = minnie.getState().state.b;
  let time;
  if (move.path) time = hop(move.path, was, already ? move.path.length - 2 : 0);
  else {
    const start = already ? 0 : LAND + 60;
    if (!already && now[move.at] !== "x") land(move.at);
    if (move.out >= 0) leave(move.out, '<span class="ring"></span>', start, true);
    time = start + 280;
    [...now].forEach((c, i) => {
      if (c !== "x" || was[i] === "x" || i === move.out) return;
      leave(i, `<span class="ring"></span>${marble(i === move.at ? move.put : was[i])}`, start + 260); // cut off
      time = start + 560;
    });
  }
  minnie.minMoveTime = (time + 450) / rate(); // MinnieMax's next move waits for this one to play out
}

/* ---------- thinking ---------- */

function think(minnie) {
  scores = null;
  put = -1;
  path = null;
  render(minnie);
  minnie.getSuggestions().then((moves) => {
    if (!moves) return; // nothing to show, or the board has changed since
    scores = moves;
    render(minnie);
  });
}

/** Something changed: draw it, think about it, and show how it happened if it's a new step. */
function changed(minnie) {
  const { history } = minnie, now = history[history.length - 1], before = history[history.length - 2];
  const isNew = !!before && before === seen && now !== seen, already = !!played;
  if (now !== seen) {
    stopMoving();
    tapped = played;
  }
  seen = now;
  played = null;
  think(minnie);
  if (isNew && !isCalm()) animate(minnie, before, already);
}

/* ---------- moves and tools ---------- */

function play(minnie, move, byHand = false) {
  if (minnie.editing || minnie.isAiTurn() || minnie.isDrawByRepetition()) return false;
  const { state, player } = current(minnie);
  if (!Z.isLegal(state, player, move)) return false;
  played = byHand ? move : null;
  const next = Z.getNextState(state, player, move);
  minnie.pushState(next.state, next.player); // onChange thinks about the new board
  return true;
}

function tap(minnie, i) {
  if (minnie.editing) {
    const { b } = minnie.editing.state;
    minnie.editing.state.b = b.slice(0, i) + (b[i] === brush && brush !== "." ? "." : brush) + b.slice(i + 1);
    return render(minnie);
  }
  const { state, player } = current(minnie);
  if (Z.canJump(state.b)) {
    const moves = Z.allMoves(state, player);
    if (path) {
      const was = path;
      path = path.concat(i);
      const on = goingOn(moves), done = on.find((m) => m.path.length === path.length);
      if (done) return play(minnie, done, true);
      if (on.length) {
        stopMoving();
        render(minnie);
        if (!isCalm()) hop(path, state.b, path.length - 2);
        return;
      }
      path = was;
      if (path.length > 1) return; // partway through: it has to go on
    }
    path = moves.some((m) => m.path[0] === i) && !(path && path[0] === i) ? [i] : null;
    return render(minnie);
  }
  if (put >= 0) {
    if (i !== put) return play(minnie, { put: color, at: put, out: i }, true);
    put = -1; // take it back
    stopMoving();
    return render(minnie);
  }
  if (play(minnie, { put: color, at: i, out: -1 })) return; // no ring to take away
  put = i;
  stopMoving();
  render(minnie);
  if (!isCalm()) land(i);
}

/** Keep the edited board as a new step, so Undo brings back the old one. */
function stopEditing(minnie) {
  const { state, player } = minnie.editing;
  if (!Z.problemWith(state.b, state.c)) minnie.stopEditing(Z.stateFor(state.b, state.c, player));
  else if (asItWas(minnie)) minnie.cancelEditing();
}

build();

new MinnieMax({
  el: document.querySelector(".minniemax"),
  localStorageKey: STORAGE_KEY,
  forceHighlight: "This trainer is for finding good moves. It isn't a replacement for ZÈRTZ, so the best move always shows. To play without it, get the real game.",
  initialState: Z.initialState(),
  getMoves: ({ state, player }) => Z.getMoves(state, player),
  getNextState: ({ state, player, move }) => Z.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => Z.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => Z.isOver(state),
  getStateKey: ({ state }) => Z.keyOf(state),
  isValidState: ({ state, player }) => Z.isValid(state) && state.t === (player === 2 ? 2 : 1),
  onChange: ({ minnie }) => changed(minnie),
  onReady: ({ minnie }) => {
    seen = minnie.getState();
    const on = (el, selector, fn) => el.addEventListener("click", (e) => {
      const hit = e.target.closest(selector);
      if (hit) fn(hit);
    });
    on(boardEl, "button.spot", (el) => tap(minnie, +el.dataset.i));
    on(poolEl, "button", (el) => { color = el.dataset.color; render(minnie); });
    on(paletteEl, "button", (el) => { brush = el.dataset.piece; render(minnie); });
    for (const p of [1, 2]) on(wonEls[p], "button", (el) => {
      if (!minnie.editing) return;
      const won = minnie.editing.state.c[p - 1], k = +el.dataset.k;
      won[k] = (won[k] + 1) % Z.GOALS[k];
      render(minnie);
    });
    undoEl.addEventListener("click", () => minnie.undo());
    turnEl.addEventListener("click", () => {
      if (minnie.editing) return minnie.switchTurn();
      const { state, player } = current(minnie);
      minnie.switchTurn({ ...state, t: Z.other(player) });
    });
    editEl.addEventListener("click", () => {
      stopMoving();
      if (minnie.editing) return stopEditing(minnie);
      put = -1;
      path = null;
      minnie.startEditing();
    });
    clearEl.addEventListener("click", () => {
      if (!minnie.editing) return;
      Object.assign(minnie.editing.state, { b: ".".repeat(Z.SIZE), c: [[0, 0, 0], [0, 0, 0]] });
      render(minnie);
    });
    window.ZertzApp = {
      minnie, play,
      get scores() { return scores; },
      get editing() { return !!minnie.editing; },
    };
  },
});
