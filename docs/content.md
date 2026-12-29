# Adding things

`content/` holds the whole contents of the game as text, one thing per line, columns split by `|`. The first lines of each file name the columns. The engine and the website read the same files.

| File | Contains |
| --- | --- |
| `items.txt` | Everything you can hold |
| `recipes.txt` | What makes what, and where |
| `species.txt` | Creatures |
| `parts.txt` | Building pieces, machines and vehicles |
| `nodes.txt` | What can be harvested, with what, and what falls out |
| `places.txt` | Named places, hidden caches and arenas |
| `quests.txt` | The story and the favours |
| `folk.txt` | What people say |
| `echoes.txt` | The memories: who walks where, when, and what DOTTIE says about it |

## Properties

Most tables have a column of `name=value` pairs, such as `dmg=14 style=stab bed=1`. The list of allowed names is at the top of [`game/src/content.blood`](https://github.com/nearbycoder/everything-is-huge/blob/main/game/src/content.blood). A misspelt one fails the tests.

## An item and its recipe

```
# items.txt
jamsword | Jam Knife | weapon | t_dagger | C04050 | - | 1 | 2 | dmg=18 dur=120 speed=1.3 style=slash | Sticky.

# recipes.txt
jamsword | bench | flint*2 stem*1 sugar*4 | - | 2
```

`tint` is a colour that multiplies the model. `808080` leaves it alone.

## A creature

The third column is its family, such as `spider`, which decides how it moves and sounds. `spider/crab` keeps the family's movement and draws the body called `crab`. Bodies are in `assets/bloodshot/bugs.blood` and `oddities.blood`. A new one needs the same skeleton as its family, which `bug_bones` lays out.

## A place

```
cache_teapot | The Cold Teapot | chest | kitchen | -90 | 44 | -150 | coin*4 sugar*3 | Somebody meant to come back for this.
```

Coordinates are inches: x runs east, z runs south. While playing, type `huge.H.slice(10, 13)` in the browser's console to see where you are. A height of 0 means "on the ground".

## A memory

Add a place of kind `echo`, then write its scene in `echoes.txt`, one line per thing somebody does:

```
echo3 | 3 | 4 | 6 | -180 -192 | -180 -192 | reach | He set me a place. I did not know what to do with the soup.
```

That is house-sitter 3, four seconds in, for six seconds, standing still and reaching, while DOTTIE says the line. A person fades in with their first line and out with their last.

## What the tests check

`npm test` reads every table and refuses:

- names that do not exist, and models that do not exist
- items that nothing makes, drops or sells
- recipes that need something you can only get by having it already
- pairs of recipes that make each other at a profit
- creatures that live nowhere, or whose favourite food does not exist
