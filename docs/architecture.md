# How it fits together

The game is one WebAssembly module written in Blood, a page that shows it, and a set of text tables. The module does not know that a browser exists.

```
content/*.txt ──► huge.wasm ──► lists of things to draw ──► WebGPU renderer
                     ▲    └────► news ("sfx|chop|80|-20") ──► sound, banners, menus
keyboard, pad ───────┘
```

Once a frame, `web/main.js` writes 19 numbers into the module's input buffer and calls `eih_frame`. The engine fills flat buffers with a camera, instances, batches, bones, particles and grass tiles. It also returns 48 numbers for the display. Anything slower than that goes through three calls: `eih_cmd` for orders such as "craft recipe 12", `eih_text` for JSON and saves, and `eih_load` for saves and messages from other players.

## The engine

One unit is one inch. The player is two units tall. Up is +Y.

| File | What it does |
| --- | --- |
| `core` | Vectors, turns, random numbers, noise |
| `shapes` | The solid world: rounded boxes, capsules, ellipsoids and pipes in a grid. Rays, pushes, floors. |
| `land`, `dress` | The ground, and everything standing on it, placed by rule from one seed |
| `scene` | What to draw: culling, levels of detail, bones, lamps, particles |
| `player`, `ride` | Running, climbing, swimming, gliding, swinging, zip lines, animals and vehicles |
| `bugs`, `boss` | Creatures: walking on any surface, food chain, territory, nests, taming, and sixteen very large ones |
| `fight` | Swings, shots, throws, blocks, harvesting |
| `build` | Snapping, support, farming, power, belts, machines, turrets, robots |
| `folk`, `tale` | The nine house-sitters, the story, favours, expeditions |
| `events`, `sky` | The household timetable, weather, time and seasons |
| `content` | Reads the tables, and complains about mistakes in them |
| `host`, `save` | The door to the outside, and saves |

### Moving

Everything solid is one of four shapes with a rounded edge, so the engine always knows the distance and direction to the nearest surface. That one question answers walking, climbing, wall running and where an ant should put each foot.

### Building

Each piece has joints. A new piece lines one of its joints up with one already there. Every time something changes, support flows from the ground through the joints, losing strength along the way. A piece that receives too little falls.

### Creatures

A creature has needs, not a script. It forages for food on its list, hunts the species below it, defends a patch, sleeps at its own hour and runs from what frightens it. Six legs are placed one at a time with rays. Worms and centipedes follow the path their head took.

## The picture

`web/gpu/` is a forward renderer in about 900 lines, half of them WGSL. It draws three cascades of sun shadow, a bent-cone ambient term, translucent grass with wind, water with refraction, and then depth of field, bloom and grain. Grass is grown in the vertex shader from one height and one seed per blade, so 900,000 blades cost almost no memory.

The renderer measures its own GPU time. It gives up resolution before it gives up frames, and takes it back when there is room.

## Playing together

One player hosts and runs the household. Players connect directly with WebRTC after swapping codes, so there is no server to run. The host sends the world once, and then everyone sends positions fifteen times a second and one line for each thing built, removed or harvested.

The host's engine runs every wild creature, around every player. A creature thinks about `Game.me`, so for each visitor in turn the visitor is lent that part, and the same code hunts, flees and charges at them. Each player's own engine runs the friends that player has tamed, so a mount answers at once.

Everyone else has a copy. Copies follow snapshots sent twelve times a second on a channel that may lose some. What must not be lost goes as lines on a second channel: a blow, a bite, a mouthful of food, a death. A blow on a copy is sent to whoever runs the real creature. A bite is judged by the engine of whoever was bitten, so a roll that worked on your screen worked.

When something dies, everyone who hit it gets their own loot and credit. `game/src/share.blood` holds the rules, and `web/share.js` only carries the messages, which is how `tests/together.test.mjs` can join three engines without a browser.
