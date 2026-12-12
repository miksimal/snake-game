# Modern Angular, using Snake Arena as the example

This app was migrated from framework-free ES modules to Angular v22. The migration deliberately keeps the original game behavior, but reorganizes the code around current Angular ideas: standalone components, zoneless change detection, signals, Signal Forms, `resource()`, modern template control flow, and clean boundaries around browser APIs.

Use this as a reading guide, not as documentation to memorize. The fastest path is:

1. Run `npm start` and play one round.
2. Read the data-flow diagram below.
3. Follow the numbered tour in the same order as execution.
4. Try the exercises at the end.

## 1. The shape of the migration

| Original file          | Angular replacement                                      | Why it changed                                                         |
| ---------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------- |
| `main.js`              | `src/app/app.ts`, `app.html`, `app.css`                  | DOM wiring becomes declarative templates and component state           |
| `game.js`              | `src/app/core/game.ts`                                   | Still pure TypeScript; Angular should not own game rules               |
| `net.js`               | `src/app/core/arena.ts` + `arena.service.ts`             | Networking stays callback-based; Angular service exposes it as signals |
| `render.js`            | `src/app/board/game-board.ts` + lazy `three-renderer.ts` | Angular owns the `<canvas>` elements; three.js owns their contents     |
| `party.js`, `emoji.js` | `src/app/board/party.ts`, `emoji.ts`                     | Renderer helpers, still independent of Angular                         |
| `share.js`             | `src/app/invite/*`                                       | Small component around a native `<dialog>`                             |
| `words.js`             | `src/app/core/words.ts`                                  | Pure presentation text helpers                                         |
| `swipe.js`             | `src/app/core/swipe.ts` + component host listeners       | Touch geometry stays pure; event subscription becomes declarative      |
| `index.html`           | `src/index.html` + components                            | Only metadata stays in the HTML entry point                            |
| `test.mjs`             | `src/app/core/*.spec.ts`                                 | Node smoke test becomes Vitest unit tests                              |

The important design rule is that Angular is a shell around the domain, not the domain itself. `game.ts`, `arena.ts`, `swipe.ts` and `words.ts` have no Angular imports. You can test them in isolation and reuse them in another UI framework. Angular-specific translation happens in services and components.

## 2. One-screen data flow

```text
Supabase Presence/Broadcast
        │
        ▼ callbacks
core/arena.ts  ── host simulation in core/game.ts
        │ onState / onStatus
        ▼ Angular boundary
ArenaService writable signals ──► readonly state() / status() / name()
        │
        ├─► App computed liveRows()
        │       └── <app-score-list [rows]>
        │
        └─► <app-game-board [state]>
                ├── computed banner() / clock() ──► template
                ├── effect(events) ──► transient feed signal
                └── afterRenderEffect ──► lazy three.js renderer

Keyboard/swipe in GameBoard
        │ (steer) output
        ▼
ArenaService.turn(dir) ──► host simulation or Broadcast to host
```

This is the central mental model: **signals are the handoff point between pushy external systems and Angular's UI**.

Supabase does not know about components. The renderer does not know about signals. The components do not know how host election works. Each boundary is small enough to explain.

## 3. Bootstrapping without NgModules

Open `src/main.ts`:

```ts
bootstrapApplication(App, appConfig);
```

There is no `AppModule`. Angular has standalone components by default, so the root component is bootstrapped directly.

`src/app/app.config.ts` contains application-wide providers. This app only needs Angular's browser error listeners. It does not need a router because there is one screen, and it does not need zone.js because current Angular uses zoneless change detection by default.

### What zoneless means

In old Angular, zone.js patched browser APIs so almost any event or timer could trigger a full application change-detection pass.

Here the important state is held in signals. When a signal changes, Angular knows which template bindings and computed values depend on it. There is no magical global re-render caused by every `setTimeout`, pointer event, websocket message or animation frame.

This is especially important in a game: the renderer runs a `requestAnimationFrame` loop 60 times per second. That loop is deliberately outside Angular. It does not make Angular re-render the page each frame.

## 4. Signals: writable state, readonly state and computed values

`src/app/core/arena.service.ts` is the clearest example:

```ts
private readonly stateWritable = signal<GameState | null>(null);
readonly state = this.stateWritable.asReadonly();
```

The service can write to the private signal. Consumers receive a readonly signal, so only the service decides when arena state changes. This replaces ad-hoc mutable globals and event listeners from the original implementation.

A signal is read by calling it:

```ts
this.state();
```

`src/app/app.ts` derives scoreboard rows with `computed`:

```ts
readonly liveRows = computed<ScoreListRow[]>(() => {
  const cur = this.arena.state();
  if (!cur) return [];
  return [...cur.snakes]
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((snake) => ({ ... }));
});
```

Important distinction:

- `signal` stores a value.
- `computed` derives a value and caches it until a dependency changes.
- `effect` performs an action in response to changes.

A common beginner mistake is using `effect` to calculate state. Prefer `computed` for derived state. Use `effect` only when the change must reach the outside world: logging, storage, timers, canvas, network or another browser API.

## 5. Components as state boundaries

### Root shell: `src/app/app.ts`

The root component coordinates services and child components. It does not implement gameplay itself.

Notice that dependencies use `inject` rather than constructor parameters:

```ts
protected readonly arena = inject(ArenaService);
private readonly leaderboard = inject(LeaderboardService);
```

Both styles are valid Angular. Field-based `inject` is compact and works naturally with signal inputs, forms and resources.

### Board: `src/app/board/game-board.ts`

`GameBoard` is the most interesting component because it has three kinds of work:

1. **Declarative UI** in `game-board.html`: feed, clock, banner, hint.
2. **User input** through keyboard and pointer events.
3. **Imperative rendering** through three.js.

Those concerns are separated rather than mixed into one lifecycle method.

### Score list: `src/app/scoreboard/score-list.ts`

This is a presentational component. It receives a title and rows, and renders them:

```ts
readonly title = input.required<string>();
readonly rows = input.required<ScoreListRow[]>();
```

There is no service injection and no networking. That makes it easy to test and reuse. In the original app, rendering code reached directly into `#live` and `#best`; Angular turns that relationship around: the parent binds data downward, and the child owns only presentation.

## 6. Signal inputs and outputs

The old `@Input()` and `@Output()` decorators are replaced by signal APIs:

```ts
readonly state = input.required<GameState | null>();
readonly steer = output<Direction>();
```

In `src/app/app.html`:

```html
<app-game-board
  [state]="arena.state()"
  [myId]="arena.id"
  [myName]="arena.name()"
  (steer)="arena.turn($event)"
/>
```

`[state]="arena.state()"` reads the arena signal and passes the current value downward. `(steer)` listens upward. This parent-to-child / child-to-parent split is one of the oldest Angular ideas, but the signal API makes the values explicitly reactive.

`input.required` means the template must provide a value; Angular reports a clear error if it does not.

## 7. Modern template control flow

Templates use built-in control-flow blocks rather than structural directive microsyntax.

In `src/app/app.html`:

```html
@if (queuePosition(); as queue) {
<p id="queue">
  <strong>🐍 The snake pit is full! You're #{{ queue }} in the slither queue</strong>
  ...
</p>
}
```

In `src/app/scoreboard/score-list.html`:

```html
@for (row of rows(); track $index) {
<li [class.me]="row.me" [class.out]="row.out">
  <span [style.color]="row.color ?? null">{{ row.label }}</span>
  <span>{{ row.value }}</span>
</li>
}
```

Two things are worth mastering:

- `@if` keeps null checks local and readable. `as status` creates a narrowed local variable.
- `track` tells Angular how to preserve DOM rows when the list changes. These five-row scoreboards use `track $index`, which is simple and adequate here; a larger or identity-rich list should track a stable row id instead.

## 8. Signal Forms: the name field

Angular v22 includes the new Signal Forms API. The migration uses it for the player name in `src/app/app.ts`:

```ts
interface NameModel {
  name: string;
}

private readonly nameModel = signal<NameModel>({ name: this.arena.name() });

readonly nameForm = form(this.nameModel, (schemaPath) => {
  required(schemaPath.name);
  maxLength(schemaPath.name, 14);
});
```

The input in `app.html` binds with `[formField]`:

```html
<input
  id="name"
  autocomplete="nickname"
  enterkeyhint="done"
  [formField]="nameForm.name"
  (change)="commitName()"
/>
```

The form's value is signal-backed:

```ts
const next = this.nameForm.name().value().trim().slice(0, 14) || this.arena.fallbackName;
```

Read this as:

1. `nameForm.name()` selects the field.
2. `.value()` reads that field's value signal.
3. The committed value goes into `ArenaService.rename(next)`.

This app only needs one input, so a form library may look like overkill. That is exactly why it is useful as a learning example: the moving parts are visible without a large form getting in the way.

The schema uses Angular's validators. Do not also write a raw `maxlength` attribute on an input using `[formField]`; Angular manages field state for you and reports template error `NG8022` if both compete.

## 9. `resource()` for asynchronous reads

`src/app/core/leaderboard.service.ts` uses a resource for the all-time leaderboard:

```ts
readonly best = resource({
  defaultValue: [] as ScoreRow[],
  loader: async () => {
    const { data, error } = await supabase
      .from('snake_scores')
      .select('name, score')
      .order('score', { ascending: false })
      .limit(5);
    ...
  },
});
```

A resource represents an asynchronous value. It has reactive state such as its current value, loading state and error state, plus a `reload()` method.

This app does not need a request object because the query is always "top five". Reload triggers are explicit:

- once when the service is created,
- every 15 seconds,
- after successfully saving a score.

The template in `app.html` can therefore stay simple:

```html
[rows]="bestRows()"
```

`bestRows` is a normal `computed` over `leaderboard.best.value()`. This is a good pattern: let the resource own the asynchronous fetch, then use plain computed values to shape the result for UI.

## 10. Effects for event streams, not derived state

The game simulation treats events as transient: they exist only for the tick in which they occurred. The UI wants each crash or treat message to remain visible for 3.5 seconds.

That mismatch is solved in `GameBoard` with an `effect`:

```ts
effect(() => {
  const cur = this.state();
  if (!cur) return;
  cur.events.forEach((event, index) => {
    ...
    this.feedWritable.update((items) => [
      { key, text },
      ...items,
    ].slice(0, 3));
    setTimeout(() => this.feedWritable.update(...), 3500);
  });
});
```

This is an appropriate effect because it bridges from state into time-based browser behavior. It is not used to calculate the banner or clock; those are pure derived values and therefore use `computed`.

Exercise: try rewriting the feed as a `computed`. You will quickly see why it is the wrong tool: the feed must accumulate and expire messages, not merely derive the current tick.

## 11. `afterRenderEffect` and imperative canvas rendering

Angular owns these two elements in `game-board.html`:

```html
<canvas #board id="board" aria-label="Snake arena"></canvas> <canvas #labels id="labels"></canvas>
```

The component obtains them with signal queries:

```ts
private readonly boardCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('board');
```

Then `afterRenderEffect` sends each new game state to the renderer:

```ts
afterRenderEffect({
  write: () => {
    const cur = this.state();
    if (cur) void this.loadRenderer().then((renderer) => renderer.update(cur));
  },
});
```

Why not use a normal lifecycle hook? The renderer must run after Angular has created and updated the DOM. `afterRenderEffect` is the modern signal-aware integration point for imperative browser APIs.

The important rule is ownership:

- Angular owns element creation, removal, attributes and layout.
- three.js owns WebGL drawing inside the canvas.
- The label canvas is owned by its 2D drawing code.

Do not mix those responsibilities. If Angular starts mutating canvas internals, or the renderer starts editing template DOM, debugging becomes difficult.

## 12. Lazy-loading a heavy imperative dependency

`three-renderer.ts` imports three.js, which is large. The component loads it dynamically:

```ts
this.rendererPromise ??= import('./three-renderer').then(({ createRenderer }) => {
  const renderer = createRenderer(...);
  this.renderer = renderer;
  return renderer;
});
```

The production build therefore creates a separate lazy chunk for the renderer. Angular can paint the shell, form and leaderboard before downloading the 3D code. When the first authoritative game state arrives, the renderer chunk loads and starts drawing.

The same technique is used for `qrcode` in `InviteDialog`:

```ts
const { default: QRCode } = await import('qrcode');
```

The QR library is only needed when the invite dialog opens. Lazy loading is not only for routes; it also works for expensive imperative libraries.

## 13. Host listeners replace global event wiring

The original app manually registered document-level listeners. `GameBoard` declares them in its component metadata:

```ts
host: {
  '(document:keydown)': 'onKeydown($event)',
  '(document:pointerdown)': 'onPointerDown($event)',
  '(document:pointermove)': 'onPointerMove($event)',
  '(document:pointerup)': 'onPointerUp($event)',
  '(document:pointercancel)': 'onPointerUp($event)',
}
```

This keeps subscription and cleanup attached to the component lifecycle. The methods still delegate the direction geometry to pure `core/swipe.ts`, so the useful logic remains unit-testable without Angular.

Notice the keyboard guard:

```ts
if (event.target instanceof HTMLInputElement) return;
```

Without it, typing a name containing `w`, `a`, `s` or `d` would steer the snake.

## 14. Services as integration layers

`ArenaService` does not implement Presence itself. `core/arena.ts` remains callback-based because Supabase channels are callback-based. The service translates those callbacks into signals:

```ts
joinArena({
  room,
  id: this.id,
  name,
  onState: (state, practice) => this.receiveState(state, practice),
  onStatus: (status) => this.statusWritable.set(status),
});
```

This is a pattern worth reusing whenever a library is not signal-native:

1. Keep the library-facing adapter small.
2. Convert events into signal writes at the boundary.
3. Expose readonly signals to components.
4. Keep commands (`turn`, `rename`) as methods.

`receiveState` uses `structuredClone` because the host simulation mutates one game object in place. Components and the renderer receive snapshots instead. That separation prevents confusing behavior where a template is displaying an object while the next simulation tick is already mutating it.

## 15. RxJS is present, but not the center of this app

Angular projects historically use RxJS heavily. Modern Angular still supports it, and the package remains a dependency, but this particular app does not need streams in components.

Why not?

- Signals are a better fit for synchronous current-state UI.
- Supabase Presence/Broadcast is callback-based and immediately becomes signal state.
- The leaderboard is a single asynchronous read/reload workflow, which `resource()` models directly.

Do not add RxJS merely because it is traditional. Add it when you need real stream composition: cancellation races, complex event merging, debouncing, retry policy or incremental websocket transformations. This game has surprisingly little of that once state ownership is clear.

## 16. Style encapsulation

There are three levels of CSS:

- `src/styles.css`: global reset, dark background, font and touch behavior.
- `app.css`: root layout, sidebar panels and name form.
- component CSS files: board overlay, invite dialog and score list.

Angular scopes component styles to the component. For example, `#banner` in `game-board.css` cannot accidentally style an element in another component.

`game-board.css` uses `:host`:

```css
:host {
  display: block;
  position: fixed;
  inset: 0;
}
```

`:host` selects the custom element itself (`<app-game-board>`), not an element inside its template. This is an important mental shift from plain HTML/CSS.

## 17. TypeScript strictness is part of the architecture

The migration uses strict TypeScript. A few deliberate type choices matter:

```ts
export type Direction = 0 | 1 | 2 | 3;
export type Phase = 'countdown' | 'playing' | 'over';
export type TreatKind = 'donut' | 'chilli' | 'ghost';
```

These union types make invalid states unrepresentable at compile time. A direction cannot accidentally become `7`, and a phase cannot become the misspelled string `'playingg'`.

`input.required<GameState | null>` is explicit about startup: there may be no state yet. Templates then use `@if` and optional chaining rather than pretending the state always exists.

## 18. Testing without a browser

`src/app/core/game.spec.ts` is a direct port of the original smoke test. It simulates thousands of ticks and checks invariants:

- rounds advance,
- late joiners enter the next round,
- crown ownership stays consistent,
- coordinates remain on the board,
- opposite-direction turns are rejected,
- every treat type can occur.

`src/app/core/swipe.spec.ts` tests the swipe geometry.

These tests intentionally avoid TestBed. Angular-specific setup would make them slower and no more useful, because the code under test is framework-independent. That is a benefit of the architecture, not an accident.

Run:

```sh
npm test
```

The Angular CLI v22 setup uses Vitest and jsdom.

## 19. What was deliberately not used

### No router

There is one screen. Adding Angular Router would create ceremony without teaching much. A route would become useful if the app gained separate pages such as `/rooms/:id/spectate`.

### No NgRx or global store

The state graph is small: one arena service, one leaderboard resource and a handful of component-local signals. A store would obscure ownership rather than clarify it.

### No SSR

Server-side rendering is possible in Angular, but this app's meaningful first paint depends on browser APIs, realtime presence and WebGL. A static build hosted on Vercel is the right deployment shape here.

### No virtual scrolling or advanced change-detection tricks

The lists contain at most five rows. Simple rendering is the fastest and clearest option.

Knowing what not to add is part of mastering a framework.

## 20. Small exercises

These are ordered from easiest to hardest. Each one teaches a different Angular concept without requiring a redesign.

1. **Show name validation.** In `app.html`, display a message while the name field is empty. Inspect `nameForm.name()` in DevTools and use the field state rather than adding manual DOM validation.
2. **Add a spectator label.** In `app.ts`, write a `computed` that returns whether the local player currently has a snake in `arena.state().snakes`, then display it with `@if` in the shell.
3. **Change the hint timeout behavior.** Replace the boolean `hintHidden` with state that can show the hint again after a round ends. Notice whether you need `signal` or `computed`.
4. **Track rows by stable identity.** Add an `id` field to `ScoreListRow` and use it in `@for track` instead of the label. Why is that better if two players have the same display name?
5. **Write a pure unit test.** Change `core/words.ts` so the treat message behavior is configurable, then test it in Vitest without touching Angular.
6. **Make the renderer pause when hidden.** Use `document.visibilityState` in the renderer owner and think carefully about which layer should own that behavior: Angular component, renderer or networking layer.
7. **Add a second screen.** Introduce the router only after you understand the current one-screen data flow. Compare how much boilerplate it adds with how much value it provides.

## 21. The shortest possible mental summary

- Components declare UI.
- Services own integration with outside systems.
- Signals store current state.
- Computed values derive UI state.
- Effects cross into time, storage, network or imperative APIs.
- Signal inputs flow data down; outputs flow events up.
- Pure TypeScript holds game rules and testable behavior.
- Angular does not need to wrap everything; it needs clear boundaries around everything.

If you understand those seven sentences while reading this repository, you understand the architecture.
