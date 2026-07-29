/* =========================================================================
   data.js — configuration. The single source of truth.

   Brick weights, the height ladder, status vocabulary and colour tokens all
   live here and nowhere else. If a number that means something appears in
   app.js, tower.js or charts.js, it belongs in this file instead.

   Colours are declared as CSS custom property references rather than hex,
   so the tower renderer and the charts both resolve to the same token that
   theme-brick.css defines. A colour can never mean two things in two places.
   ========================================================================= */

/* --- Coursing. UK standard brick, 215 x 102.5 x 65 mm, 10 mm mortar bed.
       One course is therefore 75 mm, and four courses come to exactly
       300 mm, which is why UK coursing works the way it does. --- */
export const BRICK_MM = { length: 215, width: 102.5, height: 65, joint: 10 };
export const COURSE_MM = BRICK_MM.height + BRICK_MM.joint;   // 75
export const COURSE_M = COURSE_MM / 1000;                    // 0.075

/* Courses render two bricks wide in stretcher bond. Height only ever counts
   courses, so this governs appearance and never measurement. */
export const TOWER_WIDTH_BRICKS = 2;

/* --- What earns bricks -------------------------------------------------
   Weighted by effort, so the tower is a record of hours invested.
   An easy-apply lays 1. A fully bespoke application lays 6, which is
   base 1 + tailored CV 2 + cover letter written from scratch 3.

   Note on cvVariant: CONTEXT.md section 3 prices exactly one CV modifier,
   "Tailored CV, +2". The data model carries three variants, so both
   tailored and rewritten take that +2 rather than inventing a weight the
   spec does not set. Change the numbers here if that should differ. --- */
export const BRICK_WEIGHTS = {
  application: {
    base: 1,
    cvVariant:   { default: 0, tailored: 2, rewritten: 2 },
    coverLetter: { none: 0, template: 1, bespoke: 3 },
    longForm: 2,
    speculative: 1,
  },
  study: {
    per30Minutes: 1,
    chapter: 2,
    practiceAssessment: 4,
  },
};

/* --- Progress events ---------------------------------------------------
   Note the deliberate gap. An interview invite earns nothing, because it is
   an outcome. Attending one earns a lot, because prepping, travelling and
   sitting through it is the most effort-dense thing in the whole process.

   `sets` moves the entry's status when the event is logged.
   `bricks` is a number, or a map keyed by mode. --- */
export const EVENT_TYPES = [
  { id: 'acknowledged',       label: 'Acknowledged',                 bricks: 0, sets: 'acknowledged' },
  { id: 'screening',          label: 'Screening call',               bricks: 0, sets: 'screening' },
  { id: 'chase_sent',         label: 'Follow-up chase sent',         bricks: 1 },
  { id: 'interview_invited',  label: 'Interview invited',            bricks: 0, sets: 'interview_invited' },
  { id: 'interview_attended', label: 'Interview attended',           bricks: { phone: 4, video: 4, in_person: 6 }, sets: 'interview_attended', needsMode: true },
  { id: 'assessment',         label: 'Assessment or task completed', bricks: 5, sets: 'assessment' },
  { id: 'offer',              label: 'Offer',                        bricks: 0, sets: 'offer' },
  { id: 'rejected',           label: 'Rejected',                     bricks: 0, sets: 'rejected' },
];

/* Events that count as the employer having responded. Used for median time
   to first response, and therefore for ghost detection. */
export const RESPONSE_EVENTS = [
  'acknowledged', 'screening', 'interview_invited',
  'interview_attended', 'assessment', 'offer', 'rejected',
];

/* --- Brick appearance --------------------------------------------------
   Seven finishes, the whole vocabulary. `glaze` is the strength of the
   specular highlight the renderer lays over the brick face. --- */
export const BRICK_TOKENS = {
  applied:      'var(--brick-applied)',
  acknowledged: 'var(--brick-acknowledged)',
  interview:    'var(--brick-interview)',
  offer:        'var(--brick-offer)',
  rejected:     'var(--brick-rejected)',
  ghosted:      'var(--brick-ghosted)',
  study:        'var(--brick-study)',
};

export const BRICK_GLAZE = {
  applied: 0, acknowledged: 0.16, interview: 0.42,
  offer: 0.58, rejected: 0, ghosted: 0, study: 0,
};

/* --- Status vocabulary. `brick` maps a status to one of the seven
       finishes above. Several statuses share a finish on purpose: the wall
       is meant to be diagnostic at a glance, not exhaustive. --- */
export const STATUSES = [
  { id: 'applied',            label: 'Applied',            brick: 'applied' },
  { id: 'acknowledged',       label: 'Acknowledged',       brick: 'acknowledged' },
  { id: 'screening',          label: 'Screening',          brick: 'acknowledged' },
  { id: 'interview_invited',  label: 'Interview invited',  brick: 'interview' },
  { id: 'interview_attended', label: 'Interview attended', brick: 'interview' },
  { id: 'assessment',         label: 'Assessment',         brick: 'interview' },
  { id: 'offer',              label: 'Offer',              brick: 'offer' },
  { id: 'rejected',           label: 'Rejected',           brick: 'rejected' },
  { id: 'ghosted',            label: 'Ghosted',            brick: 'ghosted' },
];

export const SOURCES = [
  { id: 'linkedin',    label: 'LinkedIn' },
  { id: 'indeed',      label: 'Indeed' },
  { id: 'direct',      label: 'Direct, company site' },
  { id: 'recruiter',   label: 'Recruiter' },
  { id: 'referral',    label: 'Referral' },
  { id: 'speculative', label: 'Speculative approach' },
];

export const WORK_MODES = [
  { id: 'remote', label: 'Remote' },
  { id: 'hybrid', label: 'Hybrid' },
  { id: 'onsite', label: 'On site' },
];

export const CV_VARIANTS = [
  { id: 'default',   label: 'Default' },
  { id: 'tailored',  label: 'Tailored' },
  { id: 'rewritten', label: 'Rewritten for this role' },
];

export const COVER_LETTERS = [
  { id: 'none',     label: 'None' },
  { id: 'template', label: 'Template, tweaked' },
  { id: 'bespoke',  label: 'Written from scratch' },
];

export const INTERVIEW_MODES = [
  { id: 'phone',     label: 'Phone' },
  { id: 'video',     label: 'Video' },
  { id: 'in_person', label: 'In person' },
];

/* The funnel, in order. Each stage counts entries that reached it or any
   stage beyond it. */
export const FUNNEL_STAGES = [
  { id: 'applied',            label: 'Applied',      brick: 'applied' },
  { id: 'acknowledged',       label: 'Acknowledged', brick: 'acknowledged' },
  { id: 'interview_attended', label: 'Interview',    brick: 'interview' },
  { id: 'offer',              label: 'Offer',        brick: 'offer' },
];

/* Rank of each status along the funnel. Used to decide whether an entry
   "reached" a stage. Rejected and ghosted keep the rank they died at, which
   is tracked from the event log rather than the current status. */
export const STATUS_RANK = {
  applied: 0, ghosted: 0, rejected: 0,
  acknowledged: 1, screening: 1,
  interview_invited: 2, interview_attended: 3, assessment: 3,
  offer: 4,
};

/* --- Behaviour defaults. The user can change these in Settings. --- */
export const DEFAULTS = {
  weeklyTarget: 5,          // scaffold line, in bricks per week
  ghostThresholdDays: 21,   // fallback until there is enough response data
  deriveGhostThreshold: true,
  detailCourses: 14,        // courses shown at full detail in the top view
  syncDebounceMs: 2500,
};

/* Below this many measured responses, the derived 90th percentile is not
   worth trusting and the fixed threshold is used instead. */
export const GHOST_MIN_SAMPLE = 10;

/* Above this many courses the whole-tower view drops bevel and grain and
   renders flat fills, so a 4133 course Shard tower stays responsive. */
export const DETAIL_COURSE_LIMIT = 400;

/* =========================================================================
   Height ladder

   Brick counts are derived, not stored, so they can never drift from
   COURSE_M. Math.round reproduces every figure in CONTEXT.md section 2.

   `d` is an SVG path drawn in a `w` x 100 box with the object's foot on
   y = 100, so it is already in true proportion. The renderer scales it
   uniformly by height/100 and never stretches one axis against the other.
   Paths are filled evenodd, so an inner subpath cuts a hole.
   ========================================================================= */
const LADDER = [
  { name: 'A single brick', metres: 0.075, w: 331,
    d: 'M0 0H331V100H0Z' },

  { name: 'Pint glass', metres: 0.15, w: 53,
    d: 'M2 0H51V5L46 46L50 56L45 66L42 100H11L8 66L3 56L7 46L2 5Z' },

  { name: '30 cm ruler', metres: 0.30, w: 10,
    d: 'M0 0H10V100H0Z M0 12H4.4V15H0Z M0 30H6.6V33H0Z M0 48H4.4V51H0Z M0 66H6.6V69H0Z M0 84H4.4V87H0Z' },

  { name: 'Fire extinguisher', metres: 0.60, w: 25,
    d: 'M5.5 24Q5.5 15 8 15H17Q19.5 15 19.5 24V93Q19.5 100 17 100H8Q5.5 100 5.5 93Z M10.5 0H14.5V15H10.5Z M14.5 2L24 0V13L14.5 11Z' },

  { name: 'Acoustic guitar', metres: 1.00, w: 38,
    d: 'M15 0H23V6H15Z M16.3 6H21.7V34H16.3Z M19 34C27 34 32 42 32 52C32 60 28.5 64 28.5 68C28.5 73 35 76 35 86C35 95 28 100 19 100C10 100 3 95 3 86C3 76 9.5 73 9.5 68C9.5 64 6 60 6 52C6 42 11 34 19 34Z M14.5 62A4.5 4.5 0 1 0 23.5 62A4.5 4.5 0 1 0 14.5 62Z' },

  { name: 'Average adult', metres: 1.75, w: 26,
    d: 'M13 0A4.7 4.7 0 1 0 13 9.4A4.7 4.7 0 1 0 13 0Z M9 10H17L19.5 34L17.6 34.8L16.2 23V48L15.2 100H13.6L13.2 56H12.8L12.4 100H10.8L9.8 48V23L8.4 34.8L6.5 34Z' },

  { name: 'Front door', metres: 1.98, w: 42,
    d: 'M0 0H42V100H0Z M5 10H19.3V42H5Z M22.7 10H37V42H22.7Z M5 52H19.3V90H5Z M22.7 52H37V90H22.7Z' },

  { name: 'Red phone box', metres: 2.50, w: 36,
    d: 'M3.6 16H32.4V100H3.6Z M5 5Q18 -3 31 5V16H5Z M6.8 26H16.6V52H6.8Z M19.4 26H29.2V52H19.4Z M6.8 58H16.6V84H6.8Z M19.4 58H29.2V84H19.4Z' },

  /* 3.05 m is the rim, not the top of the backboard, so the ring sits on
     y = 0 and the board hangs behind it. Drawing the board above the line
     would overstate the object the tower is being measured against. */
  { name: 'Basketball hoop', metres: 3.05, w: 60,
    d: 'M30 0H58V32H30Z M35 6H53V26H35Z M14 0H30V3H14Z M16 3L19 16H27L29 3Z M20 22H30V27H20Z M15 22H20V100H15Z M8 95H15V100H8Z M20 95H27V100H20Z' },

  { name: 'Double decker bus', metres: 4.40, w: 250,
    d: 'M5 6Q5 0 22 0H228Q245 0 245 7V82H5Z M20 12H230V34H20Z M20 44H170V70H20Z M187 44H230V70H187Z M31 91A9 9 0 1 0 49 91A9 9 0 1 0 31 91Z M191 91A9 9 0 1 0 209 91A9 9 0 1 0 191 91Z' },

  { name: 'Giraffe', metres: 5.50, w: 80,
    d: 'M9 0H11V4H9Z M15 0H17V4H15Z M2 4H21V15H2Z M10 15H21L44 40H35Z M32 40H71Q78 40 78 50V64H28V50Q28 40 32 40Z M33 64H39V100H33Z M44 64H50V100H44Z M60 64H66V100H60Z M70 64H76V100H70Z M78 48H80V70H78Z' },

  { name: 'Two storey house', metres: 8.00, w: 110,
    d: 'M2.2 46L55 8L107.8 46V100H2.2Z M15.4 56H39.6V74H15.4Z M70.4 56H94.6V74H70.4Z M44 78H66V100H44Z M77 8H88V31.8L77 23.8Z' },

  { name: 'Telegraph pole', metres: 12.0, w: 17,
    d: 'M7.5 0H9.5V100H7.5Z M1.7 12H7.5V15H1.7Z M9.5 12H15.3V15H9.5Z M2.4 26H7.5V29H2.4Z M9.5 26H14.6V29H9.5Z' },

  { name: 'Angel of the North', metres: 20.0, w: 270,
    d: 'M131 4A4 4 0 1 0 139 4A4 4 0 1 0 131 4Z M128 8H142V100H128Z M128 20L0 25V30L128 31Z M142 20L270 25V30L142 31Z M118 96H128V100H118Z M142 96H152V100H142Z' },

  { name: "Nelson's Column", metres: 52.0, w: 10,
    d: 'M4 0H6V8H4Z M3 8H7V13H3Z M4 13H6V86H4Z M2 86H8V94H2Z M0.5 94H9.5V100H0.5Z' },

  { name: 'Elizabeth Tower', metres: 96.0, w: 13,
    d: 'M6.5 0L3.4 20H9.6Z M3.6 20H9.4V34H3.6Z M4.6 23H8.4V31H4.6Z M3.4 34H9.6V92H3.4Z M6.5 40A2.6 2.6 0 1 0 6.5 45.2A2.6 2.6 0 1 0 6.5 40Z M2.6 92H10.4V100H2.6Z' },

  { name: 'Blackpool Tower', metres: 158, w: 32,
    d: 'M15.5 0H16.5V14H15.5Z M14 14H18V30H14Z M12.8 30L11.5 58H20.5L19.2 30Z M11.5 58L8.3 84H23.7L20.5 58Z M0 84H32V100H0Z M4.5 88H12.8V96H4.5Z M19.2 88H27.5V96H19.2Z' },

  { name: 'The Shard', metres: 310, w: 21,
    d: 'M10.5 0L8 46L4.6 100H16.4L13 46Z M6.3 74H14.7V78H6.3Z M5.5 88H15.5V92H5.5Z' },
];

export const HEIGHT_LADDER = LADDER.map(o => ({
  ...o,
  bricks: Math.round(o.metres / COURSE_M),
  aspect: o.w / 100,
}));

/* --- Derived helpers on the ladder ------------------------------------ */

/** The tallest object the tower has already passed, or null before the first. */
export function objectPassed(courses) {
  let passed = null;
  for (const o of HEIGHT_LADDER) {
    if (courses >= o.bricks) passed = o; else break;
  }
  return passed;
}

/** The next object up. Null once the top of the ladder is passed. */
export function objectNext(courses) {
  return HEIGHT_LADDER.find(o => o.bricks > courses) || null;
}

/** Courses to metres. The other half of every measurement in the app. */
export function coursesToMetres(courses) {
  return courses * COURSE_M;
}

/* --- Lookup helpers. Keeps `.find` calls out of the view layer. --- */
const index = list => Object.fromEntries(list.map(x => [x.id, x]));

export const STATUS_BY_ID  = index(STATUSES);
export const SOURCE_BY_ID  = index(SOURCES);
export const EVENT_BY_ID   = index(EVENT_TYPES);
export const CV_BY_ID      = index(CV_VARIANTS);
export const COVER_BY_ID   = index(COVER_LETTERS);
export const MODE_BY_ID    = index(INTERVIEW_MODES);
export const WORKMODE_BY_ID = index(WORK_MODES);

/** The brick finish an entry should render as, given its effective status. */
export function brickClassFor(type, status) {
  if (type === 'study') return 'study';
  return STATUS_BY_ID[status]?.brick || 'applied';
}
