# 3D street source

`netlify-site/street-3d.js` and `netlify-site/street-scene.js` are built from these files, and so is
`digonce-offline.html`, the whole site in one file. Edit here, not there.

```
cd street-3d-src
npm install
npm run build
```

- `scene.js`: road, pipes, cables, trenches, colours (`THEMES`)
- `stage.js`: headline, timeline, playback
- `city-scene.js`: loads `scene.js` after the words are on the screen
- `plan.js`: which digs cut a new road
- `city.js`, `film.js`: streets and buildings, final picture

Depths and trench shapes are illustrations, not to scale.
