# Everything Is Huge

![A house-sitter two inches tall stands on a toy brick at sunrise. Behind the grass, a garden gnome looks back.](site/media/keyart.jpg)

You answered an advertisement for a house-sitter. You used the dryer. You are now two inches tall, and the back lawn is a jungle with something in it.

**[Play it now](https://nearbycoder.github.io/everything-is-huge/play/)**, free, in a browser with WebGPU. Nothing to install and no account. **[See the website](https://nearbycoder.github.io/everything-is-huge/)** for the trailer, the map and the field guide.

It is a third-person survival adventure in one continuous world: a house, a garage, a garden, a drain and the overgrown place next door. You can climb the fridge, cross a puddle in a bottle-cap boat, tame a beetle and ride it, build a fortress out of toy bricks, and find out who placed the advertisement.

## What is in it

- 20 connected areas and 183 named places, 71 of them hidden caches
- 120 creatures that forage, hunt one another, keep territories and can be tamed
- 306 items, 314 recipes, and 261 building pieces with real supports
- 15 bosses you can beat, and one cat you cannot
- A 30-chapter story with two endings, 37 favours for the nine house-sitters who came before you
- Story, survival, creative, hardcore, expeditions, boss trials, settlement, and two-to-four-player co-op

Those are counts of what is in the tables today. [ROADMAP.md](ROADMAP.md) says plainly what is still thin.

## How it is made

The engine, physics, creatures, building rules, farming, power, story and world are written in [Blood](https://blood-lang.org/) and compiled to an 800 KB WebAssembly file. Every model and texture is written in Blood too, with [Bloodshot](https://github.com/anomalyco/bloodshot), which exports compact GLB files with collision shapes, bones and three levels of detail. A small WebGPU renderer draws it. All sound is synthesised while you play. No model, texture or sound was downloaded.

```
content/            every item, creature, recipe, building piece, place and line of dialogue, as plain text
game/src/           the engine and the game, in Blood
assets/bloodshot/   the source of every model and texture, and of the opening film
assets/built/       those models and textures, already exported
web/                the page around the game: renderer, input, menus, sound, saves
site/               the website
tests/              a robot that plays the game, and browser tests
tools/              build, forge, trailer and picture tools
```

## Build it

You need Node 22 or newer, clang with `wasm-ld`, and Blood 0.0.25. `.github/install-blood.sh` installs that exact compiler after checking its hash.

```sh
.github/install-blood.sh
npm ci
npm run build     # into dist/
npm start         # http://localhost:8080
npm test          # plays the game without a screen, in about ten seconds
```

[CONTRIBUTING.md](CONTRIBUTING.md) is the place to start if you want to change something. Adding a creature takes one line of text.

## Licence

Code is [MIT](LICENSE). Models, textures, writing, sound, pictures and films are [CC BY 4.0](LICENSE-ASSETS.md). The fonts are under the SIL Open Font License.
