import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, maxLength, required } from '@angular/forms/signals';
import { ArenaService } from './core/arena.service';
import { LeaderboardService } from './core/leaderboard.service';
import { COLORS } from './core/colors';
import { GameBoard } from './board/game-board';
import { InviteDialog } from './invite/invite-dialog';
import { ScoreList, type ScoreListRow } from './scoreboard/score-list';

interface NameModel {
  name: string;
}

@Component({
  selector: 'app-root',
  imports: [FormField, GameBoard, InviteDialog, ScoreList],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly arena = inject(ArenaService);
  private readonly leaderboard = inject(LeaderboardService);

  readonly inviteUrl = location.href;

  // Signal Forms bind this model directly to the input. The schema keeps validation
  // next to the model instead of scattering it through template attributes and handlers.
  private readonly nameModel = signal<NameModel>({ name: this.arena.name() });
  readonly nameForm = form(this.nameModel, (schemaPath) => {
    required(schemaPath.name);
    maxLength(schemaPath.name, 14);
  });

  readonly statusText = computed(() => {
    const status = this.arena.status();
    if (!status) return 'connecting…';
    if (status.error) return 'reconnecting…';
    return `${status.players} online${status.host ? ' · hosting' : ''}`;
  });

  readonly queuePosition = computed(() => this.arena.status()?.queue ?? 0);

  readonly liveRows = computed<ScoreListRow[]>(() => {
    const cur = this.arena.state();
    if (!cur) return [];
    return [...cur.snakes]
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((s) => ({
        label: `${cur.crown === s.id ? '👑 ' : ''}${s.name}${s.id === this.arena.id ? ' (you)' : ''}`,
        value: s.score,
        color: COLORS[s.c % 8],
        me: s.id === this.arena.id,
        out: !s.alive,
      }));
  });

  readonly bestRows = computed<ScoreListRow[]>(() =>
    this.leaderboard.best.value().map((row) => ({
      label: row.name,
      value: row.score,
      me: row.name === this.arena.name(),
    })),
  );

  commitName() {
    const next = this.nameForm.name().value().trim().slice(0, 14) || this.arena.fallbackName;
    this.nameForm.name().value.set(next);
    this.arena.rename(next);
  }

  blurNameInput(event: Event) {
    (event.target as HTMLInputElement).blur();
  }

  blurActiveInput() {
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
  }
}
