# Line of Battle

A 3D, browser-based Napoleonic battle game in the spirit of the classic
real-time-tactics battle mode: deploy an army, manoeuvre lines of infantry,
cavalry and guns, break the enemy's morale.

- **Two nations (MVP):** France and Great Britain, each with its own roster.
- **Solo** against an AI general, or **one-against-one multiplayer**.
- **No build step, no server.** Plain HTML + ES modules; runs from GitHub Pages.

This is an original, fan-made project. It is not affiliated with or endorsed by
the makers of any commercial game.

## Play locally

ES modules do not load from `file://`, so serve the folder over HTTP:

```
python -m http.server 8000
```

then open <http://localhost:8000>.

## Publish on GitHub Pages

1. Create a repository and push the contents of this folder to it (so that
   `index.html` sits at the repository root).
2. On GitHub: **Settings → Pages → Build and deployment → Deploy from a branch**,
   choose `main` and `/ (root)`, then save.
3. After a minute the game is live at `https://<user>.github.io/<repo>/`.

The empty `.nojekyll` file tells Pages to serve the files as they are.

## Multiplayer

Multiplayer is peer-to-peer over WebRTC (via [PeerJS](https://peerjs.com)):

1. One player clicks **Host multiplayer** and gets a five-character room code
   and an invite link.
2. The other opens the link, or clicks **Join a game** and types the code.
3. The host presses **Begin deployment**. Both players arrange their armies and
   press **Start battle**.

The host's browser runs the simulation and streams the state ten times a second;
the guest sends orders. Things worth knowing:

- Room codes are brokered by PeerJS's free public signalling server. Game data
  itself flows directly between the two browsers.
- Some networks (strict corporate firewalls, some mobile carriers) block direct
  peer-to-peer links. If a join times out, try another network. A private TURN
  relay would fix this and can be added in `js/net.js`.
- If the guest drops out, the AI takes over their army so the host can finish.
- The host should keep the game tab visible; a background tab is throttled by
  the browser and the battle slows down for both players.

## Controls

| Input | Action |
| --- | --- |
| W A S D / arrow keys | Move camera |
| Q / E | Rotate camera |
| Mouse wheel, Z / X | Zoom, tilt |
| Middle-drag | Rotate and tilt |
| Left-click, left-drag | Select a unit, box-select |
| Double-click a unit | Select all units of that type |
| Ctrl+A, Ctrl+1–9, 1–9 | Select all, assign group, recall group |
| Right-click ground | Move (double right-click or Shift to run) |
| Right-drag | Draw the line: sets frontage and facing |
| Right-click enemy | Attack (musket units shoot, cavalry charges) |
| Alt + right-click enemy | Charge with the bayonet |
| H, R, F, M, G | Halt, run, fire at will, melee mode, form square |
| Space, P | Jump to your army, pause (solo only) |

## How battles work

- **Musketry.** Infantry must halt to fire and can only shoot within an arc to
  their front. Volleys are deadliest at close range. Light infantry and rifles
  fight in open order: harder to hit, weak in melee.
- **Artillery.** Round shot at long range (worst against a line taken from the
  flank), canister up close. Guns take a few seconds to set up after moving.
  Round shot leaves a smoke trail so you can follow it in flight.
- **Aim lines.** A selected musket or artillery unit shows its firing arc on the
  ground in white (orange marks canister range) and a red line to the enemy it
  is shooting at. A square shows a full circle.
- **Cavalry.** Devastating when charging infantry in line, artillery or
  skirmishers; helpless against a formed square.
- **Squares.** Proof against cavalry but a fat target for muskets and cannon.
- **Morale.** Casualties, flank and rear attacks, routing neighbours, fatigue
  and a dead general all sap morale. Broken units run; some rally. A general
  close to the line steadies it.
- **Terrain.** Hills block line of sight and slow climbers; woods give cover and
  slow cavalry and guns.
- **Victory.** The battle ends when every unit on one side is routing or gone.

## Project layout

```
index.html          page, menu and HUD markup
css/style.css       interface styling
js/main.js          menu, lobby, game loop
js/data.js          unit statistics and army rosters (tune balance here)
js/terrain.js       seeded heightmap and forests
js/formation.js     formation geometry shared by simulation and renderer
js/sim.js           authoritative battle simulation + network snapshots
js/ai.js            the computer general
js/render.js        three.js scene, instanced soldiers, banners, markers
js/models.js        procedural low-poly soldiers, horses, cannon, trees
js/effects.js       powder smoke, muzzle flashes, cannonballs
js/input.js         camera, selection, orders
js/ui.js            HUD, unit cards, minimap, end screen
js/net.js           PeerJS wrapper (room codes, connection handling)
js/audio.js         synthesised sound effects
vendor/             three.js r160 and PeerJS 1.5.4 (MIT, see LICENSES.txt)
```

Adding a third nation is mostly a matter of adding an entry to `FACTIONS` in
`js/data.js` and a flag in `js/icons.js`.
