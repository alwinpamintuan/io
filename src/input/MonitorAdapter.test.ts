import { afterEach, describe, expect, it, vi } from 'vitest';
import { MonitorAdapter } from './MonitorAdapter';

class ElementMock extends EventTarget {
  width = 0; height = 0; className = ''; ariaLabel = ''; tabIndex = -1; textContent = ''; value = ''; type = '';
  dataset: Record<string, string> = {}; children: ElementMock[] = []; parent: ElementMock | null = null;
  classList = { remove: vi.fn(), toggle: vi.fn() }; focus = vi.fn(); remove = vi.fn(); requestFullscreen = vi.fn().mockResolvedValue(undefined);
  ctx = { fillText: vi.fn(), fillRect: vi.fn(), strokeRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), arc: vi.fn(), imageSmoothingEnabled: true, createLinearGradient: () => ({ addColorStop: vi.fn() }) };
  constructor(readonly tag = '') { super(); }
  append(...children: ElementMock[]) { this.children.push(...children); children.forEach(c => c.parent = this); }
  replaceChildren() { this.children = []; }
  getContext() { return this.ctx; }
  setAttribute() {}
  contains(target: unknown) { return this.children.includes(target as ElementMock); }
  closest() { return ['button', 'select'].includes(this.tag) ? this : null; }
  querySelectorAll() { return this.children.filter(c => c.tag === 'select'); }
  querySelector() { return this.children.find(c => c.dataset.pause) ?? null; }
}
function fixture(dpr = 1) {
  const browser = Object.assign(new EventTarget(), { innerWidth: 1440, innerHeight: 900, devicePixelRatio: dpr });
  const app = new ElementMock(); const page = Object.assign(new EventTarget(), { createElement: (tag: string) => new ElementMock(tag), fullscreenElement: null as unknown, activeElement: null as unknown, exitFullscreen: vi.fn().mockResolvedValue(undefined), querySelector: (s: string) => s === '#app' ? app : null });
  vi.stubGlobal('window', browser); vi.stubGlobal('document', page); vi.stubGlobal('Element', ElementMock);
  const adapter = new MonitorAdapter(); const surface = new ElementMock('canvas'); adapter.enter(surface as unknown as HTMLElement);
  return { adapter, browser, page, surface };
}
afterEach(() => vi.unstubAllGlobals());
describe('monitor inspection', () => {
  it('fullscreens the controls wrapper at output size and immediately restores monitor aspect on exit', () => {
    const { adapter, browser, page } = fixture(2); const authored = [adapter.canvas.width, adapter.canvas.height];
    page.fullscreenElement = adapter.wrapper; page.dispatchEvent(new Event('fullscreenchange'));
    expect(adapter.canvas.width).toBe(browser.innerWidth * browser.devicePixelRatio);
    expect(adapter.canvas.height).toBe(browser.innerHeight * browser.devicePixelRatio);
    adapter.exit(); expect(page.exitFullscreen).toHaveBeenCalledOnce();
    expect([adapter.canvas.width, adapter.canvas.height]).toEqual(authored);
    adapter.canvas.width = 42; browser.dispatchEvent(new Event('resize')); expect(adapter.canvas.width).toBe(42);
  });
  it('keeps static patterns static, renders geometry as a circle and pauses functional motion', () => {
    const { adapter } = fixture(); const ctx = adapter.canvas.getContext('2d')!;
    adapter.setMode('grid');
    expect(ctx.arc).toHaveBeenLastCalledWith(adapter.canvas.width / 2, adapter.canvas.height / 2, expect.any(Number), 0, Math.PI * 2);
    vi.mocked(ctx.fillRect).mockClear(); adapter.poll(10); adapter.poll(30); expect(ctx.fillRect).not.toHaveBeenCalled();
    adapter.setMode('motion'); adapter.setMotion(360, 'up', false); vi.mocked(ctx.fillRect).mockClear(); adapter.poll(50); expect(ctx.fillRect).toHaveBeenCalled();
    adapter.setMotion(360, 'up', true); vi.mocked(ctx.fillRect).mockClear(); adapter.poll(70); expect(ctx.fillRect).not.toHaveBeenCalled(); adapter.exit();
  });
  it('applies arrows and Space only on the test surface, preserving semantic controls', () => {
    const { adapter, surface } = fixture(); const key = (code: string) => Object.assign(new Event('keydown', { cancelable: true }), { code });
    const next = key('ArrowRight'); surface.dispatchEvent(next); expect(next.defaultPrevented).toBe(true); expect(adapter.snapshot().mode).toBe('black');
    adapter.setMode('motion'); surface.dispatchEvent(key('Space')); expect(adapter.snapshot().paused).toBe(true);
    const select = new ElementMock('select'); const event = key('ArrowRight'); Object.defineProperty(event, 'target', { value: select }); surface.dispatchEvent(event); expect(event.defaultPrevented).toBe(false); expect(adapter.snapshot().mode).toBe('motion'); adapter.exit();
  });
  it('keeps ordinary pauses in the estimate, clears stale readings, and resamples after a gap', () => {
    const { adapter, browser } = fixture();
    adapter.setMode('timing');
    for (let now = 0; now <= 1200; now += 10) if (now <= 400 || now >= 480) adapter.poll(now);
    expect(adapter.snapshot().repaint).toMatchObject({ hz: 100, ms: 10, slowFrames: 1, longestMs: 80 });
    adapter.poll(1800);
    expect(adapter.snapshot().repaint).toBeNull();
    for (let now = 1820; now <= 3000; now += 20) adapter.poll(now);
    expect(adapter.snapshot().repaint?.hz).toBe(50);
    browser.dispatchEvent(new Event('resize'));
    expect(adapter.snapshot().repaint).toBeNull();
    adapter.exit();
  });

  it.each(['missing', 'disabled', 'no exit'])('keeps the pixel check inline when fullscreen is %s', async limitation => {
    const { adapter, page } = fixture();
    if (limitation === 'missing') Object.assign(adapter.wrapper, { requestFullscreen: undefined });
    if (limitation === 'disabled') Object.assign(page, { fullscreenEnabled: false });
    if (limitation === 'no exit') Object.assign(page, { exitFullscreen: undefined });
    expect(adapter.canFullscreen).toBe(false);
    expect(await adapter.startInspection()).toBe(false);
    expect((page.querySelector('#app') as ElementMock).children).toHaveLength(0);
    for (let i = 0; i < 5; i++) adapter.record('clear');
    expect(adapter.snapshot().pixels).toMatchObject({ phase: 'complete', reviewed: 5 });
    adapter.exit();
  });

  it('keeps a denied fullscreen inspection usable and ignores pattern shortcuts during review', async () => {
    const { adapter, surface } = fixture();
    (adapter.wrapper as unknown as ElementMock).requestFullscreen.mockRejectedValueOnce(new Error('denied'));
    expect(await adapter.startInspection()).toBe(false);
    expect(adapter.canFullscreen).toBe(true);
    adapter.record('spot');
    surface.dispatchEvent(Object.assign(new Event('keydown'), { code: 'ArrowRight' }));
    expect(adapter.snapshot()).toMatchObject({ mode: 'black', pixels: { reviewed: 1, flagged: ['white'] } });
    adapter.endInspection();
    expect(adapter.snapshot().pixels.phase).toBe('partial');
    adapter.exit();
    expect(adapter.snapshot().pixels.phase).toBe('idle');
  });

  it('rejects a late fullscreen completion after tester exit', async () => {
    const { adapter, page } = fixture(); let resolve!: () => void; const wrapper = adapter.wrapper as unknown as ElementMock;
    wrapper.requestFullscreen.mockImplementation(() => new Promise<void>(yes => { resolve = yes; }));
    const pending = adapter.fullscreen(); adapter.exit(); page.fullscreenElement = wrapper; resolve(); expect(await pending).toBe(false); expect(page.exitFullscreen).toHaveBeenCalled();
  });
});
