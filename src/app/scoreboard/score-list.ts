import { Component, input } from '@angular/core';

export interface ScoreListRow {
  label: string;
  value: number;
  color?: string;
  me?: boolean;
  out?: boolean;
}

@Component({
  selector: 'app-score-list',
  templateUrl: './score-list.html',
  styleUrl: './score-list.css',
})
export class ScoreList {
  readonly title = input.required<string>();
  readonly rows = input.required<ScoreListRow[]>();
}
