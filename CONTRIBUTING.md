# Contributing

Bug reports, creatures, places, jokes and fixes are all welcome.

## The short way in

Most of the game is plain text in `content/`. Every file starts with a comment that names its columns. This line is a whole creature:

```
ant_sugar | Sugar Ant | ant | 0.8 | A07040 | 14 | 3 | 8 | shy | kitchen walls | chitin:0.5 sugar | sugar | gather | 5 |  | Knows exactly where the biscuits are.
```

1. Add or change a line.
2. Run `npm run build && npm test`. The tests refuse unknown words, missing models, recipes nobody can make and loops that print money.
3. Run `npm start` and look at it. `http://localhost:8080/play/?mode=2` opens straight into creative mode.

[docs/content.md](docs/content.md) explains each table.

## Changing code

- `game/src/*.blood` is the engine. Run `blood check game` for quick feedback. [docs/architecture.md](docs/architecture.md) shows what lives where.
- `web/` is the page. It has no framework and no build step beyond copying.
- `assets/bloodshot/*.blood` are the models. Changing them needs a Bloodshot checkout: [docs/assets.md](docs/assets.md).

Please keep these three rules:

1. **Rules of the game live in Blood.** The page draws, plays sounds and passes messages.
2. **Same seed, same world.** The engine has no clock and no outside randomness, because co-op and the tests depend on it.
3. **Say what you tested.** If a change alters how something looks, attach a picture.

## Before you open a pull request

```sh
npm run build
npm test                # rules, story, building, driving and saving
npm run test:browser    # needs Chrome; SOFT=1 uses software rendering
npm run test:site
```

Add a test when you fix a bug. `tests/hands.mjs` can walk, look, fight, build and tame, so most tests are a few lines.

By contributing you agree that code is released under MIT and creative work under CC BY 4.0. Only send work that you made. Do not add downloaded models, sounds or textures.

## Being decent

Be kind, assume good faith and argue about the work. Harassment gets you removed.
