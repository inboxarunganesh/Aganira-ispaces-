# Aganira iSpaces

Premium interior design platform for **Aganira iSpaces**: a public brand site with a
scroll-driven walk through a Chettinad house, and (in upcoming phases) a secure client
Design Studio and an admin panel.

## Stack

- Next.js 15 (App Router) · React 19 · TypeScript
- Tailwind CSS v4 (brand tokens in `src/app/globals.css`)
- GSAP + ScrollTrigger for scroll choreography
- Zod for server-side validation
- Neon PostgreSQL (project `aganira-ispaces`) · deployed on Render

## Brand

Colours are sampled from the logo (`public/brand/logo-source.jpg`):

| Token          | Hex       | Use                         |
|----------------|-----------|-----------------------------|
| `olive`        | `#434b1e` | Primary, wordmark, buttons  |
| `olive-deep`   | `#2b3012` | Dark sections, footer       |
| `bronze`       | `#ad7e36` | Accents, "iSPACES", eyebrows |
| `bronze-light` | `#cfa761` | Accents on dark backgrounds |
| `ivory`/`linen`| `#faf8f3` / `#f1ede3` | Page backgrounds |

Typography: Jost (display; close to the logo's geometric sans) and Manrope (body).
The logo is redrawn as SVG in `src/components/brand/Logo.tsx`; a transparent PNG is in
`public/brand/logo.png`.

## Getting started

```bash
cp .env.example .env.local   # fill in values
npm install
npm run dev                  # http://localhost:3000
```

Checks: `npm run lint`, `npx tsc --noEmit`, `npm run build`.

## Project structure

```
src/app/                 routes (home, /studio, /api/health) and server actions
src/components/journey/  Chettinad house walk-through (chapters + scroll engine)
src/components/site/     header, footer, enquiry form, reveal animations
src/components/brand/    logo
public/journey/          walk-through photographs (see README there)
```

## Design studio (staff only)

`/studio` is for Aganira staff only. There is no public sign-up: admins create accounts.

- Roles: **admin** (everything, plus staff management) and **designer** (enquiries, clients, projects).
- New accounts and password resets get a one-time password; the user must choose their own at first sign-in.
- 5 failed sign-ins lock the account for 15 minutes. Resetting a password or deactivating an account signs that person out everywhere.
- Every staff page and server action re-reads the user from the database, so role changes and deactivation take effect immediately.
- `/studio` and `/login` are excluded from search engines (`robots.txt` and `noindex`).

Create the first admin (or recover access) from a machine that can reach the database:

```bash
npm run staff:create -- someone@aganira.com "Full Name" admin
```

### Floor plans (Phase 3)

On a project page, staff upload a plan per floor (JPG, PNG, WebP or PDF; a PDF's first page is
rasterised in the browser and the original kept). The tracing editor (`src/components/plan/PlanEditor.tsx`)
draws over the plan:

- **Set scale by hand** from a known dimension (accepts `3.6 m`, `3600 mm`, `12' 6"`), so lengths and areas are real.
- **Walls** with corner and straight-line snapping (Shift disables), default 230 mm thick.
- **Doors and windows** placed on walls and dragged along them; door hinge and swing can be flipped.
- **Rooms** traced by their corners, with name, type, size and area in sq ft and m².
- Select and edit, undo/redo, pan and zoom, keyboard shortcuts, autosave with a warning if two people edit the same plan.

**Reading sizes from the plan.** Builder brochure plans write each room's size on the drawing
(`BEDROOM-1 12'0"X11'0"`). *Read sizes from plan* finds those labels, works out the scale and creates the
rooms, walls, doors and windows in about 10–30 seconds, for the designer to review before applying:

0. CAD and exported PDFs carry their text as text: the room names and sizes are read straight from the PDF's
   text layer with exact positions (`src/lib/plan-pdf-text.ts`, about 5 seconds), and text recognition is
   only used for images and scanned PDFs.
1. Text recognition ([tesseract.js](https://github.com/naptha/tesseract.js), English) runs in the designer's
   browser; the plan is never sent anywhere. The engine is copied into `public/ocr` at build time by
   `scripts/copy-ocr-assets.mjs` (git-ignored). Labels are found on the whole drawing and on a quarter-turned
   copy (for sideways labels), then each label is cut out, enlarged and read again (`src/lib/plan-ocr.ts`).
2. Walls are picked out of the image as dark grey bands thicker than a pen line; window frames and glass
   partitions as long thin lines (`src/lib/plan-read.ts`). Darkness is judged against the local background,
   so faded photocopies, phone photos and grey brochure walls all work, and CAD walls drawn as two thin
   parallel lines are filled in as solid walls (the common spacings are learnt from the drawing itself). From each label, rays are cast to the surrounding
   lines, so door gaps and furniture don't throw the room's outline.
3. The scale is the one at which the most rooms' written sizes match their drawn outlines. Misreadings
   (O for 0, 1 for 7, dropped feet marks) are tried both ways and the reading that fits the drawing wins.
4. By default each room is given exactly its written size, centred where it is drawn (brochure drawings are
   rarely precisely to scale). Rooms that differ from the drawing by more than 7%, or have an open side
   (a foyer off the living room), are flagged to check.
5. Stairs are found from their treads (four or more evenly spaced parallel lines, solid or dashed) and
   kept out of the walls; the "UP"/"DN" mark in a PDF gives the climbing direction, and the flights are
   chained into one staircase with landings. Parking and staircase rooms are recognised by name.
6. A room the reader missed can be added by clicking inside it and typing its size; plans without written
   sizes can be done entirely this way (*Click rooms and type sizes*). *Set scale by hand* and manual tracing
   remain for anything else.

**Correcting what was read.** Select a room to type its exact width and depth (feet-inches, metres or mm,
keeping a chosen corner or the centre fixed): the walls on the moving sides move with it. Walls can be
dragged, moved by an exact distance, lengthened by dragging an end onto another wall, or extended to meet
the next wall; walls standing inside rooms are listed for review. Wrong rows can be removed from the
reader's list before applying, and rooms deleted after.

**Drawing from scratch.** *Draw a floor plan* on a project opens a blank grid at true scale (5 mm per pixel,
snapping to 50 mm) for the plot size given, optionally with its outer walls, using the same tools.

**Stairs** (S) are drawn flight by flight, bottom to top; each flight has its steps and width, and can be
flipped or reordered. In 3D they become RCC steps with granite treads, landings and a steel rail on open
sides; parking bays get pavers, bay lines and a parked car.

**Saving.** Trace, Furnish, 3D and quotations save automatically a moment after each change, and have a
*Save* button (and Ctrl+S) to save at once.

Sizes are shown in feet and inches first (metres alongside) and areas in sq ft, as clients discuss them.

Geometry is stored as JSON (`src/lib/plan.ts`, validated with Zod) in image pixels plus the calibration, ready
for the 3D rooms in Phase 4. Uploaded files are kept in the database for now (Render's free disk is wiped on
deploy) and served only to signed-in staff from `/studio/files/[id]`.

### 3D design and fit checks (Phase 4)

Each floor plan has three tabs: **Trace**, **Furnish** and **3D**.

- **Furnish** places pieces from the furniture catalogue at real size (`src/components/plan/FurnishEditor.tsx`):
  drag, rotate (R / [ ]), nudge with arrows, duplicate, snap to walls (Alt to place freely), undo/redo.
  The plan's theme, per-room themes and ceiling height are set here.
- **Fit checks** (`src/lib/fit.ts`) run live: outside the rooms, overlapping walls or other pieces (chairs may
  tuck under tables, rugs sit under anything), blocking a door swing or doorway, missing clear space in front
  (from each piece's `clearanceMm`), and tall pieces in front of windows.
- **3D** (`src/components/plan/three/`) builds walls with door and window openings, themed floors and furniture
  models; orbit, focus on a room, cut walls down to see inside, switch themes and download an image.
  Standard views (3D, Top, Front, Back, Left, Right) frame the whole floor, or the chosen room; a chosen room
  can be unselected from the 3D, Furnish and Trace panels.

The catalogue (`catalog_items`) and themes (`themes`) are seeded from `src/lib/catalog-seed.ts` during the build
(existing rows are never overwritten). Prices are empty until set in the admin panel.

### Realistic design views and the client presentation

The **3D** tab renders the floor with real finishes and lighting, in real time:

- **Finishes** (`src/lib/finishes.ts`): wall paints, marble and tile floors, wooden flooring, laminates
  (high-gloss, matt, wood-grain, marble-look), veneers, stone worktops and cladding, fabrics and metals, each
  with its colour, sheen and pattern. Textures are drawn procedurally at true scale
  (`src/components/plan/three/materials.ts`), so no image library is needed.
- **Room by room** (Design panel): wall paint and a feature wall (fluted panelling, panel moulding with a hidden
  LED strip, stone cladding, or a marble slab with light strips), floor, false ceiling (peripheral band or
  two-level tray with cove light, wooden panelled ceiling, Chettinad rafters; drop and band width), light
  colour (2700–6000 K), downlights, fan, shutter laminates (two-tone), worktop, veneer and upholstery. Every
  change shows at once and is saved with the plan.
- **Views**: the whole floor from above, or eye level inside any room facing any wall; **Day** (sun and sky)
  and **Night** (cove, downlights and lamps). Ambient occlusion, soft shadows and LED bloom are applied
  (`src/components/plan/three/DesignScene.tsx`). Doors, windows, skirting, beds, sofas, wardrobes, kitchens and
  other pieces are modelled with their finishes (`Furniture3D.tsx`).
- **Presentation**: *Add this view to the presentation* saves the image to the project. The project page lists
  the views (rename, caption, reorder, remove) and downloads the **design presentation PDF** (16:9, in Aganira's
  style: cover, one slide per view, materials and finishes per room, closing slide) and the **finish
  schedule** (Excel, with colour swatches) for the site team.

Real-time rendering in the browser is not a photographic render: it is accurate in size, finish and colour and
good for decisions with the client, while the AI or V-Ray style images in a final deck still need an offline
renderer.

### Quotations (Phase 5)

On a project page, **New quotation from the design** gathers every piece placed in the project's floor plans
into lines grouped by floor and room (optionally adding flooring and wall-painting estimates from room
areas). The editor (`src/components/quote/QuoteEditor.tsx`) autosaves and supports:

- quantities, units (nos, sq ft, sq m, rft, lump sum, set), rates in ₹; catalogue search and custom sections;
- discount, GST (default 18%) as CGST + SGST or IGST, totals and the amount in words (`src/lib/quote.ts`);
- **Draft → Sent** (locked) **→ Accepted / Declined**, and **Revise** to create v2, v3… of the same number;
- admins can save a quoted rate back to the catalogue so later quotes start from it;
- **Download PDF** (A4, generated on the server with pdf-lib: logo, GSTIN, sections, GST split, amount in words,
  terms, signature block, page numbers) and **Download Excel** (ExcelJS, with live formulas for amounts, discount,
  GST and total, and Indian digit grouping); a print view remains at `/print/quotes/[id]`.

Quotation numbers follow `AG-<year>-<0001>`. Company details on the printout come from the `COMPANY_*`
environment variables (see `.env.example`); empty ones are not printed.

### Database

Schema lives in `src/db/schema.ts` (Drizzle). After changing it:

```bash
npm run db:generate   # writes a SQL migration to ./drizzle — commit it
npm run db:migrate    # applies pending migrations
```

`npm run build` runs pending migrations first (skipped when no database is configured), so each
Render deploy updates the schema before the new code goes live. The build also seeds the starter
catalogue and themes (`npm run db:seed`).

## Deployment (Render)

- Build: `npm ci && npm run build` (includes database migrations)
- Start: `npm start` (Next.js reads `PORT` from Render)
- Health check: `/api/health`
- Environment: see `.env.example`. Never commit real secrets.

## Hosting and data residency

Current (pre-launch): Render web service and Neon PostgreSQL, both in **Singapore**
(neither offers an India region).

Before switching to the production domain, move both into India so client data stays
in-country. Preferred: Vercel (Mumbai) + Supabase (Mumbai); alternative: DigitalOcean
(Bengaluru) for both. Migrate while the data set is small, then rotate all credentials.

## Roadmap

1. ~~Brand site + Chettinad journey~~ (done)
2. ~~Staff sign-in, roles and database; enquiries saved; clients and projects~~ (done)
3. ~~Floor-plan upload and tracing~~ (done)
4. ~~3D rooms, themes, furniture placement and fit checks~~ (done)
5. ~~Quotation builder~~ (done)
6. ~~Reports: quotation PDF and Excel, design presentation PDF, finish schedule~~ (done)
7. Admin panel (inventory, materials, themes, projects) and hardening
