# Redline Pass 1 - Normalization Log

**Date:** 2026-12-26 (updated after Pass 1 review & repair)
**Scope:** `packages/web/src/styles.css`, `packages/web/src/styles/ai.css`, `packages/web/vitest.config.ts`, `packages/web/test/copy.test.tsx`, `packages/web/NORMALIZATION_LOG.md`
**Excluded:** Desktop grid breakpoints (Pass 3), `ROUND_2_DECISION_REGISTRY.md`, Pass 2 TS/TSX files

---

## 1. Verification

| Check | Result |
|---|---|
| `npm.cmd run typecheck` | Passed (exit `0`, no errors) |
| `npm.cmd test` | Passed (exit `0`) - 15 / 15 files, 156 / 156 tests |
| `npm.cmd run build` | Passed (exit `0`) - `dist/assets/index-CyvlNg4m.css` 52.84 kB (gzip 9.47 kB), `DemoSurface-DAcJirPi.js` 16.68 kB (gzip 5.62 kB), `index-C5wJTb42.js` 283.82 kB (gzip 86.76 kB) |
| Token & cycle audit (`audit_full.cjs`) | 136 tokens in dark, 136 in light; `0` cycles; `0` undefined `var(...)` across `src/**/*.{css,ts,tsx}`; `0` em dashes across `src/`, `index.html`, and `NORMALIZATION_LOG.md` |

Note on `copy.test.tsx`: previously Vitest left `test.css` disabled, so `import.meta.glob('../src/**/*.{ts,tsx,css}', { query: '?raw' })` stubbed `.css?raw` imports to `""` and missed 16 em dashes in `styles.css`. `vitest.config.ts` now sets `css: { include: [/[?&]raw(?:&|$)/] }` and `copy.test.tsx` asserts that every matched `.css` file is non-empty before scanning.

Note on unused tokens: 24 dead L2/L3 tokens (plus orphaned L1 spacing/motion/tab-shadow primitives) were removed. The 3 remaining unreferenced L2 base tokens (`--success`, `--warning`, `--danger`) are retained intentionally as non-text semantic anchors alongside their `*-ink`, `*-bg`, and `*-border` siblings.

---

## 2. Structural & Visual Fixes Applied

| Area | Change | Reason |
|---|---|---|
| Self-referencing CSS cycles | Removed `--border-strong`, `--ink-primary`, `--ink-secondary`, `--ink-muted` self-assignments in both themes and changed light-mode `--focus-ring` to `var(--p-focus)`. | Earlier alias blocks overwrote valid L2 declarations with self-references (invalid at computed-value time). |
| Legacy Pavilion compatibility aliases | Added `--bg`, `--paper`, `--wash`, `--hover`, `--line`, `--ink`, `--soft`, `--muted`, `--amber`, `--amber-bg`, `--amber-border`, `--rose`, `--rose-bg`, `--rose-border`, `--green`, `--green-bg`, `--green-border`, and `--brand-mark` in both dark and light semantic blocks. | Restores all 18 deleted tokens still referenced by `src/styles/*.css` and the masthead SVG logo (`LiveSurface.tsx`, `DemoSurface.tsx`). `--amber`/`--rose`/`--green` map to `*-ink` for AA text contrast. |
| Light & dark hero contrast | Defined theme-constant light-on-crimson L3 hero tokens: `--scoreboard-text: #F6F4F2`, `--scoreboard-muted: #EADDE0`, `--scoreboard-slash: #FFB8C6`, `--scoreboard-divider: rgba(255, 255, 255, 0.32)`, `--scoreboard-error-ink: #FFD6DC`, `--scoreboard-retry-ink: #FFE08A`, `--compact-bar-text: #F6F4F2`, and hero connection-badge colors. | Light mode previously flipped hero inks dark against `#7A1A2E` (`1.10:1` to `1.83:1`), and dark-mode hero accents (divider, slash, retry, error title) were below AA. |
| State badge, delta & muted contrast | Switched `--event-token-*`, `--conn-*` text/dot tokens, `.latest__delta--*`, and `.delivery__delta--*` to `*-ink` tokens. Darkened light `--p-ink-muted` from `#6B6B76` to `#5A5A64`. | Base `--success`/`--warning`/`--danger` failed normal-text AA on tint and ledger surfaces (`3.60:1` to `4.49:1`); light `#6B6B76` on `#E8E8EC` was `4.31:1`. |
| `.skeleton` shimmer | Added `--skeleton-highlight` (`#323238` dark, `#F6F6F8` light) as the middle gradient stop. | Both outer stops (`--skeleton-bg`) and the middle stop previously resolved to `--surface-mid`, flattening the shimmer. |
| `.live-feed` selector | Restored `.live-feed { min-width: 0; }`. | Still rendered by `BallFeed.tsx:280`. |
| `.scoreboard__metrics` wrapping | Added `flex-wrap: wrap;` on `.scoreboard__metrics`. | `.scoreboard` sets `overflow: hidden;` (line 579); wrapping prevents horizontal clipping on narrow screens. |
| Raw hexes in component rules | Added `--nav-signal-color` (`var(--brand)` dark, `var(--brand-ball)` light) for `.nav-signal`; replaced `#6ee7a8` in `.compact-score-bar` with `var(--conn-hero-connected-dot)`. | Eliminates raw hexes `#8a1a30` and `#6ee7a8` inside component selectors. |
| `.btn:disabled` cascade | Removed the overlapping, lower-order `.btn:disabled` rule from `src/styles/ai.css`. | `styles.css` owns `.btn:disabled`; `auth.css` retains its intentionally scoped `.auth-actions .btn:disabled` (`opacity: 0.65; cursor: not-allowed;`). |
| Em dashes | Replaced 16 em dashes in `styles.css` and 31 in `NORMALIZATION_LOG.md` with `-`. | Aligns with `copy.test.tsx`. |

### Radii changes vs `HEAD`

| Selector | `HEAD` | Current | Token |
|---|---|---|---|
| `.btn` | `5px` (base button rule) | `4px` | `var(--p-radius-xs)` |
| `.scoreboard__skeleton` | `4px` | `6px` | `var(--p-radius-sm)` |
| `.event-token` | `5px` | `4px` | `var(--p-radius-xs)` |
| `.compact-score-bar` | `10px` | `8px` | `var(--p-radius-md)` |

*(Previous log revisions falsely stated `.btn` kept `5px` and omitted the other three radius shifts.)*

---

## 3. Verified WCAG 2.1 Contrast Ratios

Computed directly from resolved hex values in `packages/web/src/styles.css` (normal text AA >= `4.50:1`, large text / UI >= `3.00:1`).

### Dark Mode

| Pair | Tokens & Hex | Ratio | Normal AA | Large / UI AA |
|---|---|---|---|---|
| Primary ink on canvas | `--ink-primary` (`#F6F4F2`) on `--canvas` (`#101011`) | **17.33:1** | Pass | Pass |
| Secondary ink on surface | `--ink-secondary` (`#C4C4C8`) on `--surface` (`#19191B`) | **10.10:1** | Pass | Pass |
| Secondary ink on surface-mid | `--ink-secondary` (`#C4C4C8`) on `--surface-mid` (`#202023`) | **9.35:1** | Pass | Pass |
| Muted ink on canvas | `--ink-muted` (`#939398`) on `--canvas` (`#101011`) | **6.22:1** | Pass | Pass |
| Muted ink on surface | `--ink-muted` (`#939398`) on `--surface` (`#19191B`) | **5.74:1** | Pass | Pass |
| Muted ink on surface-mid | `--ink-muted` (`#939398`) on `--surface-mid` (`#202023`) | **5.31:1** | Pass | Pass |
| Focus ring on surface | `--focus-ring` (`#F05469`) on `--surface` (`#19191B`) | **5.16:1** | Pass | Pass |
| Focus ring on surface-mid | `--focus-ring` (`#F05469`) on `--surface-mid` (`#202023`) | **4.78:1** | Pass | Pass |
| White on brand | `--on-accent-solid` (`#FFFFFF`) on `--brand` (`#C52D48`) | **5.46:1** | Pass | Pass |
| White on brand-hover | `--on-accent-solid` (`#FFFFFF`) on `--brand-hover` (`#a8233c`) | **7.07:1** | Pass | Pass |
| Success ink on success-bg | `--success-ink` (`#6ee7a8`) on `--success-bg` (`#1a3a2d`) | **8.10:1** | Pass | Pass |
| Warning ink on warning-bg | `--warning-ink` (`#f0c060`) on `--warning-bg` (`#3d3018`) | **7.60:1** | Pass | Pass |
| Danger ink on danger-bg | `--danger-ink` (`#f0a0a4`) on `--danger-bg` (`#3d1c1f`) | **7.42:1** | Pass | Pass |
| Success ink on surface-mid | `--success-ink` (`#6ee7a8`) on `--surface-mid` (`#202023`) | **10.57:1** | Pass | Pass |
| Danger ink on surface-mid | `--danger-ink` (`#f0a0a4`) on `--surface-mid` (`#202023`) | **7.95:1** | Pass | Pass |
| Hero text on scoreboard | `--scoreboard-text` (`#F6F4F2`) on `--scoreboard-bg` (`#8D2037`) | **7.99:1** | Pass | Pass |
| Hero muted on scoreboard | `--scoreboard-muted` (`#EADDE0`) on `--scoreboard-bg` (`#8D2037`) | **6.65:1** | Pass | Pass |
| Hero slash on scoreboard | `--scoreboard-slash` (`#FFB8C6`) on `--scoreboard-bg` (`#8D2037`) | **5.40:1** | Pass | Pass |
| Hero error on scoreboard | `--scoreboard-error-ink` (`#FFD6DC`) on `--scoreboard-bg` (`#8D2037`) | **6.64:1** | Pass | Pass |
| Hero retry on scoreboard | `--scoreboard-retry-ink` (`#FFE08A`) on `--scoreboard-bg` (`#8D2037`) | **6.80:1** | Pass | Pass |
| Hero conn dot on scoreboard | `--conn-hero-connected-dot` (`#6ee7a8`) on `--scoreboard-bg` (`#8D2037`) | **5.70:1** | Pass | Pass |
| Nav signal dot on surface (non-text) | `--nav-signal-color` (`#C52D48`) on `--surface` (`#19191B`) | **3.21:1** | N/A (7px dot) | Pass (UI >= 3:1) |

### Light Mode

| Pair | Tokens & Hex | Ratio | Normal AA | Large / UI AA |
|---|---|---|---|---|
| Primary ink on canvas | `--ink-primary` (`#141416`) on `--canvas` (`#F0F0F2`) | **16.17:1** | Pass | Pass |
| Secondary ink on surface | `--ink-secondary` (`#52525B`) on `--surface` (`#FFFFFF`) | **7.73:1** | Pass | Pass |
| Secondary ink on surface-mid | `--ink-secondary` (`#52525B`) on `--surface-mid` (`#E8E8EC`) | **6.33:1** | Pass | Pass |
| Muted ink on canvas | `--ink-muted` (`#5A5A64`) on `--canvas` (`#F0F0F2`) | **5.99:1** | Pass | Pass |
| Muted ink on surface | `--ink-muted` (`#5A5A64`) on `--surface` (`#FFFFFF`) | **6.82:1** | Pass | Pass |
| Muted ink on surface-mid | `--ink-muted` (`#5A5A64`) on `--surface-mid` (`#E8E8EC`) | **5.58:1** | Pass | Pass |
| Focus ring on surface | `--focus-ring` (`#b42333`) on `--surface` (`#FFFFFF`) | **6.50:1** | Pass | Pass |
| Focus ring on surface-mid | `--focus-ring` (`#b42333`) on `--surface-mid` (`#E8E8EC`) | **5.32:1** | Pass | Pass |
| White on brand | `--on-accent-solid` (`#FFFFFF`) on `--brand` (`#C52D48`) | **5.46:1** | Pass | Pass |
| White on brand-hover | `--on-accent-solid` (`#FFFFFF`) on `--brand-hover` (`#a8233c`) | **7.07:1** | Pass | Pass |
| Success ink on success-bg | `--success-ink` (`#145530`) on `--success-bg` (`#d6f0e3`) | **7.35:1** | Pass | Pass |
| Warning ink on warning-bg | `--warning-ink` (`#5c3d08`) on `--warning-bg` (`#fdf3db`) | **8.95:1** | Pass | Pass |
| Danger ink on danger-bg | `--danger-ink` (`#8b141c`) on `--danger-bg` (`#fde8ea`) | **8.09:1** | Pass | Pass |
| Success ink on surface-mid | `--success-ink` (`#145530`) on `--surface-mid` (`#E8E8EC`) | **7.25:1** | Pass | Pass |
| Danger ink on surface-mid | `--danger-ink` (`#8b141c`) on `--surface-mid` (`#E8E8EC`) | **7.76:1** | Pass | Pass |
| Hero text on scoreboard | `--scoreboard-text` (`#F6F4F2`) on `--scoreboard-bg` (`#7A1A2E`) | **9.50:1** | Pass | Pass |
| Hero muted on scoreboard | `--scoreboard-muted` (`#EADDE0`) on `--scoreboard-bg` (`#7A1A2E`) | **7.90:1** | Pass | Pass |
| Hero slash on scoreboard | `--scoreboard-slash` (`#FFB8C6`) on `--scoreboard-bg` (`#7A1A2E`) | **6.41:1** | Pass | Pass |
| Hero error on scoreboard | `--scoreboard-error-ink` (`#FFD6DC`) on `--scoreboard-bg` (`#7A1A2E`) | **7.89:1** | Pass | Pass |
| Hero retry on scoreboard | `--scoreboard-retry-ink` (`#FFE08A`) on `--scoreboard-bg` (`#7A1A2E`) | **8.08:1** | Pass | Pass |
| Hero conn dot on scoreboard | `--conn-hero-connected-dot` (`#6ee7a8`) on `--scoreboard-bg` (`#7A1A2E`) | **6.78:1** | Pass | Pass |
| Nav signal dot on surface | `--nav-signal-color` (`#7A1A2E`) on `--surface` (`#FFFFFF`) | **10.42:1** | Pass | Pass |

---

## 4. 3-Layer Token Architecture

- **L1 Primitives (`--p-*`)**: Locked dark and light values.
- **L2 Semantics**: Theme-mapped meaning tokens (`--canvas`, `--surface`, `--surface-mid`, `--surface-raised`, `--border`, `--border-strong`, `--ink-primary`, `--ink-secondary`, `--ink-muted`, `--brand*`, `--success*`, `--warning*`, `--danger*`, `--focus-ring`, `--focus`).
- **Compatibility Aliases (temporary, cycle-free)**: Legacy names kept so `src/styles/*.css` and SVG logo consumers stay resolved until migrated: `--bg-subtle`, `--border-subtle`, `--accent-emerald-tint/border/ink`, `--accent-crimson-tint/border/ink`, `--bg`, `--paper`, `--wash`, `--hover`, `--line`, `--ink`, `--soft`, `--muted`, `--amber*`, `--rose*`, `--green*`, `--brand-mark`.
- **L3 Component Tokens**: Surface-specific overrides (`--scoreboard-*`, `--compact-bar-*`, `--nav-signal-color`, `--event-token-*`, `--conn-*`, `--skeleton-bg`, `--skeleton-highlight`, `--btn-disabled-bg`).

---

## 5. Module CSS Verification (Verified Against Source)

Every token below is confirmed defined in `src/styles.css` with zero cycles in both themes.

| File | Count | Exact `var(--...)` tokens used | All resolved? |
|---|---:|---|---|
| `ai.css` | 28 | `--accent-crimson-border`, `--accent-crimson-ink`, `--accent-crimson-tint`, `--accent-emerald-border`, `--accent-emerald-ink`, `--accent-emerald-tint`, `--amber`, `--amber-bg`, `--bg-subtle`, `--border-strong`, `--border-subtle`, `--focus`, `--green`, `--green-bg`, `--hover`, `--ink`, `--ink-primary`, `--ink-secondary`, `--input-invalid-bg`, `--line`, `--paper`, `--radius-card`, `--radius-pill`, `--radius-sm`, `--rose`, `--rose-bg`, `--soft`, `--wash` | Yes |
| `auth.css` | 23 | `--accent-crimson-border`, `--accent-crimson-ink`, `--accent-crimson-tint`, `--accent-emerald-border`, `--accent-emerald-ink`, `--accent-emerald-tint`, `--bg-subtle`, `--border-subtle`, `--focus`, `--focus-ring`, `--green`, `--green-bg`, `--ink`, `--ink-muted`, `--ink-primary`, `--ink-secondary`, `--line`, `--paper`, `--radius-pill`, `--radius-sm`, `--rose`, `--soft`, `--wash` | Yes |
| `chat.css` | 19 | `--amber`, `--amber-bg`, `--amber-border`, `--focus`, `--font-display`, `--green`, `--green-bg`, `--green-border`, `--ink`, `--input-invalid-bg`, `--line`, `--muted`, `--paper`, `--radius-card`, `--rose`, `--rose-bg`, `--rose-border`, `--soft`, `--wash` | Yes |
| `predictions.css` | 18 | `--amber`, `--amber-bg`, `--bg`, `--focus`, `--font-display`, `--font-ui`, `--green`, `--green-bg`, `--green-border`, `--hover`, `--ink`, `--line`, `--paper`, `--radius-card`, `--rose`, `--rose-bg`, `--soft`, `--wash` | Yes |

`LiveSurface.tsx` and `DemoSurface.tsx` additionally consume `--brand-mark` (resolved to `var(--surface)` in both themes).

---

## 6. Remaining Open Work (Outside Pass 1)

1. **Pass 3 desktop layout (`B06` vs Redline)**: Resolve whether desktop >= `768px` uses side-by-side scoreboard/feed (`B06`) or stacked hero with `1fr` + `210px` sidebar (Redline).
2. **`D08` (`DLOG-015`) owner confirmation**: Registry records Tier 1 symmetric adjacent scoring (`10` exact / `3` adjacent / `0` else), though stale lines in `ROUND_2_DECISION_REGISTRY.md` still call it open and Tier 2 owner confirmation is pending.
3. **`P03` target-over rule**: Verify `getNextTargetOver(0)` behavior before ball `0.1` once `P03` is settled.
4. **`D09` unfinished-over settlement UI**: Registry resolved (only never-started overs are void); settlement reveal UI is pending Pass 5.
5. **Pass 4+ prediction lock countdown / waiting / points feedback**: Gated on authoritative server deadline and backend contracts.
6. **Module CSS token cleanup**: Migrate legacy Pavilion tokens in `ai.css`, `auth.css`, `chat.css`, and `predictions.css` to direct L2 names when convenient (aliases currently handle compatibility cleanly).
7. **Font loading**: Production typography recommendation (Barlow Condensed + Inter) is out of Pass 1 scope.
8. **Event SVG illustrations**: Out of Pass 1 scope.

*End of Normalization Log - Pass 1 verified.*
