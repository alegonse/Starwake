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

- **Default steering: point-to-fly.** The ship turns toward the mouse pointer;
  clicking fires toward the pointer. Arrows at the screen edges point to
  important objects that are out of view.
- **Optional steering: flight-stick style**, in the settings. Moving the mouse
  pitches and rolls the ship, like a joystick.
- **Keyboard**: throttle, missiles, star map, docking computer, cargo, menus.
- **To verify in step 1**: whether Safari on the iPad reliably supports pointer
  capture (Pointer Lock), which the flight-stick option needs. Point-to-fly
  works without it.
- A basic **touch fallback** so the game can be played on the iPad alone.

## 5. Look

- **Wireframe graphics with hidden lines removed**: solid-looking ships drawn as
  clean, antialiased edges.
- **"NURBS model" style for curved shapes**: smooth surfaces show their curve
  lines (their topology) as exact, perfectly smooth arcs, plus a live outline,
  like a vector illustration. Never visibly straight-segmented curves.
- **Hairline lines**: one physical pixel, drawn fainter so they read as very
  fine, with fewer curve lines so shapes stay calm.
- **Glow**: almost imperceptible by default, adjustable in Settings.
- **Depth through haze**: a haze of space makes distant ships, the station
  and debris turn see-through, melting into whatever is behind them (space
  or the planet): crisp up close, about half gone at 2 km, a faint ghost at
  3.5-4 km. The planet has its own gentler haze, so it looks
  soft from afar and richer up close. Anything that makes its own light
  (sun, stars, lasers, explosions, station lights, engine glows) shines
  through. Adjustable with the Haze slider in Settings.
- **Colour**: ships, stations, lasers and the interface each have their own
  colours.
- **Flat, cartoon-style planets**: solid colour areas with crisp edges, no
  shading, shadows or highlights, plus a fine outline and a thin flat band of
  atmosphere, to match the flat ships and station. Spheres are drawn exactly
  (ray-traced per pixel), so they stay perfectly round however close you fly.
  From very far away they shrink to points of light, like real planets in
  the night sky.
- **Day and night on planets** (2026-12-12, owner's request): a hard,
  graphic line where sunlight ends, no soft shading. The night side keeps
  the same colours, much darker and a little bluer, so you can always tell
  where the Sun is. The atmosphere band is faint on the night side, and
  Saturn's shadow falls across its rings with the same hard edge. This also
  gives the Moon its real phases.
- **Solid stays solid** (2026-12-14, owner's feedback: "the space station
  looks transparent"): the dark hulls of ships and the station only turn
  see-through once their lines have mostly faded into the haze, so a planet
  never shows through a nearby hull. Their lines still fade as before.
- **Planet haze** (stronger since 2026-12-12), in two parts measured in each
  body's own radii: distance (a far planet is dim and dull; one you have
  just reached is nearly clear) and depth across the body (its far parts,
  towards the edge or the horizon, fade more than the nearest part).

## 6. Audio

- **Sound effects** (lasers, explosions, engines, docking) are synthesised in
  code.
- **Music**: fuller, orchestral-quality tracks. They cannot be generated in
  code, so they will come from outside sources, chosen by the owner:
  - AI music generators (licence must allow sharing the game);
  - royalty-free libraries (credit the authors where required);
  - public-domain classical recordings (the recording itself must be public
    domain).
- **Moments with their own music**, with crossfades between them:
  launching from a station, docking, arriving in a new star system, combat,
  and quiet cruising in space.
- Docking safely should feel like a reward: the calm, beautiful end of a
  voyage.
- Every track's source and licence is recorded in `CREDITS.md`.

## 7. Difficulty: forgiving

- Dying returns you to the last station you docked at, with a modest penalty
  rather than losing everything.
- A docking computer is available from the start, or cheap.
- Safe core worlds have few pirates; the lawless edges have many. The player
  chooses the risk.
- Automatic saving.

## 7b. Galaxy

- **The first system is our real solar system** (2026-12-08, owner's
  request): real sizes, real distances, and every planet and the Moon where
  it really is on the day you play (see "The solar system" below). What the
  rest of the galaxy will be is still to be decided with the owner; the
  notes below were the earlier plan.

- **One galaxy of about 100–200 star systems** for version 1.
- Generated from a seed by **our own generator**, then **curated**: we choose,
  test and fix the galaxy we ship, rather than shipping whatever comes out.
- **Every system must be reachable** within normal jump range, and generated
  names are filtered for offensive words.
- Safe, prosperous core worlds; more lawless at the edges.

## 7b2. The solar system

- Sizes are the real mean radii; rotation axes and spin rates are the real
  ones (IAU). Positions come from JPL's published approximate orbital
  elements and a standard low-precision Moon formula, for the real date and
  time. Earth's map uses real coastlines (Natural Earth, public domain) in
  our own flat cartoon colours; the Moon and Mars have their main real
  features (seas, craters, volcanoes, canyon, ice caps) in the right places;
  Jupiter has its belts and Great Red Spot; Saturn has its C, B and A rings
  with the Cassini division.
- **Ostara Ring** orbits 420 km above Earth, like the International Space
  Station, at 52 degrees north. It stays the size it was (about 860 m
  across, far bigger than the real ISS), so ships can dock. You start just
  as the Sun rises a little above the horizon ahead.
- **Getting around** (owner chose both):
  - **Cruise drive** (C): speed grows with the distance to the nearest
    thing, so it races across empty space and slows by itself near a planet
    or the station, dropping out when you get close. The throttle sets its
    speed. Lasers are off while cruising.
  - **Jumps** (T to pick a target, J to jump): the ship turns to face the
    target and travels there in 3 to 8 seconds, arriving one radius above a
    planet's surface, or 3 km from the station's docking side.
  - Neither works with pirates within 4 km.
- Drawing: the camera always sits at the centre of the graphics world and
  everything moves around it, and planets are drawn in a separate layer at
  squeezed distances (same apparent size), because graphics cards cannot
  handle real solar-system numbers directly.

## 7c. Design principles (from the genre study)

See `docs/genre-notes.md` for the reasoning behind each.

- **Arcade flight**, not realistic physics.
- **Never trap the player**: every bad situation has a way out.
- **A bad docking means damage or a retry, never death.**
- **A living universe**: traders, escorts, police, pirates and miners going
  about their own business.
- **Honour every career**: separate standing for trading, combat and
  exploration, not only a combat rank.
- **Simple, readable ship silhouettes.**
- **A few hand-made, surprising missions and events** rather than many
  generic ones.
- **Short flavour descriptions** that give each world a personality.
- **Each new system must answer "why would the player care?"** before it is
  built.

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

### Progress

- **Step 1, Fly: built (2026-12-05)**, awaiting the owner's feedback. Includes
  point-to-fly and flight-stick steering, keyboard and touch controls, a
  shaded planet with clouds and city lights, the spinning Ostara Ring station,
  two computer-controlled ships (a courier and a freighter), space dust that
  shows speed, target markers, adjustable glow, and bumping into the station
  and planet.
- **Step 1 tuning (2026-12-05, from the owner's first test):** snappier mouse
  steering; touch no longer disables the mouse; H key fixed after touching;
  glow almost imperceptible by default; thinner, antialiased lines; curved
  shapes drawn as smooth live outlines for a clean vector-illustration look;
  Settings buttons on the title and pause screens.
- **Second tuning (2026-12-05):** flight-stick mode works without capturing
  the mouse (pointer offset acts as the stick); lines halved in width; the
  station's round parts redrawn in the NURBS-model style. Ships stay
  flat-sided until we design them properly.
- **Step 2, Fight: built (2026-12-05)**, awaiting the owner's feedback.
  - Lasers: hold the mouse button or Space (or FIRE on touch). In
    point-to-fly they shoot towards the pointer, within a small cone, with a
    gentle nudge onto a pirate when a shot would only just miss. Lasers heat up
    and must cool down if they overheat.
  - Pirates ("Raiders", red) appear in small groups of one to three, only
    out in open space and one group at a time. They make attack runs, break
    away, come round again, and flee when badly damaged.
  - A **safe zone** around Ostara Ring: pirates never appear there and turn
    away if you fly back to it. The courier and freighter are peaceful and
    cannot be hit.
  - Shields absorb hits and recharge after a few seconds; then the hull takes
    damage.
  - Destroyed ships break into tumbling wireframe pieces that fade away.
  - **Losing your ship** shows it breaking up, then rescue drones bring you
    back near Ostara Ring, fully repaired. The money penalty comes with
    trading (step 5).
  - HUD: shield, hull and laser heat gauges; red pirate markers with health
    bars; a red (hull) or blue (shield) flash at the screen edges when hit;
    a **radar** disc at the bottom left (forward is up; ▲ above you, ▼ below,
    ● level).
- **Step 2 tuning (2026-12-05, from the owner's first fight test):**
  - Lasers are now short glowing tracer bolts that take time to reach their
    target (about 1.5 km per second), so you have to aim ahead of moving
    ships. No more automatic nudge onto targets.
  - Pirates are faster, turn harder, fire more often and aim where you are
    going. (Different kinds and levels of enemies are planned for later.)
  - Explosions glow: a white-hot flash inside a larger orange one, more
    sparks, and glowing debris that cools as it drifts.
  - The planet is drawn flat, like a cartoon, with a fine outline.

- **The real solar system (2026-12-08, owner's request):** Ostara Ring now
  orbits Earth at the ISS's altitude; the Sun, Moon and all eight planets
  are real-sized and where they really are today. Cruise drive and jumps to
  get around; navigation targets; distances in km, million km and AU;
  touch buttons TARGET, CRUISE and JUMP. The made-up planet Ostara and its
  moons Bria and Tesk are gone (the station keeps its name).

- **Planet volume and depth (2026-12-12, owner's feedback):** the owner
  found the depth effect hard to notice, especially on planets, and asked
  for some volume: a hard-line shadow showing where the Sun is, no
  gradients. Added the day and night line and much stronger planet haze
  (see section 5).

### Where we left off (2026-12-12)

- 2026-12-12: added day and night and stronger planet haze. The owner
  tested it: "much better". **Next session: ask whether planets now feel
  round and deep enough**, whether
  the night side is too dark or too light, and whether ships and the
  station need stronger haze too (the owner said the depth effect was weak
  "especially" on planets).
- 2026-12-14: fixed the see-through station (hulls stay solid up close).
  Ask whether the station and ships now look right against Earth.

- 2026-12-08: built the real solar system (owner's request), before the
  owner tested the planet and moons version. The owner is taking time to
  try it. **Next session: ask how the solar system looks and feels**:
  - Earth up close and from afar (colours, clouds, the atmosphere band);
  - the Moon and the planets up close, and as points of light from afar;
  - the cruise drive and jumps: speed, trip length, the speed streaks;
  - whether the iPad stays smooth when Earth or the Moon fills the screen
    (the planet drawing is heavier now; it can be made lighter);
  - whether the labels of distant planets clutter the screen.
- Ideas not yet requested: day and night sides and Moon phases (would add
  shading, which the owner ruled out for planets so far); more moons
  (Jupiter's and Saturn's); Uranus's faint rings; an order for the target
  list that starts with the nearest places.
- Still waiting from before: feedback on the haze and on the fighting (see
  the questions below), different kinds and levels of enemies, design
  sessions for the station and ships, and step 3 (Dock) when the owner asks.

Earlier notes (2026-12-05 to 12-07), still open:

- Step 2 (Fight) is built and tuned once; the owner is testing the second
  version (tracer bolts, tougher pirates, glowing explosions, flat planet).
- 2026-12-07: added the depth haze (owner's request) before continuing the
  fight feedback.
- Feedback still wanted on the haze and on the fighting. Things we asked
  them to judge:
  - pirate difficulty, now that shots take time to arrive;
  - whether to add a lead marker (where to aim ahead of a pirate);
  - length, glow and speed of the laser bolts;
  - explosions, radar readability, and the flat planet.
- Ideas noted for later, not yet requested:
  - different kinds and levels of enemies (the owner asked for this);
  - design sessions for the station and ships in the NURBS-model style
    (the owner will lead these);
  - step 3, Dock, only when the owner asks.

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
- Which music sources and tracks to use (needed by step 6).
- Whether Pointer Lock works well on the iPad (answered in step 1).

## 12. Decision log

- 2026-12-05: Point-to-fly steering by default, flight-stick as an option;
  one galaxy of about 100–200 systems; music for launch, docking, arrival,
  combat and cruising.
- 2026-12-14: Hulls of ships and the station stay solid up close; only far
  away do they melt into the haze (the station looked see-through over
  Earth).
- 2026-12-12: Planets get a hard day and night line (no soft shading) and
  much stronger haze, after the owner found depth weak and asked for some
  volume.
- 2026-12-08: The first star system is our real solar system: real sizes,
  distances and today's positions; Earth with real continents; Ostara Ring
  at the ISS's altitude but keeping its size for docking. Travel by cruise
  drive and by jumps. The rest of the galaxy: to be decided later.
- 2026-12-07: Ostara made much bigger (36 km radius) with Ostara Ring in low
  orbit about 9 km up, so the planet fills the sky behind the station. Two
  moons: Bria (rocky, cratered) and Tesk (icy, cracked). The player starts
  1.7 km from the station. A version label on the title screen shows which
  build is running.
- 2026-12-07: Haze made much stronger after the owner found it too subtle;
  distant objects now turn see-through instead of darkening.
- 2026-12-07: Before more fight tuning, the owner asked for depth: distant
  things fade into a haze; light sources do not.
- 2026-12-05: After the first fight test: lasers are travelling glowing
  tracer bolts (you must lead your shots); tougher pirates that aim ahead;
  stronger glow on explosions; flat cartoon planet. Enemy difficulty levels
  to come later.
- 2026-12-05: Step 2 defaults: fire towards the pointer; shields then hull;
  pirates only outside a safe zone around the station; forgiving rescue on
  losing the ship; our own radar design.
