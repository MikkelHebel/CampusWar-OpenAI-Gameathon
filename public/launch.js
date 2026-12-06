import {queueFirstBriefing} from './tutorial.js';

export const matchPath='/?world=default';
export function enterLiveMatch(team, tutorial, join, open) {
  return open(matchPath, async () => {
    const confirmedTeam = await join(team);
    if (tutorial) queueFirstBriefing(confirmedTeam);
  });
}

// Keep the same document across the lobby-to-game transition so native fullscreen survives it.
export async function beginMatch(path, beforeOpen) {
  const fullscreen = document.fullscreenEnabled && !document.fullscreenElement
    ? document.documentElement.requestFullscreen().then(() => true, () => false)
    : Promise.resolve(false);
  try {
    if (beforeOpen) await beforeOpen();
    const response = await fetch(path, {signal: AbortSignal.timeout(12000)});
    if (!response.ok) throw new Error('The battlefield could not be loaded. Try again.');
    const page = new DOMParser().parseFromString(await response.text(), 'text/html');
    if (!page.querySelector('body.match-page #atlas')) throw new Error('The battlefield is unavailable.');
    // Scripts from the parsed document are inert. Import the match client after the URL is set.
    page.querySelectorAll('script').forEach(script => script.remove());
    const lobbyStyles = document.querySelectorAll('link[rel=stylesheet]');
    for (const link of page.querySelectorAll('link[rel=stylesheet]')) document.head.append(link.cloneNode());
    for (const link of lobbyStyles) link.remove();
    document.querySelector('meta[name=viewport]').content = page.querySelector('meta[name=viewport]').content;
    history.pushState(null, '', path);
    document.title = page.title;
    document.body.replaceWith(document.adoptNode(page.body));
    // The lobby and battlefield each initialize from their own route on history traversal.
    window.addEventListener('popstate', () => location.reload(), {once: true});
    try {
      await import('./site-client.js');
    } catch {
      // A normal navigation restores the match document if a module failed to boot.
      location.reload();
    }
  } catch (error) {
    if (await fullscreen && document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    throw error;
  }
}
