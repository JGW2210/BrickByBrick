# Brick Tower

Personal job application tracker. Static site, no build step, no framework, no dependencies. Hosted on GitHub Pages, installable as a PWA.

Full spec: @CONTEXT.md

## How to work on this

- Read `CONTEXT.md` before making changes. It is the source of truth for the brick maths, weighting, data model and sync design
- `data.js` holds all configuration (brick weights, height ladder, colour palettes). Never hardcode those values elsewhere
- Prefer targeted, additive changes that preserve existing architecture. Do not restructure working code as a side effect of adding a feature
- Show me the change before applying it when it touches the tower renderer or the sync layer
- Keep strict separation of concerns across `app.js`, `tower.js`, `charts.js`, `data.js`
- Vanilla JS, no npm packages, no build tooling

## Hard rules

- Never commit a GitHub token, gist ID, or any real application data
- The tower can never lose height. Outcomes change brick appearance only

## Style

- UK spelling
- No em dashes in any generated docs or UI copy
