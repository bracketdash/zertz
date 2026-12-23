/* ZÈRTZ rules and scoring for MinnieMax, shared by the page and the tests.
 *
 * A state is { b, p, c, t, w }:
 *   b  the 37 spots, a character each, row by row from the top: "w", "g" or "k" a white, gray or black
 *      marble on its ring, "." a ring with nothing on it, "x" a ring that's gone
 *   p  the marbles left to put down, [white, gray, black]
 *   c  the marbles each side has won, [[white, gray, black], [white, gray, black]]
 *   t  whose turn it is, 1 or 2
 *   w  0 while the game is on, 1 or 2 for who has won, or 3 for a draw
 * Either side may use any color.
 *
 * A move is { put, at, out }: a marble ("w", "g" or "k") on an empty ring, then a loose ring taken away
 * (-1 when none is loose). Or it's { path: [from, to, to…] }, a marble jumping others, which you have to
 * do whenever you can, as far as it goes.
 */
(function (root) {
  "use strict";

  const WIN = 100000, COLORS = "wgk", SIZE = 37;
  const POOL = [6, 8, 10], GOALS = [4, 5, 6], EACH = 3; // four white, five gray, six black, or three of each
  const COLOR_NAMES = { w: "white", g: "gray", k: "black" };

  /* The spots: a hexagon with four to a side. r is the row, and q goes along it. */
  const POINTS = [], INDEX = new Map();
  for (let r = -3; r <= 3; r++) for (let q = -3; q <= 3; q++) if (Math.abs(q + r) <= 3) { INDEX.set(q + "," + r, POINTS.length); POINTS.push({ q, r }); }
  const indexOf = (q, r) => INDEX.get(q + "," + r) ?? -1;
  const WAYS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]; // all the way around, in order
  const NEXT = POINTS.map(({ q, r }) => WAYS.map(([dq, dr]) => indexOf(q + dq, r + dr)));
  const JUMP = POINTS.map(({ q, r }) => WAYS.map(([dq, dr]) => indexOf(q + dq * 2, r + dr * 2)));

  const other = (player) => (player === 1 ? 2 : 1);
  const isMarble = (c) => c !== "." && c !== "x";
  const initialState = () => ({ b: ".".repeat(SIZE), p: POOL.slice(), c: [[0, 0, 0], [0, 0, 0]], t: 1, w: 0 });
  const isOver = (state) => state.w !== 0;

  /** Can any marble jump another? */
  function canJump(b) {
    for (let i = 0; i < SIZE; i++) {
      if (!isMarble(b[i])) continue;
      for (let d = 0; d < 6; d++) { const j = JUMP[i][d]; if (j >= 0 && b[j] === "." && isMarble(b[NEXT[i][d]])) return true; }
    }
    return false;
  }

  /** Every jump there is, each as far as it can go. `b` is an array, put back as it was. */
  function jumpsOf(b) {
    const out = [];
    const go = (i, path, me) => {
      let more = false;
      for (let d = 0; d < 6; d++) {
        const j = JUMP[i][d], mid = NEXT[i][d];
        if (j < 0 || b[j] !== "." || !isMarble(b[mid])) continue;
        more = true;
        const was = b[mid];
        b[mid] = b[i] = ".";
        b[j] = me;
        path.push(j);
        go(j, path, me);
        path.pop();
        b[j] = ".";
        b[i] = me;
        b[mid] = was;
      }
      if (!more && path.length > 1) out.push(path.slice());
    };
    for (let i = 0; i < SIZE; i++) if (isMarble(b[i])) go(i, [i], b[i]);
    return out;
  }

  /** The spots a path jumps over. */
  const jumpedBy = (path) => path.slice(1).map((to, k) => NEXT[path[k]][JUMP[path[k]].indexOf(to)]);

  /** A ring that's empty and can slide off: two next to each other around it are gone. */
  function isLoose(b, i) {
    if (b[i] !== ".") return false;
    const gone = (d) => { const j = NEXT[i][d]; return j < 0 || b[j] === "x"; };
    for (let d = 0; d < 6; d++) if (gone(d) && gone((d + 1) % 6)) return true;
    return false;
  }

  /** What color a side can put down: from the pool, or from its own marbles once that's empty. */
  function colorsFor(state, player) {
    const from = state.p.some((n) => n > 0) ? state.p : state.c[player - 1];
    return [...COLORS].filter((_, k) => from[k] > 0);
  }

  /** Every legal move. */
  function allMoves(state, player) {
    if (state.w) return [];
    if (canJump(state.b)) return jumpsOf([...state.b]).map((path) => ({ path }));
    const b = [...state.b], out = [], colors = colorsFor(state, player), empty = [];
    for (let i = 0; i < SIZE; i++) if (b[i] === ".") empty.push(i);
    for (const at of empty) {
      b[at] = "w";
      const loose = empty.filter((i) => i !== at && isLoose(b, i));
      b[at] = ".";
      for (const put of colors) for (const x of loose.length ? loose : [-1]) out.push({ put, at, out: x });
    }
    return out;
  }

  const sameMove = (a, b) => !!a && !!b && a.put === b.put && a.at === b.at && a.out === b.out && String(a.path) === String(b.path);

  function isLegal(state, player, move) {
    if (!move || state.w) return false;
    if (move.path) return allMoves(state, player).some((m) => sameMove(m, move));
    return allMoves(state, player).some((m) => sameMove(m, move));
  }

  /** The groups of rings that are cut off and all full: [[spot, …], …]. The marbles on them are won, and the rings go. */
  function cutOff(b) {
    const seen = new Uint8Array(SIZE), groups = [];
    for (let i = 0; i < SIZE; i++) {
      if (b[i] === "x" || seen[i]) continue;
      const group = [i];
      let full = true;
      seen[i] = 1;
      for (let k = 0; k < group.length; k++) {
        if (b[group[k]] === ".") full = false;
        for (const j of NEXT[group[k]]) if (j >= 0 && !seen[j] && b[j] !== "x") { seen[j] = 1; group.push(j); }
      }
      groups.push({ group, full });
    }
    return groups.filter((x) => x.full).map((x) => x.group);
  }

  /** The spots after a move, as an array, with what it wins added to `won` and what it puts down taken from `from`. */
  function apply(b, move, won, from) {
    if (move.path) {
      const { path } = move, me = b[path[0]];
      for (const i of jumpedBy(path)) { won[COLORS.indexOf(b[i])]++; b[i] = "."; }
      b[path[0]] = ".";
      b[path[path.length - 1]] = me;
      return b;
    }
    b[move.at] = move.put;
    if (from) from[COLORS.indexOf(move.put)]--;
    if (move.out >= 0) b[move.out] = "x";
    for (const group of cutOff(b)) for (const i of group) { won[COLORS.indexOf(b[i])]++; b[i] = "x"; }
    return b;
  }

  const hasWon = (won) => won.some((n, k) => n >= GOALS[k]) || won.every((n) => n >= EACH);

  function getNextState(state, player, move) {
    const p = state.p.slice(), c = state.c.map((x) => x.slice()), won = c[player - 1], next = other(player);
    const b = apply([...state.b], move, won, p.some((n) => n > 0) ? p : won).join("");
    const now = { b, p, c, t: next, w: hasWon(won) ? player : 0 };
    if (!now.w && !canJump(b) && !(b.includes(".") && colorsFor(now, next).length)) now.w = 3; // nobody can go on
    return { state: now, player: next };
  }

  /* ---------- scoring for MinnieMax ---------- */

  // What things are worth: marbles won of each color, how near they are to a full set, and the best
  // jump there is for whoever is next. Found by playing thousands of games.
  const WEIGHTS = { marble: [26, 20, 15], near: 110, jump: 0.8, wide: 14 };

  /** What the marbles a side has won are worth: more the nearer they are to winning. */
  function worthOf(won) {
    const W = WEIGHTS;
    let v = 0, best = 0;
    for (let k = 0; k < 3; k++) {
      v += W.marble[k] * won[k];
      const part = won[k] / GOALS[k];
      if (part > best) best = part;
    }
    const each = (Math.min(won[0], EACH) + Math.min(won[1], EACH) + Math.min(won[2], EACH)) / 9;
    if (each > best) best = each;
    return v + W.near * best * best * best;
  }

  /** The most one jump could add to a side's marbles. */
  function bestJump(b, won) {
    if (!canJump(b)) return 0;
    const list = [...b], now = worthOf(won);
    let best = 0;
    for (const path of jumpsOf(list)) {
      const w = won.slice();
      for (const i of jumpedBy(path)) w[COLORS.indexOf(list[i])]++;
      const v = worthOf(w) - now + (hasWon(w) ? 1000 : 0);
      if (v > best) best = v;
    }
    return best;
  }

  /** MinnieMax's scorer: what the position is worth to `player`. */
  function getStateScore(state, player, movesRemaining = 0) {
    if (state.w) return state.w === player ? WIN + movesRemaining : 0;
    const won = state.c[player - 1];
    return worthOf(won) + (state.t === player ? WEIGHTS.jump * bestJump(state.b, won) : 0);
  }

  /** What two sides end up with if both take what they can for a few turns: the first look at a move. */
  function settle(state, me, turns) {
    let s = state;
    for (let k = 0; k < turns && !s.w && canJump(s.b); k++) {
      let best = null, most = -1;
      for (const path of jumpsOf([...s.b])) {
        const won = s.c[s.t - 1].slice();
        for (const i of jumpedBy(path)) won[COLORS.indexOf(s.b[i])]++;
        const v = worthOf(won) + (hasWon(won) ? 1000 : 0);
        if (v > most) { most = v; best = path; }
      }
      s = getNextState(s, s.t, { path: best }).state;
    }
    if (s.w) return s.w === me ? 5000 : s.w === 3 ? 0 : -5000;
    return worthOf(s.c[me - 1]) - worthOf(s.c[other(me) - 1]);
  }

  /**
   * The moves MinnieMax looks at: the most promising, the best first, which helps it see further. With
   * thousands to choose from, only rings that change something are tried with every marble.
   */
  function getMoves(state, player) {
    if (state.w) return [];
    const list = [];
    if (canJump(state.b)) {
      for (const path of jumpsOf([...state.b])) {
        const move = { path }, next = getNextState(state, player, move).state;
        if (next.w === player) return [move];
        list.push({ move, rank: settle(next, player, 2) });
      }
      return list.sort((x, y) => y.rank - x.rank).slice(0, WEIGHTS.wide).map(({ move }) => move);
    }
    const { b } = state, colors = colorsFor(state, player), free = [...b], empty = [];
    for (let i = 0; i < SIZE; i++) if (b[i] === ".") empty.push(i);
    const beside = (i) => NEXT[i].reduce((n, j) => n + (j >= 0 && isMarble(b[j]) ? 1 : 0), 0);
    const near = empty.map(beside);
    for (let a = 0; a < empty.length; a++) {
      const at = empty[a];
      free[at] = "w";
      let loose = empty.filter((i) => i !== at && isLoose(free, i));
      // A ring with no marble by it only makes the board smaller, so one of those will do.
      const quiet = loose.filter((i) => near[empty.indexOf(i)] === 0 && !NEXT[i].includes(at));
      loose = loose.filter((i) => !quiet.includes(i)).concat(quiet.slice(0, 1));
      free[at] = ".";
      if (!loose.length) loose = [-1];
      // Away from everything, any color does the same, near enough, unless it could be cut off, and won, at once.
      const alone = NEXT[at].filter((j) => j >= 0 && b[j] !== "x").length < 2;
      for (const put of near[a] || alone ? colors : colors.slice(-1)) for (const out of loose) {
        const move = { put, at, out }, next = getNextState(state, player, move).state;
        if (next.w === player) return [move];
        list.push({ move, rank: settle(next, player, 3) - (near[a] ? 0 : 0.01) });
      }
    }
    return list.sort((x, y) => y.rank - x.rank).slice(0, WEIGHTS.wide).map(({ move }) => move);
  }

  const outcome = (score) => (score >= WIN / 2 ? "win" : score <= -WIN / 2 ? "lose" : "even");
  const keyOf = (state) => state.b + state.p.join(",") + state.c.join("|") + state.t;

  /** The moves that could have led to the last step of a game: none for a new game, an edited board, or the turn handed over. */
  function lastMoves(history) {
    const [before, now] = history.length > 1 ? history.slice(-2) : [];
    if (!before || before.player === now.player || before.state.w) return [];
    const key = keyOf(now.state), a = before.state, z = now.state;
    if (canJump(a.b)) return allMoves(a, before.player).filter((m) => keyOf(getNextState(a, before.player, m).state) === key);
    // One ring went from empty to full or gone, so only those are worth trying.
    const changed = (i) => a.b[i] === "." && z.b[i] !== ".";
    return allMoves(a, before.player).filter((m) => changed(m.at) && (m.out < 0 || changed(m.out)) && keyOf(getNextState(a, before.player, m).state) === key);
  }

  const countOf = (b) => [...COLORS].map((c) => b.split(c).length - 1);
  const isCounts = (list) => Array.isArray(list) && list.length === 3 && list.every((n) => Number.isInteger(n) && n >= 0);

  function isValid(state) {
    if (!state || typeof state.b !== "string" || !/^[wgk.x]{37}$/.test(state.b) || !isCounts(state.p)) return false;
    if (!Array.isArray(state.c) || state.c.length !== 2 || !state.c.every(isCounts) || ![1, 2].includes(state.t) || ![0, 1, 2, 3].includes(state.w)) return false;
    const on = countOf(state.b);
    return POOL.every((n, k) => on[k] + state.p[k] + state.c[0][k] + state.c[1][k] === n);
  }

  /** What's wrong with a board set up by hand: "" when nothing is, "over", "many", "apart" or "none". */
  function problemWith(b, c) {
    const on = countOf(b);
    if (POOL.some((n, k) => on[k] + c[0][k] + c[1][k] > n)) return "many";
    if (c.some(hasWon)) return "over";
    if (cutOff([...b]).length && b.includes(".")) return "apart";
    return canJump(b) || b.includes(".") ? "" : "none";
  }

  /** A state from a board set up by hand and the marbles each side has won: the rest are still to put down. */
  function stateFor(b, c, t) {
    const on = countOf(b);
    return { b, p: POOL.map((n, k) => Math.max(0, n - on[k] - c[0][k] - c[1][k])), c: c.map((x) => x.slice()), t, w: 0 };
  }

  const api = {
    WIN, COLORS, COLOR_NAMES, SIZE, POOL, GOALS, EACH, WEIGHTS, POINTS, NEXT, JUMP, other, indexOf, isMarble, initialState, isOver, canJump, jumpsOf, jumpedBy, isLoose, colorsFor, allMoves, sameMove, isLegal,
    cutOff, hasWon, getNextState, worthOf, getStateScore, getMoves, outcome, keyOf, lastMoves, countOf, isValid, problemWith, stateFor,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Zertz = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
