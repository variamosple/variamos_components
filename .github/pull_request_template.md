## Mental model (Before → After)
- **Before:** <!-- What the component, hook, or provider did before this change -->
- **After:** <!-- What changes in public API, behavior, or accessibility now -->
- **Why / Decision:** <!-- Rationale and rejected alternatives in plain English -->

## Architecture & contract surface
- **Consumers affected:** <!-- VariaMosAdmin, VariaMosPLE, VariaMosLanguages, VariaMosLaboratory -->
- **Public exports / Types changed:** none <!-- list added, changed, or deprecated exports -->
- **Peer dependencies / React 18 & 19:** unchanged
- **Breaking change:** no <!-- if yes, update MIGRATION.md -->

## Risks, unverified surface & rollback
- **Risks / assumptions:** <!-- Impact on React 18 (CRA 5) vs React 19 (Vite) consumers -->
- **Not verified here:** <!-- What CI or local runs did not cover, and why -->
- **Rollback:** <!-- e.g. revert PR or publish patch release -->

## Human review focus (2–3 checks before merge)
1. <!-- Key API, session/notification lifecycle, or accessibility decision to validate -->
2. <!-- Backward compatibility check across all four VariaMos front ends -->

## Key changes
- `lib/...`: <!-- concise summary of the change (max 5–7 bullets) -->

## How to test
- Prerequisites: Node 26 (`.nvmrc` / `.mise.toml`)
1. `npm ci && npm run typecheck && npm run lint && npm run spell && npm run find-deadcode && npm test && npm run build && npm run check-package`
2. <!-- Specific render test, demo page check, or consumer verification -->

## Checklist
- [ ] `npm run typecheck` passes (library, demo app, and Vite config)
- [ ] `npm run lint` and `npm run spell` pass with zero warnings
- [ ] `npm run find-deadcode` passes
- [ ] `npm test` passes with coverage thresholds and axe accessibility checks
- [ ] `npm run build` and `npm run check-package` (pack + publint) pass
- [ ] `README.md` and `MIGRATION.md` updated if public behavior or exports changed
- [ ] No secrets or internal-only notebook references included (this package is published publicly on npm)
