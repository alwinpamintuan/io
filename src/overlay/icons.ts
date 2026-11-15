import source from '../../assets/icons/lucide.svg?raw';

// Pinned upstream Lucide paths; bundled locally with their license.
const paths = new Map([...source.matchAll(/<symbol id="([^"]+)"[^>]*>([\s\S]*?)<\/symbol>/g)].map(match => [match[1]!, match[2]!]));
export function icon(name: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true'); svg.classList.add('control-icon');
  svg.innerHTML = paths.get(name) ?? paths.get('circle-help')!;
  return svg;
}

export function explain(element: HTMLElement, text: string): void {
  element.dataset.tooltip = text;
  element.removeAttribute('title');
}
