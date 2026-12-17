// Publish the existing static game unchanged, plus the built /v1 client.
import { cpSync, mkdirSync, readFileSync } from 'node:fs';

const registry = JSON.parse(readFileSync(new URL('../versions/registry.json', import.meta.url), 'utf8'));
const legacy = [
  'index.html', 'config.js', 'emoji.js', 'game.js', 'main.js', 'net.js',
  'party.js', 'render.js', 'share.js', 'style.css', 'swipe.js', 'words.js',
  'favicon.svg', 'icon.png',
];

mkdirSync('dist', { recursive: true });
for (const file of legacy) cpSync(file, `dist/${file}`);

for (const version of registry.versions) {
  const marker = `dist${version.route}/index.html`;
  try {
    readFileSync(marker);
  } catch {
    throw new Error(`Missing ${marker}. The ${version.id} client did not build.`);
  }
}

console.log('dist ready:', legacy.length, 'legacy files +', registry.versions.map((v) => v.route).join(', '));
