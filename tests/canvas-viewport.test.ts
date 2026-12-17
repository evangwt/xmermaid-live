import { describe, expect, it } from 'vitest';
import {
  MAX_CANVAS_SCALE,
  MIN_CANVAS_SCALE,
  fitCanvasViewport,
  formatCanvasZoom,
  panCanvasViewport,
  readableCanvasViewport,
  viewportForDiagram,
  viewportTransform,
  zoomCanvasViewport,
  zoomCanvasViewportAt,
} from '../src/canvas-viewport';

const content = { width: 800, height: 400 };
const container = { width: 420, height: 300 };

describe('canvas viewport', () => {
  it('formats active scale as a visible percentage', () => {
    expect(formatCanvasZoom({ mode: 'fit', scale: .675, offsetX: 0, offsetY: 0 })).toBe('68%');
    expect(formatCanvasZoom({ mode: 'manual', scale: 1, offsetX: 0, offsetY: 0 })).toBe('100%');
  });

  it('fits content inside the available canvas with centred offsets', () => {
    expect(fitCanvasViewport(content, container)).toEqual({
      mode: 'fit', scale: .495, offsetX: 12, offsetY: 51,
    });
  });

  it('keeps an extremely wide diagram fully visible in fit mode', () => {
    expect(fitCanvasViewport({ width: 4_000, height: 120 }, { width: 400, height: 300 })).toEqual({
      mode: 'fit', scale: .094, offsetX: 12, offsetY: 144.36,
    });
  });

  it('clamps manual zoom to the greater of a complete fit and the supported range', () => {
    const fit = fitCanvasViewport(content, container);
    expect(zoomCanvasViewport(fit, content, container, 99).scale).toBe(MAX_CANVAS_SCALE);
    expect(zoomCanvasViewport(fit, content, container, .01)).toEqual(fit);

    const wideContent = { width: 4_000, height: 120 };
    const wideFit = fitCanvasViewport(wideContent, container);
    expect(wideFit.scale).toBeLessThan(MIN_CANVAS_SCALE);
    expect(zoomCanvasViewport(wideFit, wideContent, container, .01)).toEqual(wideFit);
  });

  it('keeps the content below a pointer stable while zooming there', () => {
    const fit = fitCanvasViewport(content, container);
    const pointer = { x: 210, y: 150 };
    const before = {
      x: (pointer.x - fit.offsetX) / fit.scale,
      y: (pointer.y - fit.offsetY) / fit.scale,
    };
    const zoomed = zoomCanvasViewportAt(fit, content, container, 1, pointer);

    expect((pointer.x - zoomed.offsetX) / zoomed.scale).toBeCloseTo(before.x, 2);
    expect((pointer.y - zoomed.offsetY) / zoomed.scale).toBeCloseTo(before.y, 2);
  });

  it('changes mode to manual and clamps pan so the content cannot disappear', () => {
    const zoomed = zoomCanvasViewport(fitCanvasViewport(content, container), content, container, 1);
    const moved = panCanvasViewport(zoomed, content, container, -9_000, 9_000);
    expect(moved.mode).toBe('manual');
    expect(moved.offsetX).toBeGreaterThanOrEqual(container.width - content.width);
    expect(moved.offsetY).toBeLessThanOrEqual(0);
  });

  it('formats CSS transforms without leaking fit-mode state', () => {
    expect(viewportTransform({ mode: 'manual', scale: 1.25, offsetX: -18, offsetY: 4 }))
      .toBe('translate(-18px, 4px) scale(1.25)');
  });

  it('restores a cached diagram viewport and fits a new diagram', () => {
    const cached = new Map([['diagram-2', { mode: 'manual' as const, scale: 2, offsetX: -10, offsetY: -20 }]]);
    expect(viewportForDiagram(cached, 'diagram-2', content, container).scale).toBe(2);
    expect(viewportForDiagram(cached, 'diagram-3', content, container).mode).toBe('fit');
  });

  it('uses a readable initial scale for dense diagrams when fitting would shrink their labels', () => {
    const dense = readableCanvasViewport(
      { width: 1_600, height: 800 },
      { width: 366, height: 700 },
      9,
    );
    expect(dense).toEqual({
      mode: 'readable',
      scale: 1.333,
      offsetX: 0,
      offsetY: 0,
    });
  });

  it('centres an axis that fits while keeping an overflowing axis at its start', () => {
    const dense = readableCanvasViewport(
      { width: 1_600, height: 200 },
      { width: 366, height: 700 },
      10,
    );
    expect(dense.scale).toBe(1.2);
    expect(dense.offsetX).toBe(0);
    expect(dense.offsetY).toBe(230);
  });

  it('keeps full fit when its labels are already at least the readable size', () => {
    const fitted = fitCanvasViewport({ width: 400, height: 200 }, { width: 366, height: 600 });
    expect(readableCanvasViewport({ width: 400, height: 200 }, { width: 366, height: 600 }, 16)).toEqual(fitted);
  });

  it('uses readable defaults only for uncached diagrams and refreshes cached fit geometry', () => {
    const denseContent = { width: 1_600, height: 800 };
    const wideContainer = { width: 366, height: 700 };
    const options = { enabled: true, minimumFontSize: 10 };
    expect(viewportForDiagram(new Map(), 'diagram-1', denseContent, wideContainer, options).mode)
      .toBe('readable');

    const cachedFit = new Map([[
      'diagram-1',
      { mode: 'fit' as const, scale: 3, offsetX: 80, offsetY: 80 },
    ]]);
    expect(viewportForDiagram(cachedFit, 'diagram-1', content, container, options)).toEqual({
      mode: 'fit', scale: .495, offsetX: 12, offsetY: 51,
    });
  });

  it('turns a readable viewport into a normal manual pan and zoom range', () => {
    const denseContent = { width: 1_600, height: 800 };
    const wideContainer = { width: 366, height: 700 };
    const readable = readableCanvasViewport(denseContent, wideContainer, 10);
    const panned = panCanvasViewport(readable, denseContent, wideContainer, -90, -40);
    expect(panned.mode).toBe('manual');
    expect(panned.scale).toBe(readable.scale);
    expect(zoomCanvasViewport(readable, denseContent, wideContainer, 1.5).mode).toBe('manual');
  });
});
