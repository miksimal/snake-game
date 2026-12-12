import { Injectable, resource } from '@angular/core';
import { supabase } from './arena';

export interface ScoreRow {
  name: string;
  score: number;
}

@Injectable({ providedIn: 'root' })
export class LeaderboardService {
  // resource() is Angular's signal-native way to model asynchronous reads.
  // The value is always readable synchronously by templates, while reloads happen in the background.
  readonly best = resource({
    defaultValue: [] as ScoreRow[],
    loader: async () => {
      const { data, error } = await supabase
        .from('snake_scores')
        .select('name, score')
        .order('score', { ascending: false })
        .limit(5);
      if (error) {
        console.error(error);
        return [] as ScoreRow[];
      }
      return data as ScoreRow[];
    },
  });

  constructor() {
    setInterval(() => this.best.reload(), 15000);
  }

  async saveScore(name: string, score: number) {
    const { error } = await supabase.from('snake_scores').insert({ name, score });
    if (error) {
      console.error(error);
      return false;
    }
    this.best.reload();
    return true;
  }
}
