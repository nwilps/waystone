# Waystone

Waystone: a local-first life review app. Yearly and quarterly meetings, each one a stone on your cairn.

Between meetings, a quick daily check-in tracks your goals. At each meeting you give your felt scores
first, blind, and only then see what was tracked. Each meeting ends with a Markdown report you keep.

## Running it

```sh
npm install
npm run app        # the app (needs Rust and Tauri's system dependencies)
npm test           # the TypeScript tests
npm run typecheck
```

Building the `.deb` and the AppImage is in [`docs/BUILDING.md`](docs/BUILDING.md).

The decisions behind the design are in [`docs/adr/`](docs/adr/). Agents start at
[`AGENTS.md`](AGENTS.md).
