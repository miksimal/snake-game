import { inject, Injectable, signal } from '@angular/core';
import { joinArena, type ArenaConnection, type ArenaStatus } from './arena';
import type { Direction, GameState } from './game';
import { LeaderboardService } from './leaderboard.service';

const ANIMALS = ['Cobra', 'Mamba', 'Viper', 'Python', 'Adder', 'Boa', 'Krait', 'Racer'];
const cleanName = (value: string) => value.trim().slice(0, 14);

@Injectable({ providedIn: 'root' })
export class ArenaService {
  private readonly leaderboard = inject(LeaderboardService);

  readonly id = crypto.randomUUID();
  readonly fallbackName = `${ANIMALS[Math.floor(Math.random() * ANIMALS.length)]}-${Math.floor(10 + Math.random() * 90)}`;
  readonly room: string;
  readonly seats?: number;

  private readonly stateWritable = signal<GameState | null>(null);
  private readonly statusWritable = signal<ArenaStatus | null>(null);
  private readonly nameWritable = signal(this.initialName());
  private practising = false;
  private readonly connection: ArenaConnection;

  readonly state = this.stateWritable.asReadonly();
  readonly status = this.statusWritable.asReadonly();
  readonly name = this.nameWritable.asReadonly();

  constructor() {
    const params = new URLSearchParams(location.search);
    this.room = params.get('room') || 'main';
    const requestedSeats = this.room !== 'main' ? Number(params.get('seats')) : Number.NaN;
    this.seats = Number.isFinite(requestedSeats) && requestedSeats > 0 ? requestedSeats : undefined;

    this.connection = joinArena({
      room: this.room,
      id: this.id,
      name: this.name(),
      seats: this.seats,
      onState: (state, practice) => this.receiveState(state, practice),
      onStatus: (status) => this.statusWritable.set(status),
    });
  }

  rename(next: string) {
    const name = cleanName(next) || this.fallbackName;
    this.nameWritable.set(name);
    try {
      localStorage.setItem('snake-name', name);
    } catch {
      // Private browsing can reject localStorage; the arena name still works.
    }
    this.connection.rename(name);
  }

  turn(dir: Direction) {
    this.connection.turn(dir);
  }

  private initialName() {
    let saved = '';
    try {
      saved = cleanName(localStorage.getItem('snake-name') ?? '');
    } catch {
      // Ignore storage failures and fall back to a generated animal name.
    }
    return saved || this.fallbackName;
  }

  private receiveState(state: GameState, practice: boolean) {
    this.practising = practice;
    // The simulation mutates its state in place. Components and the renderer receive immutable
    // snapshots so signal equality and change detection stay simple and predictable.
    const copy = structuredClone(state);
    this.stateWritable.set(copy);
    this.saveFinishedScores(copy);
  }

  private saveFinishedScores(state: GameState) {
    const me = state.snakes.find((s) => s.id === this.id);
    for (const event of state.events) {
      if (event.type === 'death' && event.id === this.id && event.score > 0)
        this.saveScore(event.score);
      if (event.type === 'end' && me?.alive && me.score > 0) this.saveScore(me.score);
    }
  }

  private saveScore(score: number) {
    const state = this.stateWritable();
    if (this.practising || !state?.manual[this.id]) return;
    void this.leaderboard.saveScore(this.name(), score);
  }
}
