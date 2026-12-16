# Couch Party

Phone-controlled party games for the TV. The TV shows a room code; everyone joins on their phone's browser.

- TV screen: https://hardtopixjosh-concrete.github.io/couch-party/tv.html (or the Android TV app)
- Phones: https://hardtopixjosh-concrete.github.io/couch-party
- Android TV app: https://github.com/hardtopixjosh-concrete/couch-party/releases/download/latest/CouchPartyTV.apk

## Games
**Camel Races** is the only game in the picker right now. The other games (Fake Out, Hot Seat, The Snitch, Ticking Bomb, Courtroom, Worst Advice Hotline, Hot Takes, Receipts, Bid Your Dignity) are still in `docs/js/games/`; add their `<script>` tags back to `index.html` and `tv.html` to bring them back.

## How it works
- `docs/` is the website (published to GitHub Pages through the `gh-pages` branch by `.github/workflows/pages.yml`).
- `docs/tv.html` + `js/host.js`: the TV. It owns the game state and broadcasts it.
- `docs/index.html` + `js/player.js`: the phone controller.
- `js/net.js`: real-time messaging. The TV registers its room code with the free public PeerJS broker and phones connect straight to it over WebRTC (no accounts). `?local=1` swaps in a same-browser channel for testing, and `?as=NAME` gives each phone tab its own identity.
- `js/games/`: one file per game, plus `kit.js` (shared phases, TV layouts, scoreboards and a generic phone screen). A game calls `PG.registerGame({ id, title, tagline, minPlayers, create, action, tick, renderTV, playerView, renderPhone })`. Add a `<script>` tag for it in both `index.html` and `tv.html` and it shows up in the VIP's game picker.
- `android/`: a full-screen WebView app for Android TV that opens the TV page. `.github/workflows/build-apk.yml` builds it and publishes it as the `latest` release.

Add `?bots=3` to the TV address for practice bots (1 to 7) that join after the first real player. Add `?new=1` to force a brand-new room code. `?local=1&speed=8` runs games 8x faster in one browser for testing.
