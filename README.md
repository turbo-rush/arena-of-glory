# TOWER OF DOOM

Mobile-first 2D Dark Fantasy action RPG built with React, TypeScript, Phaser 3 and Vite.

## Current playable foundation
- Six selectable hero classes: Mage, Knight, Archer, Swordsman, Barbarian and Mercenary.
- Top-down pixel-art dungeon arena generated from original code-drawn textures.
- Real-time movement, melee/ranged combat, dodge, class abilities and enemy projectiles.
- Five enemy archetypes and floor guardians on every fifth floor.
- Procedural enemy scaling, themed tower floors, XP, levels, gold and loot.
- Rarity-based weapons, armor, artifacts and potions.
- Mobile virtual joystick and touch action controls, plus desktop keyboard controls.
- Inventory, bestiary, local leaderboard placeholder and floor reward flow.

## Development
```bash
npm install
npm run dev
npm run build
```

## Deployment
Deploy the repository root to Vercel. Telegram Mini App identity, persistent accounts, authoritative server progression, global leaderboards, seasons and Telegram Stars are planned for later production integration. They are not represented as live services in this build.

## Architecture
- `src/game/towerContent.ts`: class, monster, floor and loot data.
- `src/game/TowerScene.ts`: Phaser real-time combat and floor progression.
- `src/App.tsx`: responsive game shell, class selection and player UI.
- `src/style.css`: mobile-first dark fantasy interface.

This branch is the separate TOWER OF DOOM development track. The original Arena of Glory code remains on `main`.
