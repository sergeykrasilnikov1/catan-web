# Колонизаторы — Catan Web

A pure-browser Catan board game built with **React**, **TypeScript**, **Vite**, **Tailwind CSS**, **Zustand**, and a custom **SVG** tabletop board — no backend server required.

**[Live Demo →](https://sergeykrasilnikov1.github.io/catan-web/)**

![Catan Gameplay](./public/gameplay.png)

## Features

- **Solo vs AI Bots** — Play against computer opponents with configurable difficulty.
- **Local Hotseat** — Pass-and-play on a single device with privacy curtains between turns.
- **Online P2P Multiplayer** — Serverless real-time rooms via **PeerJS (WebRTC)** and **Local Tabs** (`BroadcastChannel`), complete with room codes and in-game chat.
- **2–8 Player Support** — Dynamic hexagonal boards (19-hex standard, 30-hex 5–6 player, 37-hex 7–8 player) with the Special Building Phase and scaled economy.
- **Tabletop SVG Board & RU/EN HUD** — Crafted hex tiles, pieces, harbors, dice, interactive robber/discard flow, dev cards, trading, rules modal, and instant Russian/English language switching.

## Tech Stack

- **React 18** + **TypeScript** + **Vite 6**
- **Tailwind CSS** + **Framer Motion** + **Lucide Icons**
- **Zustand** (state management)
- **PeerJS** (WebRTC P2P multiplayer)
- **Vitest** (unit tests)

## Local Development

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Run tests
npm test

# Typecheck & build for production
npm run build
```

## Attribution & License

Derived from [`DillenLim/catan-clone`](https://github.com/DillenLim/catan-clone) by **Dillen Lim**.

Released under the [MIT License](./LICENSE).
