# ZÈRTZ Trainer

1. Go here: https://bracketdash.github.io/zertz/
2. See the best move: the marble with a + is one to put down, and the ring with a × is the one to take away after it. When there's a jump to make, the outlined marble hops along the numbers.
3. To put a marble down, pick a color under the board, tap an empty ring, then tap one of the red rings to take it away. Tap the marble again to take it back.
4. When a marble can jump, one has to. Tap it, then each place it lands. The marbles it jumps, and any that get cut off from the board, are counted for you beside each player's name.
5. The last move is in yellow. Marbles hop, and rings slide off the board; the arrow at the top right switches between normal and fast. (If your device is set to reduce motion, they just change.)
6. To match a game already in progress, tap Edit board. Pick a marble, a ring or ✕ for no ring, and tap the board; tap the counts to change what each player has won. Then tap Done. Switch whose turn it is and undo moves at any time (on a phone, with the arrow beside whose turn it is).
7. Or play against MinnieMax: the control bar has a row for each player, P1 and P2. Choose Low, Mid or High in one row and MinnieMax plays that side by itself, thinking that hard; Manual, the default, is you. The best move always shows on your turns (*Highlight best move*, under the rows, stays on): this is for finding good moves, not a replacement for the real game. Choose an effort in both rows to watch MinnieMax play itself.

## How it works

The suggestions come from [MinnieMax](https://github.com/bracketdash/minnie-max), which assumes both players play their best. It gets about 1 second to think over a suggestion; when it plays a side, Low, Mid or High gives it about half a second, 1 second or 4.6 seconds.

There are 1,944 ways to start, so MinnieMax can't look into them all. It weighs up the placements that touch something, with the rings that matter, follows the jumps they'd force, and looks further into the best 14, usually about four moves ahead. Since it skips the rest, it says a side *should* win unless it can win with this very move.

Where it stops looking, it counts the marbles each side has won, white being worth the most, how near they are to a full set, and the best jump there is for whoever's next.

It's the usual game: 37 rings, with 6 white, 8 gray and 10 black marbles, won with 4 white, 5 gray, 6 black or 3 of each. The same position three times is a draw.

## Built with

[MinnieMax](https://bracketdash.github.io/minnie-max/) does the thinking and draws the control bar, and [Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the help window and the light / dark / system switch. All of it loads from jsDelivr, so the folder is just the page, `app.js` (the page's code), `zertz.js` (the rules and scoring) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/zertz.test.js` plays random games and checks every move against a second, plainer version of the rules, and that no marble goes missing. It also checks jumps, cutting rings off, winning, saves and boards set by hand, and MinnieMax's search against a plain one. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.
