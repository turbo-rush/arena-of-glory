# TOWER OF DOOM — Development Notes

## Product direction
A mobile-first single-player 2D Dark Fantasy roguelite for eventual Telegram Mini App release. The player chooses one of six distinct classes and climbs an increasingly dangerous tower.

## Combat loop
1. Enter a procedurally themed floor.
2. Read enemy positioning and attack patterns.
3. Move, attack, dodge, use the class ability and consume healing items.
4. Defeat every enemy and the floor guardian when present.
5. Receive XP, gold and a rarity-weighted item.
6. Continue upward; enemy health and damage scale with floor depth.

## Progression rules
- Character levels and permanent stat growth persist during a run.
- Loot is granted on floor clear.
- A validated local checkpoint is written after a successful floor clear; resuming starts at the next floor with the saved character progression, inventory and equipment.
- Rare artifacts have effects intended to create distinct builds.
- Death ends the current run but the player can restart immediately.
- Floor guardians appear every fifth floor.

## Production roadmap
The current branch establishes the playable client-side loop, boss milestones, elite affixes, equipment sets, boss relics, permanent soul upgrades and local floor-clear checkpoints. Production hardening still requires:
- Server-authoritative run events and anti-cheat validation.
- Persistent profiles, inventory and leaderboards.
- Secure account identity and Telegram initData verification.
- Verified Telegram Stars invoice/payment/refund handling.
- Automated balance simulations and device-level QA.
- More authored enemy animations, additional boss-specific phase patterns, room layouts and expanded loot content.

## Important implementation boundary
Local browser state and client-generated results are prototype conveniences only. Never use client-submitted gold, item rolls, leaderboard scores or payment state as trusted production data.
