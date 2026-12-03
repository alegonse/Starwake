# Starwake — Design Document

A living document. It records every decision made about the game so far, and
the questions that are still open. Update it whenever a decision changes.

---

## 1. Vision

Starwake is an open-ended space trading and combat game. You start with a small
ship and a little money in a huge, procedurally generated galaxy. You trade
between star systems, take on pirates, earn reputation, upgrade your ship, and go
wherever you like.

**Tone: hopeful space-trader.** Space is wide open and full of opportunity.
Trading makes you prosperous; danger exists but does not dominate. The look is
bright and colourful, not grim.

## 2. Originality

Starwake belongs to the genre that classic 1980s space-trading games started,
but it is **an original game, not a recreation of any existing one**.

- All names are our own: the game, ships, factions, star systems, goods,
  equipment.
- All ship designs, the galaxy generator, the user interface, the music and the
  sound are made for Starwake.
- We borrow **genre mechanics** only: trading between systems, combat, docking,
  procedural galaxies, ship upgrades, reputation. Those belong to no one.
- No source code, data tables, artwork, audio, text or manuals from any existing
  game go into this repository.

## 3. Platform

- **Runs in a web browser**: Safari on an iPad mini and on a MacBook.
- Built with **TypeScript and WebGL**, installable to the home screen as a
  Progressive Web App (PWA).
- Hosted for free on **GitHub Pages**. Each new version is playable at the same
  link; nothing to install.

## 4. Controls

The player uses a **wireless keyboard and mouse on both devices**, so there is
one control scheme.

- **Mouse** steers: pitch and roll, like a flight stick. Click fires.
- **Keyboard**: throttle, missiles, star map, docking computer, cargo, menus.
- **To verify in step 1**: whether Safari on the iPad reliably supports pointer
  capture (Pointer Lock). Fallback: steer by the pointer's distance from the
  screen centre.
- A basic **touch fallback** so the game can be played on the iPad alone.

## 5. Look

- **Wireframe graphics with hidden lines removed**: solid-looking ships drawn as
  clean, antialiased edges.
- **Glow** on lines, lasers and explosions, with an adjustable intensity (the
  iPad's performance budget is the limit).
- **Colour**: ships, stations, lasers and the interface each have their own
  colours.
- **Filled planets**: shaded spheres, with atmospheres where it suits them.

## 6. Audio

- **Sound effects** (lasers, explosions, engines, docking) are synthesised in
  code.
- **Music**: fuller, orchestral-quality tracks. They cannot be generated in
  code, so they will come from outside sources, chosen by the owner:
  - AI music generators (licence must allow sharing the game);
  - royalty-free libraries (credit the authors where required);
  - public-domain classical recordings (the recording itself must be public
    domain).
- Different music in space, in combat and while docked, with crossfades.
- Every track's source and licence is recorded in `CREDITS.md`.

## 7. Difficulty: forgiving

- Dying returns you to the last station you docked at, with a modest penalty
  rather than losing everything.
- A docking computer is available from the start, or cheap.
- Safe core worlds have few pirates; the lawless edges have many. The player
  chooses the risk.
- Automatic saving.

## 8. Scope of version 1, built in playable steps

Each step ends with a version playable on the iPad and MacBook.

1. **Fly**: a ship in space, stars, a planet, a station, the controls. Tune the
   feel of flight.
2. **Fight**: enemy ships with simple AI, lasers, shields, explosions.
3. **Dock**: approaching the station, docking, launching.
4. **Galaxy**: procedurally generated galaxy, star map, jumps between systems.
5. **Trade**: markets, cargo, money, ship upgrades.
6. **Polish**: music, sound, menus, saving, balance.

Version 1 is complete at the end of step 6.

## 9. Multiplayer: deferred

Not part of version 1. To keep it possible later, the game **simulation** (ship
positions, cargo, markets) runs on a fixed timestep, separate from the
**rendering**. Networking could later move the simulation to a server without a
rewrite.

## 10. How we work

- **Claude** writes and maintains all of the code.
- **The owner** is designer, tester and producer: plays each build roughly every
  other day and gives feedback on how it looks, sounds and feels.
- Decisions are recorded in this document.

## 11. Open questions

- Names and designs of ships, factions, goods and equipment.
- Galaxy size, and how many star systems.
- Which music sources to use.
- Whether Pointer Lock works well on the iPad (answered in step 1).
