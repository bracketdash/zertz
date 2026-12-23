"use strict";
/* Node tests for zertz.js, the ZÈRTZ rules: npm test. */
const G = require("../zertz.js");
const { check, eq, section, done } = require("./check.js").suite();

const seeded = (s) => () => ((s = (Math.imul(s, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
const pick = (list, rng) => list[Math.floor(rng() * list.length)];
const at = G.indexOf;
/** A state with marbles and missing rings at [q, r]: { k: [[0, 0]], x: [...] }. */
const board = (pieces, c = [[0, 0, 0], [0, 0, 0]], t = 1, fill = ".") => {
  const b = Array(G.SIZE).fill(fill);
  for (const [piece, list] of Object.entries(pieces)) for (const [q, r] of list) b[at(q, r)] = piece === "o" ? "." : piece;
  return G.stateFor(b.join(""), c, t);
};

/** Every move again, the slow and plain way, on rows and columns. */
function plainMoves(state, player) {
  const board = new Map(G.POINTS.map(({ q, r }, i) => [`${q},${r}`, state.b[i]])), get = (q, r) => board.get(`${q},${r}`) ?? "x";
  const around = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]], out = [];
  const go = (q, r, path) => {
    const me = get(q, r);
    let more = false;
    for (const [x, y] of around) {
      const mid = get(q + x, r + y);
      if (!"wgk".includes(mid) || get(q + 2 * x, r + 2 * y) !== ".") continue;
      more = true;
      board.set(`${q},${r}`, ".").set(`${q + x},${r + y}`, ".").set(`${q + 2 * x},${r + 2 * y}`, me);
      go(q + 2 * x, r + 2 * y, path.concat(at(q + 2 * x, r + 2 * y)));
      board.set(`${q},${r}`, me).set(`${q + x},${r + y}`, mid).set(`${q + 2 * x},${r + 2 * y}`, ".");
    }
    if (!more && path.length > 1) out.push(path.join());
  };
  for (const { q, r } of G.POINTS) if ("wgk".includes(get(q, r))) go(q, r, [at(q, r)]);
  if (out.length) return out.sort().join(" ");
  const have = state.p.some((n) => n) ? state.p : state.c[player - 1];
  for (const spot of G.POINTS) {
    if (get(spot.q, spot.r) !== ".") continue;
    board.set(`${spot.q},${spot.r}`, "w");
    const loose = G.POINTS.filter(({ q, r }) => get(q, r) === "." && around.some(([x, y], d) => get(q + x, r + y) === "x" && get(q + around[(d + 1) % 6][0], r + around[(d + 1) % 6][1]) === "x")).map(({ q, r }) => at(q, r));
    board.set(`${spot.q},${spot.r}`, ".");
    [..."wgk"].forEach((put, k) => { if (have[k]) for (const x of loose.length ? loose : [-1]) out.push([put, at(spot.q, spot.r), x].join()); });
  }
  return out.sort().join(" ");
}
const nameOf = (m) => (m.path ? m.path.join() : [m.put, m.at, m.out].join());

section("Putting marbles down", () => {
  const start = G.initialState();
  eq("the start", [G.SIZE, start.b.split("").filter((_, i) => G.isLoose(start.b, i)).length, G.allMoves(start, 1).length], [37, 18, 3 * (18 * 17 + 19 * 18)]);
  const next = G.getNextState(start, 1, { put: "w", at: at(0, 0), out: at(3, 0) }).state;
  eq("a marble goes down and a ring goes away", [next.b[at(0, 0)], next.b[at(3, 0)], next.p, next.t], ["w", "x", [5, 8, 10], 2]);
  const own = { ...board({}), p: [0, 0, 0], c: [[0, 2, 0], [1, 0, 0]] };
  eq("with none left, you use ones you've won", [G.colorsFor(own, 1), G.colorsFor(own, 2)], [["g"], ["w"]]);
});

section("Jumping", () => {
  const two = board({ k: [[-3, 0]], w: [[-2, 0]], g: [[0, 0]] });
  eq("you have to, all the way", G.allMoves(two, 1), [{ path: [at(-3, 0), at(-1, 0), at(1, 0)] }]);
  const next = G.getNextState(two, 1, G.allMoves(two, 1)[0]).state;
  eq("and win what you jump", [next.c[0], next.b[at(1, 0)], next.b[at(-2, 0)]], [[1, 1, 0], "k", "."]);
  check("not onto a missing ring", !G.canJump(board({ k: [[1, 0]], w: [[2, 0]], x: [[3, 0], [0, 0]] }).b));
  eq("either marble can jump the other", G.allMoves(board({ k: [[0, 0]], w: [[1, 0]] }), 1).map((m) => m.path.length), [2, 2]);
});

section("Cutting off", () => {
  // Two rings on their own, one with a marble. Filling the other wins both.
  const state = board({ o: [[-3, 0], [-2, 0], [1, 0], [2, 0], [1, 1], [2, -1]], w: [[-3, 0]] }, undefined, 1, "x");
  const full = G.getNextState(state, 1, { put: "g", at: at(-2, 0), out: at(1, 1) }).state;
  eq("full rings on their own are won", [full.c[0], full.b[at(-3, 0)], full.b[at(-2, 0)]], [[1, 1, 0], "x", "x"]);
  const open = G.getNextState(state, 1, { put: "g", at: at(1, 0), out: at(1, 1) }).state;
  eq("with an empty one, they stay", [open.c[0], open.b[at(-3, 0)]], [[0, 0, 0], "w"]);
});

section("Winning", () => {
  eq("four white, five gray, six black or three of each", [[4, 0, 0], [0, 5, 0], [0, 0, 6], [3, 3, 3], [3, 4, 2], [3, 2, 5]].map(G.hasWon), [true, true, true, true, false, false]);
  const state = board({ k: [[0, 0]], w: [[1, 0]] }, [[3, 0, 0], [0, 0, 0]]);
  const next = G.getMoves(state, 1)[0];
  eq("and MinnieMax sees it", G.getNextState(state, 1, next).state.w, 1);
});

section("Random games", () => {
  const rng = seeded(5), bad = { moves: 0, last: 0, shown: 0, valid: 0, turn: 0 };
  let steps = 0, ends = 0, jumps = 0, cut = 0;
  for (let g = 0; g < 45; g++) {
    let state = G.initialState(), player = 1;
    for (let k = 0; k < 90 && !state.w; k++) {
      const all = G.allMoves(state, player), shown = G.getMoves(state, player);
      if (all.map(nameOf).sort().join(" ") !== plainMoves(state, player)) bad.moves++;
      const names = new Set(all.map(nameOf));
      if (!shown.length || shown.some((m) => !names.has(nameOf(m)))) bad.shown++;
      const move = pick(rng() < 0.6 ? shown.slice(0, 6) : all, rng), before = { state, player }, now = G.getNextState(state, player, move);
      if (!G.lastMoves([before, now]).some((m) => G.sameMove(m, move))) bad.last++;
      if (move.path) jumps++;
      else if (now.state.c.flat().join() !== state.c.flat().join() && state.p.some((n) => n)) cut++;
      ({ state, player } = now);
      steps++;
      if (!G.isValid(JSON.parse(JSON.stringify(state)))) bad.valid++;
      if (state.t !== player) bad.turn++;
    }
    if (state.w) ends++;
  }
  check(`played enough (${steps} moves, ${jumps} jumps, ${cut} cut off, ${ends} finished)`, steps > 900 && ends > 30 && jumps > 200 && cut > 5);
  eq("every move matches a plain second version of the rules, and no marble is lost", bad, { moves: 0, last: 0, shown: 0, valid: 0, turn: 0 });
});

section("Boards set by hand, and saves", () => {
  const s = G.initialState();
  eq("nonsense isn't valid", [null, {}, { ...s, b: "w" }, { ...s, p: [1, 1, 1] }, { ...s, t: 3 }].map(G.isValid), Array(5).fill(false));
  const none = [[0, 0, 0], [0, 0, 0]];
  eq("what's wrong", [["w".repeat(7) + ".".repeat(30), none], [s.b, [[4, 0, 0], [0, 0, 0]]], ["x".repeat(37), none], [s.b, none]].map((x) => G.problemWith(...x)), ["many", "over", "none", ""]);
});

section("Wins on the spot", () => {
  const rng = seeded(11);
  let missed = 0, wins = 0;
  for (let g = 0; g < 60; g++) {
    let state = G.initialState(), player = 1;
    for (let k = 0; k < 80 && !state.w; k++) {
      const all = G.allMoves(state, player), winning = (m) => G.getNextState(state, player, m).state.w === player;
      if (state.c[player - 1].some((n) => n > 1) && all.some(winning)) { wins++; if (!G.getMoves(state, player).some(winning)) missed++; }
      ({ state, player } = G.getNextState(state, player, pick(all, rng)));
    }
  }
  check(`enough of them (${wins})`, wins > 40);
  eq("one is always offered, whatever color it takes", missed, 0);
  const b = "w" + "x".repeat(20) + "." .repeat(16), none = [0, 0, 0];
  eq("a marble cut off on its own has been won already", G.problemWith(b, [none, none]), "apart");
});

/* ---------- MinnieMax on its own: the app's search, with no page ---------- */
const MinnieMax = require("minnie-max");
const timer = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => (ms ? timer(fn, ms, ...args) : setImmediate(fn, ...args));
const search = (state, player, movesAhead) =>
  new MinnieMax({
    getMoves: (a) => G.getMoves(a.state, a.player),
    getNextState: (a) => G.getNextState(a.state, a.player, a.move),
    getStateScore: (a) => G.getStateScore(a.state, a.player, a.movesRemaining),
    isGameOver: (a) => G.isOver(a.state),
    getStateKey: (a) => G.keyOf(a.state),
    maxMovesAhead: movesAhead, efforts: { medium: Infinity },
  }).getScoredMoves(state, player);

/** The value of a position, trying everything it's shown. */
function plain(state, player, me, depth) {
  if (G.isOver(state) || depth === 0) return G.getStateScore(state, me, depth) - G.getStateScore(state, G.other(me), depth);
  const values = G.getMoves(state, player).map((m) => G.getNextState(state, player, m)).map((s) => plain(s.state, s.player, me, depth - 1));
  return player === me ? Math.max(...values) : Math.min(...values);
}

section("MinnieMax", async () => {
  const rng = seeded(4);
  let wrong = 0, tried = 0;
  for (let g = 0; g < 16; g++) {
    let state = G.initialState(), player = 1;
    for (let k = 0; k < 4 + g && !state.w; k++) ({ state, player } = G.getNextState(state, player, pick(G.getMoves(state, player), rng)));
    if (state.w) continue;
    tried++;
    const mine = (await search(state, player, 2))[0].score, real = plain(state, player, player, 2);
    if (G.outcome(real) === "even" ? Math.abs(mine - real) > 1e-6 : G.outcome(mine) !== G.outcome(real)) wrong++;
  }
  check("played enough", tried > 8);
  eq(`scores ${tried} boards as a plain search does`, wrong, 0);
}).then(() => done());
