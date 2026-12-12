import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ROUND_TICKS, TICK_MS, type Direction, type GameState } from '../core/game';
import { createSwipe } from '../core/swipe';
import { crashLine, SHOWS, treatLine } from '../core/words';
import type { GameRenderer } from './three-renderer';

interface FeedItem {
  key: string;
  text: string;
}

interface Banner {
  title: string;
  sub: string;
  quiet: boolean;
  win: boolean;
}

const KEYS: Record<string, Direction> = {
  ArrowUp: 0,
  ArrowRight: 1,
  ArrowDown: 2,
  ArrowLeft: 3,
  w: 0,
  d: 1,
  s: 2,
  a: 3,
};

@Component({
  selector: 'app-game-board',
  imports: [],
  templateUrl: './game-board.html',
  styleUrl: './game-board.css',
  host: {
    '(document:keydown)': 'onKeydown($event)',
    '(document:pointerdown)': 'onPointerDown($event)',
    '(document:pointermove)': 'onPointerMove($event)',
    '(document:pointerup)': 'onPointerUp($event)',
    '(document:pointercancel)': 'onPointerUp($event)',
    '(document:contextmenu)': 'onContextMenu($event)',
  },
})
export class GameBoard {
  readonly state = input.required<GameState | null>();
  readonly myId = input.required<string>();
  readonly myName = input.required<string>();
  readonly steer = output<Direction>();

  private readonly boardCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('board');
  private readonly labelCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('labels');
  private readonly destroyRef = inject(DestroyRef);
  private renderer: GameRenderer | null = null;
  private rendererPromise: Promise<GameRenderer> | null = null;
  private destroyed = false;

  private readonly feedWritable = signal<FeedItem[]>([]);
  readonly feed = this.feedWritable.asReadonly();
  readonly hintHidden = signal(false);

  readonly clock = computed(() => {
    const cur = this.state();
    return cur?.phase === 'playing' ? `${Math.ceil((cur.timer * TICK_MS) / 1000)}s` : '';
  });

  readonly banner = computed<Banner | null>(() => {
    const cur = this.state();
    if (!cur) return null;
    const me = cur.snakes.find((s) => s.id === this.myId());
    const seconds = Math.ceil((cur.timer * TICK_MS) / 1000);
    let title = '';
    let sub = '';
    let quiet = false;
    if (cur.phase === 'countdown') {
      title = String(seconds);
      sub = 'Last noodle standing wins';
    } else if (cur.phase === 'over') {
      title = !cur.winner
        ? 'Everybody bonked!'
        : cur.winner.id === this.myId()
          ? 'YOU ARE'
          : `${cur.winner.name} IS`;
      sub = cur.winner ? SHOWS[(cur.round ?? 0) % SHOWS.length] : 'No noodle survived';
    } else if (me?.alive && ROUND_TICKS - cur.timer < 8) {
      title = 'SSSLITHER!';
    } else if (!me?.alive) {
      title = me ? "You're out" : 'Round in progress';
      sub = "You're in the next one";
      quiet = true;
    }
    if (!title) return null;
    return { title, sub, quiet, win: cur.phase === 'over' && !!cur.winner };
  });

  private readonly swipe = createSwipe((dir) => this.send(dir));

  constructor() {
    // Events are transient in the simulation (one tick), but the UI keeps each message
    // visible for 3.5 seconds. This effect bridges that event stream into UI state.
    effect(() => {
      const cur = this.state();
      if (!cur) return;
      cur.events.forEach((event, index) => {
        if (event.type !== 'power' && event.type !== 'death') return;
        const text =
          event.type === 'power'
            ? treatLine(event, this.myId())
            : crashLine(event, this.myId(), this.myName(), cur.tick);
        const key = `${cur.tick}:${index}:${event.type}:${event.id}`;
        this.feedWritable.update((items) =>
          items.some((item) => item.key === key) ? items : [{ key, text }, ...items].slice(0, 3),
        );
        setTimeout(
          () => this.feedWritable.update((items) => items.filter((item) => item.key !== key)),
          3500,
        );
      });
    });

    // Angular owns the DOM elements, while three.js owns their canvas contents.
    // afterRenderEffect is the integration point for that kind of imperative browser API.
    // The large renderer bundle is lazy-loaded so Angular can paint the shell first.
    afterRenderEffect({
      write: () => {
        const cur = this.state();
        if (cur) void this.loadRenderer().then((renderer) => renderer.update(cur));
      },
    });

    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.renderer?.destroy();
    });
  }

  private loadRenderer() {
    this.rendererPromise ??= import('./three-renderer').then(({ createRenderer }) => {
      const renderer = createRenderer(
        this.boardCanvas().nativeElement,
        this.labelCanvas().nativeElement,
        this.myId(),
      );
      if (this.destroyed) renderer.destroy();
      else this.renderer = renderer;
      return renderer;
    });
    return this.rendererPromise;
  }

  send(dir: Direction) {
    this.hintHidden.set(true);
    this.steer.emit(dir);
  }

  onKeydown(event: KeyboardEvent) {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
      return;
    const dir = KEYS[event.key];
    if (dir === undefined) return;
    event.preventDefault();
    this.send(dir);
  }

  onPointerDown(event: PointerEvent) {
    if (event.isPrimary) this.swipe.start(event.clientX, event.clientY);
  }

  onPointerMove(event: PointerEvent) {
    if (event.isPrimary) this.swipe.move(event.clientX, event.clientY);
  }

  onPointerUp(event: PointerEvent) {
    if (event.isPrimary) this.swipe.end();
  }

  onContextMenu(event: MouseEvent) {
    if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
  }
}
