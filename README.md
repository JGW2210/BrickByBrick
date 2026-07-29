# Brick Tower

Personal job application tracker. Every application, and every hour of AAT
study, is laid as a course of brick. The tower is measured against real world
objects, from a pint glass at 2 courses to The Shard at 4133.

The tower measures effort, not luck. Nothing ever makes it shorter. Outcomes
change how a brick looks, never whether it exists.

Full specification: [CONTEXT.md](CONTEXT.md).
Visual standard: [design-reference.html](design-reference.html).

## Running it

Static site. No build step, no framework, no dependencies. It does use ES
modules and a service worker, so it needs to be served over HTTP rather than
opened from the file system:

```
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

On GitHub Pages, point Pages at the branch root and it works as is.

## Setting up sync

1. Create a **secret gist** containing one file, `applications.json`, with `[]` in it
2. Copy the gist ID, the long hash at the end of the gist URL
3. Generate a **fine-grained personal access token** with only the Gists
   permission, read and write
4. Paste both into Settings, once per device

Both values stay in that browser's localStorage. Neither is ever committed.

A secret gist is unlisted, not private. Anyone holding the URL can read it,
and the data includes company names and salary figures. CONTEXT.md section 7
sets out the two-repo upgrade path if that stops feeling acceptable.

## Files

| File | Job |
|---|---|
| `index.html` | Shell, nav, mount points |
| `base.css` | Neutral layer: scales, rhythm, motion, component shape |
| `theme-brick.css` | Character layer: faces, brick palette, coursing, the lay-brick keyframes |
| `styles.css` | Product layer: app shell and view layouts |
| `data.js` | Config. Brick weights, height ladder, statuses, colour tokens |
| `app.js` | State, CRUD, sync, routing, views |
| `tower.js` | SVG renderer for both tower views |
| `charts.js` | Funnel and bar charts, hand rolled SVG |
| `sw.js` | Service worker, offline shell |
| `manifest.json` | PWA install |

`data.js` is the single source of truth for configuration. Brick weights,
heights and colours are not written down anywhere else. Colours are declared
as references to the CSS tokens in `theme-brick.css`, so a colour can never
mean two different things in two places.

## Things worth knowing

- **Bricks are stored, not recalculated.** Changing a weight in `data.js` does
  not rewrite history. Only an entry you actually edit gets re-priced.
- **Effort is laid on the day it happened.** An interview attended today adds
  courses at the top of the tower, not in the middle where the application sits.
- **Ghosting is derived, not stored.** Once there are 10 measured replies the
  threshold comes from the 90th percentile of the real distribution; before
  that it falls back to 21 days. A late reply un-ghosts the brick on its own.
- **Deletions leave a tombstone**, so they do not resurrect on the next merge.
- **Sync merges per entry**, matched on UUID, newest `modified` wins for each
  entry individually. The array is never replaced wholesale.

## Licence

Personal project. No licence granted.
