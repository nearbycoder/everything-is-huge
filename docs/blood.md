# Blood and Bloodshot, in practice

Notes from building a whole game in a young language.

## Which versions

| Used for | Version |
| --- | --- |
| The game | Blood 0.0.25, to `wasm32-unknown-unknown` |
| Models, textures, opening film | Bloodshot at `3688d04`, which pins Blood 0.0.23 |

They are kept apart on purpose. The game takes finished files from the forge and shares no code with it, so either side can move to a new compiler alone.

## What went well

**Effects in the signature.** A Blood function says what it `needs`. The engine needs nothing: no clock, no files, no randomness from outside. The compiler checks that, and it is why a saved seed always grows the same garden and why a robot can play for an hour in seconds.

**Checked arithmetic.** Overflow and bad indexes stop the program where they happen. Hashing and noise opt out with `@overflow(wrap)`.

**Small output.** The engine is 800 KB, or 294 KB as it travels over the network.

**Speed.** One frame of the whole simulation takes well under a millisecond on a desktop.

**Bloodshot's meshes.** Lathes, tapers, sculpted fields and a real path tracer in the same language meant the opening film could load the game's own models without exporting anything.

## What had to be built

Blood has no game libraries yet, so these were written for this project: the collision world, animation, the GLB writer, simplification by part, clay modelling with automatic bone weights, and the renderer. Blood does not target WebGPU from WebAssembly, so the renderer is JavaScript and WGSL. That is the largest part of the game that is not Blood.

## Things to know

- Lists of plain numbers need a type on the first one: `[0.0f32, 1.0]`.
- Struct updates copy, so `..old` is cheap for small values and worth a thought for large ones.
- Views into WebAssembly memory go stale whenever it grows. `web/engine.js` hands out a fresh one each time.
