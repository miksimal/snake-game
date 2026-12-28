// Same-origin Worker for multiplayer. When the page is served over http(s),
// connect back to this host so production, Preview URLs, and wrangler dev
// each talk to their own Worker. Use ?solo=1 to force local solo-vs-bots,
// or ?server=wss://... to override.
export function defaultMultiplayerUrl(loc = globalThis.location) {
  if (!loc || (loc.protocol !== 'http:' && loc.protocol !== 'https:')) return '';
  const protocol = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${loc.host}`;
}

export const MULTIPLAYER_URL = defaultMultiplayerUrl();
