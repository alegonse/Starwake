# Genre Notes: what the classic space traders teach Starwake

A study of the 1984 game that defined the space trading and combat genre, its
sequels, and the games that followed it. Written in our own words, as design
lessons for Starwake. Nothing here is copied text, data or code; see section 4
for what we deliberately do **not** take.

Sources are listed at the end, including the ones that could not be read.

---

## 1. What made the original work

**It gave the player a life, not a level.** It began as a 3D combat game; the
trading was added later and turned it into something new. You start with a
small ship and almost no money, and nothing tells you what to do. You can trade,
hunt bounties, mine, pirate or fly missions. There is no ending. The long-term
goal is a combat ranking that climbs slowly over many hours. A publisher that
rejected it said games should be finishable in ten minutes with three lives;
the opposite turned out to be the point.

**A huge universe from almost nothing.** The whole galaxy was generated from a
single seed number, so every planet had a fixed position, economy, name and
short description without storing any of it. Players found the same world each
time, could share discoveries, and felt the universe was real. It is now
recognised as the first game with a procedurally generated world.

**Distance was the strategy.** Flying inside a star system was free, but
jumping between stars needed fuel and had a limited range. Which systems you
could reach, and in how many jumps, turned the star map into a planning puzzle.

**Docking was a rite of passage.** Docking by hand was hard enough that players
remember learning it. Buying an automatic docking system was a milestone.

**Trade rewarded knowledge.** Prices depended on each system's economy, so
players discovered profitable routes between neighbouring worlds and felt clever
for it. Illegal goods paid well but brought the police.

**Technology served the fantasy.** Real-time 3D with hidden lines removed, on a
machine with 32 KB of memory, made space feel solid. The 3D radar was the last
thing to fit, and it is what made combat in three dimensions understandable.

## 1b. How it was designed: lessons from the making-of histories

These come from the long histories of the game's development (see Sources).

- **The design grew from one question at a time.** It started as a 3D combat
  demo. The authors then asked: what gives the combat a purpose? (A ship you
  improve over time, like a role-playing character.) How do you pay for
  improvements? (Money, so players choose their own priorities.) How do you earn
  money? (Trading.) Why are you attacked? (Pirates.) Why not land on planets?
  (Dock at orbiting stations.) Every career in the game fell out of that chain.
  **For Starwake:** each new system should answer "why would the player care?"
  before it is built.
- **Space was chosen because it is empty.** Empty space is cheap to draw, which
  let them spend everything on the ships. And ships were kept to **simple,
  convex shapes**, because complex wireframes turn into an unreadable tangle of
  lines. **For Starwake:** design ships as clear, simple silhouettes that read
  instantly, even with hidden lines removed and glow on.
- **They chose fun over realism on purpose.** Roll plus pitch is enough to
  point anywhere in space, so no separate yaw control was needed. Ships
  behave like fighter planes, not spacecraft, because realistic inertia felt
  disorienting. One of the two authors later said bluntly that chasing
  realism was the wrong way to go, and the realistic sequels proved divisive.
- **The fiction covered for technical limits.** Enemy AI was simple and a bit
  erratic, so the enemies were made pirates, who are erratic by nature.
  **For Starwake:** choose fiction that makes our simple AI feel intentional.
- **The galaxy was curated, not just generated.** The authors tried many seeds
  and threw away galaxies with unreachable systems, rude names, or that simply
  "didn't feel right". The publisher limited the number of galaxies because
  nobody could check trillions of them, and because too many would make the
  universe feel random rather than real. **For Starwake:** treat the generator
  as a tool and the chosen galaxy as a designed artefact: we pick, test and
  fix the one we ship.
- **The rank system was the publisher's idea**, added late because the game
  lacked a goal. It counted only combat, so a peaceful trader could never reach
  the top. **For Starwake:** a hopeful game should honour every career:
  separate standing for trading, combat and exploration.
- **The 3D radar was a last-minute rescue.** An earlier two-scanner design felt
  clumsy; the single 3D scanner, with stalks showing what is above or below,
  was finished just before release and the manual was reprinted for it. It is
  how players understand where things are in 3D.
- **Botched docking meant instant death.** It is the most remembered and most
  frustrating part of the game. In Starwake, a bad approach should mean a
  bump, damage or a retry, never death.
- **The rhythm of a voyage.** Players describe a loop with an emotional shape:
  the calculation of buying and selling, the tension of the trip, then a calm
  moment of relief and beauty when docking safely. **For Starwake:** design
  that rhythm deliberately, with the arrival home as a reward in sound and
  visuals.
- **Missions were where personality lived.** There were only a few,
  hand-made, and each version's team was encouraged to invent their own. One
  playful mission about small creatures multiplying inside your ship is
  remembered fondly decades later. **For Starwake:** a handful of hand-made,
  surprising, often funny events will do more than many generic ones.
- **Flavour text gave worlds personality.** Short generated descriptions of
  each planet, often absurd, made worlds memorable at almost no cost.
- **The sense of possibility fades without story.** A retrospective notes
  that after a while the generated universe starts to feel samey. Hand-made
  events, factions and a light story keep it alive longer.
- **The box set the mood.** The manual and a commissioned novella gave the
  world its tone and its moral code. Starwake's equivalent is a short intro
  and well-written in-game texts.
- **Equipment as accessibility.** Homing missiles let players with slower
  reflexes still win fights; the docking computer removed the hardest skill.
  **For Starwake:** use upgrades to let players choose their own difficulty.
- **A smaller, deeper universe is a valid alternative.** A contemporary rival
  had far fewer worlds but much more to do in each. Supports keeping our
  galaxy modest.
- **Test the economy for exploits.** A bug in the original's equipment shop
  let players make unlimited money. Simple but useful reminder.

## 2. What later games added, and what went wrong

| Game | What it added | Lesson for Starwake |
|---|---|---|
| A 1991 conversion for a more powerful home computer | A **living universe**: freighter convoys with escorts, pirate groups patrolling lawless systems, miners, police that actually enforce the law, NPCs fighting each other. The world no longer revolved around the player. | **Adopt.** Traffic that goes about its own business is the single best way to make space feel alive and hopeful. |
| The 1993 sequel | Factions to work for, passengers, missions, realistic Newtonian flight, 1:1 scale systems with time acceleration. | Factions and missions: yes, later. Realistic physics: **no**. |
| The 1995 sequel | A story, a news feed that sometimes mentions the player's own deeds, special ships as rewards. | A news feed that reacts to the player is a cheap, delightful touch. Many players found its realistic flight model frustratingly hard, especially in combat. |
| *Wing Commander: Privateer* (1993) | Factions whose attitude depends on your actions, a mission computer with generated jobs, an optional plot. | Generated jobs give direction without removing freedom. |
| *Freelancer* (2003) | **Mouse steering**: the ship flies toward the pointer, click fires at the pointer, arrows at the screen edges point to off-screen objects. Contraband and police patrols. | Directly relevant: our player uses a mouse. The original vision was scaled down because it was too ambitious; scope is a real danger. |
| *Escape Velocity Nova* (2002) | Simple 2D, many ships and outfits, choices that shift politics on the map. | Praised for freedom; **criticised for having no soundtrack** and for repetition. Music matters. |
| *Starflight* (1986) | Exploration and discovery as income: scanning planets, finding colony worlds. | Exploration can be its own career, not just a way between markets. |
| The 2014 online sequel | Solo, private group and open multiplayer modes in one shared galaxy. | If Starwake ever goes online, a "private group of friends" mode is the right model. |

**Why the genre faded in the late 1990s**, according to the sources: complex
controls and steep learning curves. Accessibility is what brings it back.

## 3. Design lessons for Starwake

1. **The core loop is start small, earn your way up, by any route you like.**
   Trading, bounty hunting and later mining and missions must all pay. No ending;
   a slow-climbing rank and a better ship are the long-term goals.
2. **Arcade flight, not realistic physics.** The realistic sequels frustrated
   players. Starwake ships should be easy and fun to fly, with at most a light
   touch of drift.
3. **Use mouse steering in the proven point-to-fly style** as the default, with
   on-screen indicators for things out of view. A 3D radar should still be
   tested, because it made the original's combat readable. (Decision needed;
   see section 5.)
4. **Make the galaxy reproducible from a seed**, but with our own generator,
   and **guarantee that every system can be reached**. A known flaw of the
   original's generator is that some systems were out of jump range of
   everything, stranding players. Filter generated names for offensive words;
   the original's authors had to throw away a whole galaxy for this.
5. **Keep the galaxy small enough to feel crafted.** The original's publisher
   cut it from trillions of galaxies to eight, because a gigantic universe
   felt unbelievable. Fewer systems, each with character, beat endless sameness.
6. **Fuel range and the star map are the strategic layer.** Keep jumps limited
   and route planning meaningful, with ways to extend range (upgrades,
   collecting fuel from stars).
7. **Never trap the player.** Ambushes during jumps in the original could leave
   a player with no fuel and no way out except reloading. Forgiving difficulty
   means every bad situation has a way out.
8. **Docking is a skill you can grow out of.** In keeping with forgiving
   difficulty, offer automatic docking early, but make manual docking
   satisfying and slightly rewarded.
9. **A living universe from step 2 onward.** Traders, escorts, police, pirates
   and miners going about their business, more lawless at the edges, safe at
   the core. This *is* the hopeful tone: busy, prosperous space lanes.
10. **Music tied to moments.** The original's best-remembered audio moment was
    a piece of music played during docking. Starwake should have its own
    signature moments: launch, docking, arriving in a new system. Our own
    music, chosen by the owner.
11. **Teach the game.** Many players found the original difficult and
    unfamiliar; magazines printed readers arguing about it. A short guided
    first flight is worth building.
12. **Light story, strong flavour.** The original came with a novella that set
    the tone and the moral code. Starwake can do the same cheaply: a short
    intro, short generated descriptions of each world, and a news feed that
    occasionally mentions what the player did.
13. **Watch scope.** Even big studios have had to scale back over-ambitious
    space games. Our six steps, each playable, are the defence.

## 4. What Starwake deliberately does not take

To stay an original game, Starwake does not reuse any of the original's:

- names: of the game, its ships, aliens, ranks, characters, planets or galaxies;
- ship shapes or blueprints, cockpit layout or logo;
- galaxy generation algorithm, seeds, data tables, or its specific numbers
  (galaxy count, systems per galaxy, starting credits, jump range);
- music, including the classical piece famously played while docking;
- source code, manuals or story text.

Mechanics such as trading, fuel-limited jumps, docking, ranks and procedural
galaxies are genre conventions and are fair to use, done our own way.

## 5. Questions this study raised

All three were decided on 2026-12-05, as recommended below; see the
decision log in `DESIGN.md`.

1. **Steering style.** Point-to-fly mouse steering (easy, proven with a mouse)
   or flight-stick style where the mouse controls pitch and roll (more
   classic, harder)? My recommendation: point-to-fly by default, the other as
   an option.
2. **Galaxy size.** My suggestion: one galaxy of about 100 to 200 systems for
   version 1.
3. **Signature moments.** Which moments deserve their own music: launch,
   docking, arriving in a new system, combat?

---

## Sources

**Read:**

- Wikipedia: *Elite (video game)* (full article), *Elite (video game series)*,
  *Space flight simulation game*, *Procedural generation*, *Hidden-line
  removal*, *David Braben*, *Ian Bell (programmer)*, *Frontier: Elite II*,
  *Frontier: First Encounters*, *Elite Dangerous*, *Star Trader*, *Star
  Raiders*, *Wing Commander: Privateer*, *Freelancer (video game)*, *Escape
  Velocity Nova*, *Starflight*, *X (video game series)*, *Open world*.
- The Digital Antiquarian, "Elite (or, The Universe on 32 K Per Day)"
  (filfre.net, 2013): a long history drawing on the GDC 2011 postmortem talk,
  the *Backroom Boys* book and period magazines.
- Game Developer (formerly Gamasutra), "The History of Elite: Space, the
  Endless Frontier" by Bill Loguidice and Matt Barton (2009).

**Not read:**

- The Guardian, "Masters of their universe" (book excerpt, 2003): the site
  refused the request.
- David Braben's Reddit AMA: Reddit refused the request.
- The sources below could not be fetched: the session's automatic permission
  check blocked the second round of downloads. Much of their content is
  covered by the two long histories above, which drew on them.
- Edge, "The Making of Elite"
- GameSpot, Q&A with David Braben
- The Escapist, "Lost in the Void"
- Game Studies journal article on Elite (gamestudies.org)
- The Telegraph, "Elite: the game that changed the world" (2014)
- BBC News article (2009)
- GDC 2011 "Classic Game Postmortem: Elite" (a video; only its description
  could be read even when reachable)
- Ian Bell's FAQ and the 30th-anniversary page
- Eurogamer and Computer and Video Games histories of open-world games

**Deliberately skipped:** magazine review scans (images of score pages), sites
hosting the original source code or disassemblies, download pages, and reviews
of unrelated games.
