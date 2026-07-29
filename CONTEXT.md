# Brick Tower — Job Application Tracker

Personal single-user web app. Logs job applications and their progress, and turns the effort into a brick tower whose height is measured against real world objects.

Working reference document. Update it as decisions change.

---

## 1. Guiding principle

**The tower measures effort, not luck.**

Rejections, silence and ghosting are outside my control. Nothing ever makes the tower shorter. Height only goes up. Outcomes change how a brick *looks*, never whether it exists.

The practical consequence: the app can never punish a bad week. It can only fail to reward one.

---

## 2. Brick maths

UK standard housing brick: **215 × 102.5 × 65 mm**.
With a 10mm mortar bed, one course is **75 mm**. Four courses come to exactly 300 mm, which is why UK coursing works the way it does.

- 1 brick earned = 1 course = 75 mm of height
- The tower face renders **2 bricks wide** in stretcher bond, so alternate courses offset by half a brick and it reads as real brickwork
- 1 metre = 13.33 courses

### Height ladder

| Object | Height | Bricks |
|---|---|---|
| A single brick | 0.075 m | 1 |
| Pint glass | 0.15 m | 2 |
| 30 cm ruler | 0.30 m | 4 |
| Fire extinguisher | 0.60 m | 8 |
| Acoustic guitar | 1.00 m | 13 |
| Average adult | 1.75 m | 23 |
| Front door | 1.98 m | 26 |
| Red phone box | 2.50 m | 33 |
| Basketball hoop | 3.05 m | 41 |
| Double decker bus | 4.40 m | 59 |
| Giraffe | 5.50 m | 73 |
| Two storey house | 8.00 m | 107 |
| Telegraph pole | 12.0 m | 160 |
| Angel of the North | 20.0 m | 267 |
| Nelson's Column | 52.0 m | 693 |
| Elizabeth Tower | 96.0 m | 1280 |
| Blackpool Tower | 158 m | 2107 |
| The Shard | 310 m | 4133 |

The comparison object shown is always **the next one up**, with the current one drawn beside the tower to scale. Passing one triggers a milestone animation.

---

## 3. What earns bricks

Weighted by effort, so the tower is really a record of hours invested.

### Applications

| Action | Bricks |
|---|---|
| Application submitted | 1 |
| Tailored CV | +2 |
| Cover letter, template tweaked | +1 |
| Cover letter, written from scratch | +3 |
| Long portal form with free-text questions | +2 |
| Speculative approach to a firm | +1 |

An easy-apply lays 1 brick. A fully bespoke application lays 6. That ratio roughly matches the time difference.

### Progress events

| Action | Bricks |
|---|---|
| Follow-up chase sent | +1 |
| Assessment or task completed | +5 |
| Interview attended, phone or video | +4 |
| Interview attended, in person | +6 |

Note the deliberate gap: an interview **invite** earns nothing, because it is an outcome. **Attending** one earns a lot, because prepping, travelling and sitting through it is the most effort-dense thing in the whole process.

### AAT study

| Action | Bricks |
|---|---|
| 30 minutes logged | 1 |
| Chapter completed | +2 |
| Practice assessment completed | +4 |

Study bricks render as **buff / London stock** rather than red. Real walls mix brick types, so this stays visually honest, and the ratio of buff to red in the finished wall shows at a glance how the effort has been split between getting qualified and getting hired.

---

## 4. Brick appearance

Realistic, warm and tactile. Soft top-left light source, subtle per-brick texture variation, visible mortar lines, gentle cast shadow behind the tower.

Each brick's colour encodes the state of its application:

| State | Appearance |
|---|---|
| Applied, awaiting reply | Standard red stock |
| Acknowledged | Red with a slight glaze |
| Interview reached | Glazed accent brick, catches the eye |
| Offer | Distinct, obvious, celebratory |
| Rejected | Dark and burnt, height unchanged |
| Ghosted (past threshold, no reply) | Pale, weathered, washed out |
| AAT study | Buff / London stock |

This makes the wall diagnostic. Mostly pale means the CV is not getting past filters. Mostly dark means it is, and the problem sits further down the funnel. Two different problems, two different fixes.

Small realism touches worth having: slight random rotation and tone variation per brick so no two are identical, and mortar that is never perfectly straight.

---

## 5. The dual view

Two panes, side by side on desktop and stacked on mobile.

**Whole tower.** Always scaled to fit the viewport, however tall it gets. The comparison object stands next to it at the same scale. This is the "how far have I come" view.

**Top section.** The most recent 12 to 15 courses at full detail, so individual bricks are legible and hoverable. New bricks animate into place here: swing in, settle, small dust puff, mortar squeeze. This is the "I did a thing today" view and it is where the satisfaction lives.

Tapping any brick in either view opens that application's record.

---

## 6. Data model

One JSON array. Every entry carries a UUID and a `modified` timestamp so sync can merge properly.

```json
{
  "id": "uuid-v4",
  "type": "application | study",
  "created": "ISO-8601",
  "modified": "ISO-8601",

  "company": "",
  "role": "",
  "source": "linkedin | indeed | direct | recruiter | referral | speculative",
  "dateApplied": "ISO-8601",
  "salary": null,
  "location": "",
  "workMode": "remote | hybrid | onsite",

  "cvVariant": "default | tailored | rewritten",
  "cvVersion": "",
  "coverLetter": "none | template | bespoke",
  "longForm": false,

  "status": "applied | acknowledged | screening | interview_invited | interview_attended | assessment | offer | rejected | ghosted",
  "interviewMode": "phone | video | in_person | null",
  "events": [
    { "date": "ISO-8601", "type": "acknowledged | chase_sent | interview_attended | ..." }
  ],

  "followUpDate": null,
  "contact": "",
  "notes": "",
  "bricks": 6
}
```

`bricks` is stored rather than recalculated, so that changing the weights later does not silently rewrite history.

---

## 7. Storage and sync

**Backend: a secret GitHub gist** holding one file, `applications.json`.

### Setup, once
1. Create a secret gist containing `applications.json` with `[]` in it
2. Note the gist ID from the URL
3. Generate a fine-grained personal access token with **only** the Gists permission, read and write
4. Paste the token and gist ID into the app's settings screen, once per device, stored in localStorage

### Sync strategy
- localStorage is the working copy. Instant, offline-capable, always the thing the UI reads from
- The gist is the sync layer. Pull on load, push on change with a short debounce
- **Merge per entry, not per file.** Match on UUID, newest `modified` wins for each entry individually. Never replace the whole array wholesale, or logging on the phone and the laptop on the same day will silently eat entries
- Deletions leave a tombstone so they do not resurrect on the next merge

### Failure modes to handle explicitly
- **Offline:** writes queue locally and flush on reconnect. The UI never blocks on the network
- **Token expiry:** fine-grained tokens lapse. A loud, unmissable "reconnect" banner, not a silent save failure that goes unnoticed for weeks
- **First run on a new device:** pull before allowing any writes, so an empty local store never overwrites a populated gist

### Repo visibility and what that means
On a free GitHub account, Pages only serves from a **public** repo. Private repo Pages needs Pro or above.

Public is fine here, because:
- The token is never committed. It is typed into the settings screen at runtime and lives only in localStorage
- The data is not in this repo. It is in the gist
- The code itself is worth nothing to anyone

Hard rule: no token, no gist ID, and no `applications.json` ever gets committed. `.gitignore` covers `*.local.js`, `.env`, and any scratch data files.

### Honest note on "secret" gists
A secret gist is **unlisted, not private**. Anyone holding the URL can read it. The ID is a long random hash so nobody is guessing it, but this is obscurity rather than access control, and the data includes company names and salary figures.

For job application data this is an acceptable risk. If it ever stops feeling acceptable, the upgrade path costs nothing:

**Two repo setup**
- `brick-tower` (public) — the app, served by Pages
- `brick-tower-data` (private) — `applications.json` and nothing else

Read and write it through the repo contents API with a fine-grained token scoped to that one repository. Genuinely private, still free, and works on a free account since the private repo is never serving Pages. The only cost is that the contents API is slightly more fiddly than the gist API: updates need the current file SHA, and content is base64 encoded both ways.

Either way, revoke the token if a device is ever lost.

---

## 8. Analytics

The tower is the emotional layer. These are the layer that actually pays back.

- **Funnel.** Applied → acknowledged → interviewed → offered, with the drop-off percentage at each stage
- **Response rate by CV variant and cover letter.** The important one. After 40 to 50 applications this gives a real answer on whether tailoring buys anything, or whether three default applications in the time one tailored one takes is the better trade. Always show sample size next to every rate, because eight data points is not a finding
- **Median time to first response**, which then powers automatic ghost-flagging at the 90th percentile
- **Source performance**, so a job board that never converts can be quietly dropped
- **Applications per day / week / month** as a simple bar chart

---

## 9. Motivation layer

- Milestone animation when the tower passes a comparison object
- A **scaffold line** drawn across the tower at the weekly target
- **Rolling 7 day count**, deliberately *not* a hard streak that resets to zero. Job hunting has legitimate flat days, and an app that punishes a Sunday off is one that gets deleted in March
- Follow-up reminders surfaced from `followUpDate`
- The wall itself as the reward. It is a visible, permanent record of work done that no rejection can take back

---

## 10. Stack

No build step, no framework, no dependencies.

```
index.html
styles.css
app.js        state, CRUD, sync, routing
tower.js      SVG renderer for both views
charts.js     funnel and bar charts, hand-rolled SVG
data.js       config: brick weights, height ladder, palettes
manifest.json
sw.js         service worker, offline shell
CONTEXT.md    this file
```

`data.js` is the single source of truth for all configuration, same convention as the micro bench app.

Hosted on **GitHub Pages**. The manifest and service worker make it installable to the phone home screen as a proper icon with no browser chrome.

---

## 11. Build order

**v1 — usable on day one**
Entry form, list view, tower with both views, height comparison, localStorage only.

**v2 — the sync**
Gist backend with per-entry merge, PWA install, applications-per-week chart.

**v3 — the payback**
Funnel, CV analysis, follow-up reminders, automatic ghost detection, milestone animations.

---

## 12. Still open

- Ghosting threshold: fixed at 21 days, or derived from the actual response-time distribution once there is enough data
- Whether the tower needs a batter (widening toward the base) once it gets very tall, or whether a constant 2-brick width still reads as convincing at 700+ courses
- Export to CSV, for the case where this data is ever wanted somewhere else
