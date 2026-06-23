# Portfolio screenshots

Drop real screenshots here and they appear on the cave-wall panels (and in the
focused close-up slider) automatically. No code changes needed.

## Filenames

Each project looks for files named after its slug. Accepted extensions, in
priority order: `.jpg`, `.jpeg`, `.png`, `.webp`.

| Project on the wall            | Base filename     |
| ------------------------------ | ----------------- |
| MONOCLE                        | `monocle`         |
| THE MICHAEL JAMES GROUP        | `michael-james`   |
| CAMPBELL POSTPARTUM            | `campbell`        |
| STAMFORD HARBOR LIGHTHOUSE     | `lighthouse`      |
| ROWAYTON SIXTH TAXING DISTRICT | `rowayton`        |
| POCKET PARROT                  | `pocket-parrot`   |
| PORCHFEST 2026                 | `porchfest`       |

So e.g. `michael-james.jpg` becomes the Michael James panel.

## How it looks

- The **first** image for a project is hung on the wall, cropped to the frame
  and **anchored to the top** — so a tall webpage screenshot shows its hero,
  the way a visitor first sees the site.
- Any project without a matching file falls back to the original text card.

## Multiple screenshots per project

The focused close-up is a slider. To show more than one screenshot for a
project, add them to that project's `images` array in
`src/components/CaveWebGL.jsx`, e.g.:

```js
images: ["michael-james", "michael-james-2", "michael-james-3"]
```

then drop `michael-james-2.jpg`, `michael-james-3.jpg` here. The slide count,
dots, and arrows adapt automatically.
