# LOTRO Crafting Companion

A local-first, mobile-friendly crafting and inventory companion for LOTRO. It is a static web app intended for Netlify deployment.

## Deploy to Netlify

1. Download and unzip `lotro-crafting-companion.zip`.
2. In Netlify, choose **Add new site → Deploy manually** (or drag-and-drop deploy).
3. Drag the unzipped `lotro-crafting-companion` folder into the deploy area. The folder should contain `index.html`, `styles.css`, and `app.js` at its root.
4. Open the Netlify URL on your phone, iPad, and Mac. On iPhone/iPad, use Share → Add to Home Screen if you want an app-like icon.

No build command, framework, server, or database is required.

## Data and backups

- Data is stored in browser `localStorage` on the device and browser where you use the app.
- Different devices do **not** automatically share data.
- Use **Export backup** to download a JSON backup. Use **Import backup** on another device to transfer your data.
- Import replaces the current browser data. Export first if you need to preserve it.
- Clearing browser website data can erase local progress. Export backups regularly.

## Included in version 1.1

- Starter roster: Thul, Skar, Gliclo, Cathiath.
- Add as many future characters as you need.
- Multiple professions per character, each marked Progression, Support, or Utility.
- Profession progression tracks Proficiency (bronze anvil) and Mastery (gold anvil) independently for Tiers 1–7, with automatic XP targets and a current-unlocked-tier selector.
- Skar's Tiers 1–5 are pre-recorded as complete for Metalsmith, Weaponsmith, and Jeweller; Tier 6 starts at zero until his current XP is entered.
- Material ledger with per-character stock.
- Manual transfer planning and confirmation; confirming a transfer updates both characters' inventory quantities.
- Crafting projects with manual material requirements, roster-wide stock allocation, and automatic reservations so active projects do not double-count the same recorded inventory.
- Recipe library covering all ten LOTRO crafting professions and Tiers 1–7 (Apprentice through Westfold).
- Recipe search by name/output, profession, and tier; recipe detail view includes mandatory and optional ingredients, normal/critical outputs, XP, single-use/cooldown indicators, and recipe-scroll name when present in source.
- Create a project from a recipe and recursively expand craftable ingredients into a suggested crafting chain and raw-material list. Recorded inventory is used first, after accounting for existing project reservations.
- Compare alternative recipes that make the same output using current stock coverage, remaining raw-material units, craft actions, and XP. This is a practical comparison, not a universal gold-cost optimizer.
- Completing a project consumes its required materials from the selected crafter's inventory; recipe projects also add the planned output to that character's inventory.
- Farming field planner with variable harvest logging, processing controls, Process All, and a conservative fields-before-workbench countdown.

## Recipe data source

The recipe library fetches the current `lore/recipes.xml` file from the public [LotroCompanion/lotro-data repository](https://github.com/LotroCompanion/lotro-data) when the Recipe Library is first opened. The app filters the source to Tiers 1–7. The source contains 7,930 recipe records overall; the exact tier-filtered count is displayed after loading. Use **Refresh data** in the Recipe Library to fetch the upstream file again. An internet connection is required to load or refresh recipes. The app does not bundle or redistribute the upstream XML file.

## Current limitations / next development layer

- No live connection to LOTRO; inventory quantities are entered by the player.
- The recipe database is fetched from an external public source, so the first recipe-library load requires internet access. If the upstream source is unavailable or blocks cross-origin requests, the recipe library will show an error while the rest of the app remains usable.
- Crafting-chain expansion currently selects a suggested recipe route for intermediate ingredients. Alternative recipes for the final output are compared, but a full multi-branch optimizer that evaluates every combination of alternative sub-recipes, character-specific craftability, cooldowns, and critical-success probabilities remains future work.
- Recipe acquisition is represented by the recipe-scroll item when available; vendor/drop/barter source locations are not yet comprehensively resolved.
- Recipe projects store a calculated ingredient breakdown. If inventory or other projects change, use **Recalculate** on the project to rebuild the breakdown against current unreserved stock.
- Profession-specific gathering/crafting calculators beyond farming are not yet implemented.
- The starter profession lists reflect the current roster details provided. Edit them in Characters & Professions if anything needs correcting.
- Browser storage is per-device/per-browser. Cloud sync can be added later without changing the overall user workflow.
