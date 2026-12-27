import type { AppRouter } from '../app/router';
import { canonicalUrl, HOME_PAGE, SOCIAL_IMAGE } from './pages';
import { renderGuide, structuredData } from './render';
import { pagePath } from './routes';

export function connectSeo(router: AppRouter): () => void {
  const home = document.querySelector<HTMLAnchorElement>('.overview-link')!;
  const info = document.querySelector<HTMLDetailsElement>('.site-info')!;
  const summary = info.querySelector('summary')!;
  const guide = info.querySelector<HTMLElement>('.test-guide')!;
  const listeners = new AbortController();
  const { signal } = listeners;
  const dismissOutside = (event: Event): void => {
    if (info.open && !info.contains(event.target as Node)) info.open = false;
  };
  document.addEventListener('pointerdown', dismissOutside, { capture: true, signal });
  document.addEventListener('focusin', dismissOutside, { signal });
  info.addEventListener('toggle', () => {
    // Some browsers leave pointer focus on the tester when opening a summary.
    if (info.open && !info.contains(document.activeElement)) guide.focus({ preventScroll: true });
  }, { signal });
  info.addEventListener('keydown', event => {
    if (!info.open || event.key !== 'Escape' || event.defaultPrevented || document.fullscreenElement) return;
    event.preventDefault();
    info.open = false;
    summary.focus({ preventScroll: true });
  }, { signal });
  const unsubscribe = router.subscribe((device, page) => {
    info.open = false;
    document.title = page.title;
    const values: Record<string, string> = {
      'meta[name="description"]': page.description,
      'meta[property="og:title"]': page.title, 'meta[property="og:description"]': page.description,
      'meta[property="og:url"]': canonicalUrl(page), 'meta[property="og:image"]': SOCIAL_IMAGE,
      'meta[name="twitter:title"]': page.title, 'meta[name="twitter:description"]': page.description,
      'meta[name="twitter:image"]': SOCIAL_IMAGE,
    };
    for (const [selector, value] of Object.entries(values)) document.querySelector(selector)?.setAttribute('content', value);
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', canonicalUrl(page));
    document.querySelector('script[type="application/ld+json"]')!.textContent = structuredData(page);
    guide.innerHTML = renderGuide(page, router.base);
    guide.querySelectorAll<HTMLAnchorElement>('a[data-io-route]').forEach(anchor => { anchor.search = location.search; });
    guide.scrollTop = 0;
    document.querySelector('#view-label')!.textContent = device ? page.h1 : 'Workstation';
    home.hidden = false;
    if (device === null) home.setAttribute('aria-current', 'page'); else home.removeAttribute('aria-current');
    home.href = pagePath(HOME_PAGE, router.base);
    home.search = location.search;
  });
  const navigate = (event: MouseEvent): void => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[data-io-route]') : null;
    if (!anchor || anchor.target || anchor.hasAttribute('download')) return;
    const url = new URL(anchor.href);
    if (url.origin !== location.origin) return;
    const page = router.pageForUrl(url);
    if (!page) return;
    event.preventDefault();
    router.navigatePage(page);
    if (page === HOME_PAGE) home.focus({ preventScroll: true });
  };
  document.addEventListener('click', navigate, { signal });
  return () => { unsubscribe(); listeners.abort(); };
}
