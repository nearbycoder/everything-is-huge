# Testing

| Command | What it does | Takes |
| --- | --- | --- |
| `npm test` | A robot plays the real engine without a screen | 10 s |
| `npm run test:browser` | Opens the real page in Chrome: title, modes, keys, a boss, dying, saves, controller, touch, two players | 30 s |
| `npm run test:site` | Visits every page of the website, follows every link, looks for sideways scrolling | 20 s |
| `blood check game` | Types and effects | 1 s |

Set `SOFT=1` to run the browser tests with software rendering. The build server has no graphics card, so it runs five of the eleven browser tests (title, keys, ending, saving, two players), with `SOFT=mesa`. There Chrome cannot show the finished picture on the page (the canvas stays white), so the tests read each frame straight off the graphics device instead. Please run the rest yourself before a pull request.

## The robot

`tests/hands.mjs` gives a test the abilities of a player. This is a whole test:

```js
test('a paperclip grapple pulls you up', async () => {
  const W = await world(1); W.wear('grapple'); W.go(486, 4, 200, 60);
  W.face(-Math.PI / 2, 0.6); const y = W.pos[1];
  W.play(120, { buttons: BTN.hook });
  assert.ok(W.pos[1] - y > 3);
});
```

`tests/together.test.mjs` joins two or three robots over a pretend network with a delay and one snapshot in ten missing.

The robot finishes the whole story, builds and wires a camp, drives every vehicle, and checks that saves come back the same. It cannot tell you whether the game is fun. For that, play it.
