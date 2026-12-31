# Context

The working directory currently contains only the Vietnamese product/business specification for a Chinese character handwriting practice app and no Flutter project yet. The user approved implementing the proposed stack and asked for careful UI work, strong backend/domain logic, and an architecture that can evolve beyond the offline P0 release.

The outcome is a production-shaped Flutter P0 application that runs locally/offline, supports stylus and mouse handwriting, preserves immutable lesson versions, persists attempts safely, and leaves clear extension seams for sync, script switching, content tooling, and handwriting assessment. The specification remains the source of truth, with P0 implemented before P1/P2 features.

# Recommended approach

## 1. Bootstrap the application and engineering foundations

Create a Flutter application in `D:\chinese_learning_app` using Dart with a feature-first, layered architecture:

- `lib/core/`: app theme, routing, error/result types, IDs/clock abstractions, logging, storage contracts.
- `lib/features/lessons/`: lesson catalog and lesson loading.
- `lib/features/practice/`: practice screen, canvas, guide animation, pointer input, commands, controller/state.
- `lib/features/attempts/`: attempt lifecycle, persistence orchestration, progress calculation, summaries.
- `lib/features/audio/`: cancellable audio playback abstraction.
- `lib/features/summary/`: summary and result/read-only flows.
- `lib/data/`: Drift database, generated adapters, JSON asset data source, repositories.
- `assets/lessons/`, `assets/stroke_templates/`, `assets/audio/`, `assets/images/`.
- `test/` and `integration_test/` grouped by domain and acceptance criteria.

Use Riverpod for dependency injection and state orchestration, Drift/SQLite for local persistence, `CustomPainter` plus Flutter pointer events for ink and guide rendering, and an audio package behind an application-owned interface. Keep Flutter widgets unaware of SQL and keep domain rules independent of Flutter so the future sync/backend implementation can reuse them.

Add strict analysis/linting, deterministic IDs, testable clock/UUID providers, and a repository/service boundary from the first commit. Do not introduce a server in P0; define repository interfaces so a remote implementation can be added later without changing screens.

## 2. Establish the versioned content contract

Implement immutable, validated content models for `LessonVersion`, `Item`, `CharacterSlot`, and `StrokeTemplate`, matching A4. Store the sample lesson containing `是`, `不`, `对不起`, and `打扰一下` as versioned JSON assets, using placeholder/local assets only where licensed content is not available.

Add a content validator/fixture checker that rejects:

- missing lesson items or character slots;
- duplicate lesson/version/item ordering keys;
- slot glyph/template mismatches;
- invalid or empty stroke order;
- points outside the template viewBox;
- invalid audio/image references;
- pinyin or meaning fields missing where required.

Load content through a repository that selects a fixed lesson version for an attempt. Never mutate bundled content when writing learner ink. Preserve the contract for future content packages and a possible authoring/preview tool.

## 3. Implement the domain/application logic first

Create immutable domain models for attempts, cells, ink strokes, stroke points, settings, progress, summaries, and save status. Implement application services corresponding to the specification API:

- `openLesson(lessonId, resumeOrNew)`;
- `appendStroke(attemptId, cellKey, strokeId, points)` with validation and idempotency;
- `undoLast(attemptId, itemId)`;
- `clearInk(attemptId, scope, itemId, confirmedRevision)`;
- `navigateTo(attemptId, itemId, trigger)`;
- `getSummary(attemptId)`;
- `finishAttempt(attemptId, revision, allowEarly)`.

Enforce these invariants centrally:

- only active attempts accept edits;
- lesson/version is immutable for an attempt;
- a cell is identified by attempt, item, position, script, kind, and copy index;
- a stroke is committed only on pointer-up and must have at least two distinct normalized points;
- points are normalized to 0..1 and clipped at the cell boundary;
- duplicate stroke IDs with identical payloads are idempotent, conflicting payloads are rejected;
- progress is derived from existing ink, never maintained as a separately mutable counter;
- undo removes the greatest surviving sequence within the item regardless of cell;
- clear operations reset the requested scope and require revision confirmation;
- completed/ended-early attempts are read-only;
- retry creates a new attempt and leaves the old result unchanged.

Represent operations as explicit commands/results and map failures to user-safe error states. This leaves an extension point for a future event log/sync protocol without forcing event sourcing into P0.

## 4. Build reliable local persistence

Create Drift tables for lesson metadata/cache, attempts, cells, ink strokes, stroke points, and save metadata/revisions. Store normalized stroke points with relative time and optional pressure. Use transactions for compound operations, a monotonic revision per attempt, and a serialized write queue so an older write cannot overwrite a newer clear/undo.

Implement:

- atomic stroke append;
- transactional undo and clear;
- attempt resume by lesson/version;
- persisted current item/settings;
- save-state reporting (`saved`, `pending`, `failed`);
- retry after storage failure;
- migration scaffolding with schema versioning;
- no network dependency for opening bundled lessons or saved attempts.

Add a failure-injection storage test for AC08 and ensure an in-memory active session remains usable while persistence is failed, with navigation/exit warnings and completion blocked until the pending save succeeds.

## 5. Implement the handwriting canvas and guide engine

Build the writing surface as a reusable `PracticeCellCanvas` with explicit render layers in this order: grid, gray template, animated guide, black learner ink. Use `Listener`/pointer events and track pointer device kind, active pointer, pressure, cancellation, and cell-local coordinates.

Implement:

- pointer-down locks a stroke to its originating cell;
- stylus input takes priority and secondary touch points are ignored while stylus is active;
- movement renders immediate in-memory ink;
- pointer-up commits one stroke only if valid;
- cancel discards only the in-progress stroke;
- boundary clipping prevents ink crossing into adjacent cells;
- resize cancels in-progress ink and redraws committed normalized points without distortion;
- read-only mode prevents all edits;
- accessibility labels and large hit targets for controls.

Create a guide animation controller independent from ink input. It supports per-cell playback, 600 ms per stroke plus 150 ms gaps as initial tunable values, replay from the beginning, cancellation on hide/navigation/new playback, one active guide at a time, and no mutation of learner ink.

## 6. Build the P0 UI with a coherent learning-focused system

Use a calm, high-contrast, tablet-first visual system: warm neutral canvas background, ink-black primary text, muted template gray, accessible guide blue/green, and a single accent for progress/actions. Establish reusable tokens for spacing, radius, typography, focus/pressed states, and error/saved states. Keep controls visually quiet around the writing area and reserve the strongest emphasis for the current learning action.

Implement these screens and flows:

- lesson list: title, progress, save status, and Start/Continue/View result actions;
- practice: fixed top progress/actions, item header, optional image/meaning/audio, toolbar, responsive single-character or multi-character cell layout, and next-item action;
- summary: completed/in-progress/not-started groups with missing guide/free cells;
- result: immutable result, timestamp, missing items, read-only review, retry, and return.

Use responsive constraints so a phrase lays out as corresponding guide/free cells and wraps by cell groups without separating a free cell from its character. Keep page scrolling outside the writing surfaces and use guarded navigation while a stroke or save is in flight. Add confirmation dialogs for item clear and clear-all with item name/count context.

The requested `ui-ux-promax` skill is not present in the available skill registry for this session; therefore implement the same intent through the design system and interaction rules above rather than inventing or claiming a skill invocation.

## 7. Audio and failure handling

Define an `AudioPlayer` interface with cancellable playback and a request token/generation guard so late results cannot play after navigation. Implement Speak for the current item, optional auto-speak on button navigation, and per-cell guide audio/reference handling as the content contract allows. Surface missing/broken audio beside the control with retry; never let audio failure block handwriting.

Define user-visible states for invalid content, missing image, missing audio, failed save, stale revision, unavailable old lesson version, and read-only attempts. Keep Vietnamese UI copy as the default and preserve English meaning in lesson data.

## 8. Verification and acceptance

Add unit tests for content validation, normalized point/clipping logic, progress derivation, undo ordering, clear/revision conflicts, attempt lifecycle, idempotent stroke append, and read-only enforcement. Add widget tests for layer visibility, guide cancellation, cell layout, toolbar states, dialogs, and save/error indicators. Add integration tests for AC01–AC12, using a fake clock/audio/storage failure injector where device-specific input cannot be automated.

Run `dart format`, `flutter analyze`, all unit/widget tests, integration tests on an Android tablet/emulator, and a manual stylus pass covering AC01, AC02, AC04, AC05, and AC12. Verify both mouse fallback and stylus behavior. Do not claim completion until the app launches, the sample lesson can be started, strokes persist across restart, and a finished attempt is read-only.

# Critical files to create or modify

Because the repository is currently empty apart from the business specification, the initial implementation will create the Flutter project files and the following representative paths:

- `pubspec.yaml`, `analysis_options.yaml`, `lib/main.dart`
- `lib/core/...`
- `lib/data/content/...`, `lib/data/database/...`, `lib/data/repositories/...`
- `lib/features/lessons/...`
- `lib/features/practice/...`
- `lib/features/attempts/...`
- `lib/features/summary/...`
- `lib/features/audio/...`
- `assets/lessons/lesson-01/lesson.json`
- `assets/stroke_templates/*.json`
- `test/domain/...`, `test/data/...`, `test/features/...`
- `integration_test/p0_acceptance_test.dart`

Reuse the business rules and acceptance cases in `nghiep-vu-luyen-viet-chu-han.md` as the implementation and test checklist; no existing application code or utilities were found to reuse.

# Verification

1. Confirm Flutter/Dart SDK availability and target device/toolchain before project generation.
2. Generate and launch the Flutter app on the available target.
3. Run formatter, analyzer, unit tests, widget tests, and integration tests.
4. Manually exercise the stylus/mouse prototype and then the full P0 flow.
5. Simulate storage failure, stale revision, rapid navigation/audio changes, rotation/resize, touch-plus-stylus, and reopening offline.
6. Confirm AC01–AC12 results and report any device-specific limitation rather than masking it.
7. Keep P1/P2 explicitly out of the first implementation except for interfaces/schema fields needed for forward compatibility.
