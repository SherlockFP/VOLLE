# VOLLE menu design brief: "Arena Lobby"

Scope: the main menu, Quick Play sport select, the multiplayer directory, lobby
chrome, and the shared backdrop of the secondary screens opened from the menu.
The in-match HUD, postgame, and the 3D arenas are out of scope.

Implementation: `css/menu-arena.css`, loaded last. There is no menu JS module.
Markup changes in `index.html` are one decorative backdrop (`.menu-backdrop`,
`aria-hidden`) and a simpler PLAY button. Every id and handler is unchanged.

## Direction

The menu should feel like a game lobby, not a landing page. It follows the
original VOLLE menu (bright arena, rounded panels, teal accent, red and blue
teams) and keeps the parts of the 2026 redesign that worked.

- **The arena is the set, the runner is the subject.** The painted arena is
  muted (saturate .7, brightness .6) and, with a fine pointer only, defocused
  (3 px blur), so the blocky 3D runner and the UI read first. A soft accent key
  light sits behind the runner. Light scrims stay behind the UI.
- **Game fonts only.** DM Sans for body text and Nunito for display text.
  Labels are sentence case. There are no mono kickers, letter-spaced eyebrows
  or taglines.
- **Rounded, physical controls.** Corner radii are 10, 14 and 18 px. Buttons
  have a hard bottom lip and press down when clicked.
- **One go-key.** PLAY is a big amber key: `PLAY`, with "Quick Play · Create or
  join a lobby" under it. Find Match, Host a Game and Start Game use the same
  key, so "go" looks the same on every screen.
- **Layout.** A top bar holds the player card, the tabs and the wallet. The
  active tab is a lit accent pill; hairlines split the tabs into play modes,
  collection (Locker, Battle Pass, Shop in gold) and Profile. The left "Choose
  your match" card holds PLAY, Social Hub, Tournament and Avatar, and one
  progress module (daily challenges and battle pass rows, streak claim bar).
  The live board sits top-right of the hero area; the runner is centred in the
  space left of it, with the player card at the bottom right. The low-priority
  routes are a compact dock (icon over label; icons only on phones).
- **Live board** (`#menu-featured`, `_renderMenuFeatured` in `js/main.js`).
  One card at a time, three slides: the shop's best unowned daily deal (same
  pick as Shop > Featured, 3D thumbnail, price, countdown; a deterministic ball
  skin when the market is not loaded), the season pass (tier, next reward,
  bar) and the mode of the day (rotates daily through the Quick Play modes).
  Cards open the real nav buttons (`btn-shop`, `btn-battlepass`,
  `btn-play-solo`), so gates and analytics apply. Dots switch; it advances
  every 7 s, pauses on hover or focus, idles off the menu, and never advances
  under reduced motion.

## Tokens (`--mm-*`)

| token | value | use |
|---|---|---|
| `--mm-accent` | `var(--ui-menu-accent)` | focus, active tab, social tabs; follows the six UI themes |
| `--mm-go` / `--mm-go-top` / `--mm-go-lip` / `--mm-go-ink` | amber face, darker lip, dark ink | the go-key |
| `--mm-gold` | `var(--ui-menu-gold)` | currency, battle pass, shop shelf |
| `--mm-panel` | `rgb(7 22 32 / .86)` | panels (near-opaque, no backdrop blur) |
| `--mm-raise` / `--mm-line` | white 5.5% / teal-white 14% | cards and hairlines |
| `--mm-display` / `--mm-body` | Nunito / DM Sans | type |

## Layout breakpoints

- **≥ 1340 px:** three columns (play card, hero, social rail) under the top bar,
  with the footer links in the bottom row.
- **761–1339 px:** two columns. The social rail is the collapsible overlay.
  Short heights tighten the cards and turn the shelf into pills.
- **≤ 760 px:** one column: top bar with swipeable tabs, then the hero, then
  PLAY. The social sheet stays docked at the bottom as a 58 px handle.

## Motion

- Mostly feedback. Hover lifts a control by 1–2 px and a click presses it down.
  The live board's slide change (a short fade) is the one timed change.
  The go-key's lip shrinks as it presses.
- Screens open with a short fade (about 0.2 s). Flow panels also scale in from
  0.985.
- There are no ambient loops, magnetic cursors, wipes, floodlights or
  decorative ball arcs. The hero's own 3D idle is the only idle motion. The
  backdrop follows the pointer by up to 8 px through the existing eased
  `--px`/`--py`.
- Reduced motion (`prefers-reduced-motion`, `body.reduced-motion` or
  `.reduce-motion`) turns off every animation and transition and pins the
  parallax.
- Focus is always visible: a 2 px accent outline on every menu and flow control.

## Locker

Implementation: `css/locker.css` (after `menu-arena.css`), `js/locker.js` (pure
filter, sort, count and inspect helpers), with rendering in `js/ui.js` and wiring
in `js/main.js`.

- **Stage.** The main-menu hero canvas moves into `#locker-stage-mount`, so
  there is no second renderer. The stage shows the equipped look: skin,
  knife, gloves and wearables, plus the ball in the free hand. Drag turns the
  model. Inspect plays the viewmodel's keyframed knife inspect and twirl on
  the rig; with no knife equipped, the model does one slow turn. The
  renderer pauses on the Cards tab and on any other screen.
- **Slots.** Hero, Skin, Knife, Gloves, Ball, Wearables, Ability and Rune. Each
  slot shows the equipped item with its tier. A cosmetic slot opens the
  inventory filtered to that slot. Hero, Ability and Rune scroll to their
  pickers.
- **Inventory.** Slot chips show counts like "owned / total". The grid has
  search, sorting (Rarity, Newest or Name; favourites first, owned before
  locked), a "Show locked" toggle, NEW badges for unseen drops and a
  favourite star. Clicking a tile previews the item on the stage. Locked
  tiles are dimmed and link to the right Shop tab, or to cases for knives.
  The Locker never sells anything.
- **Equip.** Equip uses the existing Store paths: `knife-equip` (with
  `data-team="both"`) and `shop-equip`. Each equip plays the `equip-change`
  cue and a one-shot pop on the tile and its slot.
- **Layout.** At 1440 and 1280 px the stage sits beside the panel and only the
  panel scrolls. On phones the stage is on top, the content is below, and the
  whole sheet scrolls in one column.
- **Accessibility.** Arrow keys move between tiles. Focus rings are always
  visible. Reduced motion turns off the pops and transitions, and Inspect
  holds a single presented frame instead of animating.

## Shop

Implementation: `css/shop-store.css` (after `locker.css`, before `mobile.css`),
`js/shop-storefront.js` (pure hero pick + countdown helpers), rendering in
`js/ui.js` (`_renderStorefront`, `_showShopConfirm`, `celebrateShopUnlock`).

- **Featured first.** The Shop opens on Featured: a hero carousel of up to three
  spotlights (unowned deals rarest first, then new arrivals;
  `pickStorefrontHeroes`) with copy on the left and a large 3D render on
  rarity light rays on the right, the live-market countdown, dots, and the same
  7 s / hover / reduced-motion rules as the menu board. Then edge-to-edge rails
  (few items stretch, many scroll) for daily deals (header countdown), new
  arrivals, balls and cases, and Gems / Battle Pass promos. Tiles and wearable
  cards use the 3D thumbnails (`item-thumbnails.js`) on a rarity-lit plinth;
  the flat icon is only the no-WebGL fallback. A tile opens its tab with that item already previewed. Featured only
  spotlights items other tabs already sell; prices and odds are untouched.
- **Rarity is one colour scale.** `--ui-rarity-common|rare|epic|legendary|mythic`
  in `ui-tokens.css`. Any element with `data-shop-rarity` gets `--r` and uses it
  for its frame, glow and pill.
- **Buying.** Every credit purchase button (`.shop-buy`, `.live-offer-buy`) opens
  one confirm sheet (price, balance after). Confirm re-dispatches the original
  click, so the existing purchase handler and guest gate are unchanged. A
  successful buy plays a short rarity-lit unlock card.
- **Scale and cost.** Shop cards use `content-visibility: auto`; 3D thumbnails
  stay lazy. The 3D showcase stops on the full-width tabs (Featured, Cases,
  Gems). No backdrop blur on coarse pointers.
- **One top row.** Back (icon key), tabs, then the wallet: Watch & Earn as an
  outline chip, credits and gems as chips like the main menu. The footer element
  stays in the markup with `display: contents`, so ids and handlers are
  unchanged; portrait phones (≤ 620 px) keep the stacked footer.
- **Phone landscape.** Stage + buy button on the left, catalog scrolls on the
  right, one filter row, the same top row (chip labels hidden). Locker, Battle Pass, Arcade and Profile
  follow the same full-screen sheet pattern in `mobile.css` section 4.
