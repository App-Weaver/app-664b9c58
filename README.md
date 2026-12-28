# Blackjack

A practice table for card counters: a real shoe that is shuffled once, graded decisions, count drills, ranked and daily shoes, and private tables for up to five.

```bash
npm install
npm run dev
npm test          # rules engine, strategy, replay and room tests
npm run build
npm run build:hub # static bundle for the native hub
```

- `src/lib/bj` holds the game itself with no framework code: `engine` (dealing and rules), `strategy` (basic strategy and Hi-Lo index plays), `ev` (expected value by true count), `session` (solo shoes as a replayable list of inputs) and `room` (multiplayer state machine).
- Ranked and daily shoes are shuffled and stored on the server. The browser submits its inputs, and the server replays them against the stored shoe to score the run.
- Rooms are one JSON row per table, updated with a version check. Clients long-poll `/api/rooms/[code]`; undealt cards and the hole card are never sent.
- `src/lib/schema.ts` holds the app-owned migrations and applies them on first use. Append new ones; never edit a shipped one.

See `AGENTS.md` for what the App Weaver starter provides.
