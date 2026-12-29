# Models, textures and film

Every shape in the game is a Blood program. There are about 500 models in `assets/bloodshot/`, and none of them came from a modelling package.

```blood
{ let m = yardy("coin")
  m.lathe([prof(0.0, 0.05), prof(0.38, 0.05), prof(0.42, 0.07), prof(0.48, 0.07), prof(0.48, 0.0), prof(0.0, 0.0)], 40u32, at(0.0, 0.0, 0.0), METAL, silver) … }
```

`kit.blood` is the vocabulary: slabs, lathes, tapered tubes, cut-outs, cloth, and *clay*, which blends blobs into one skin and works out the bone weights by itself. Creatures and people are clay.

## What the forge does

`tools/forge.sh` builds a program that:

1. builds each model from its parts
2. thins it into three levels of detail, part by part, so colours never bleed across a seam
3. attaches the collision shapes and bones written beside it
4. checks for bad normals, stray vertices, broken weights and models that are too heavy
5. writes compact GLB files with 16-bit positions, and one manifest
6. draws the thirty tiling textures as height maps, from which the shaders take their normals

The results are kept in `assets/built/`, so you only need Bloodshot if you change a model.

```sh
tools/setup-bloodshot.sh    # fetches the pinned Bloodshot, its compiler and wgpu, into .work/
tools/forge.sh models       # about ten seconds
tools/forge.sh textures
node tools/keep.mjs         # copies the results into assets/built/
```

## The opening film

`assets/bloodshot/film/opening.blood` loads the same models, poses the house-sitter, grows a lawn and path traces the opening shot and the key art. `tools/film.sh still f395 960x540 24 out/` gives you one frame.

The rest of the trailer is the real game. `tools/trailer/shots.js` is a shot list acted out by the same robot that runs the tests. `node tools/trailer.mjs film run climb` records shots one frame at a time, so a slow machine makes the same film as a fast one.

## Rules for new models

- Original work only. No downloaded meshes, scans or textures.
- One unit is one inch. Creatures and people face −Z.
- Give anything you can stand on a collision shape.
