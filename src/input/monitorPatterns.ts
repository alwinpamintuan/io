import type { MonitorMode, MonitorSnapshot } from './MonitorAdapter';

const solid: Partial<Record<MonitorMode, string>> = {
  white: '#fff', black: '#000', gray: '#808080', red: '#f00', green: '#0f0', blue: '#00f',
};

/** Draw only on changes to the selected pattern, motion or measurement. */
export function drawPattern({ canvas, mode, direction, repaint }: MonitorSnapshot, distance: number) {
  const ctx = canvas.getContext('2d')!;
  const { width: w, height: h } = canvas;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = solid[mode] ?? '#f4f4f0';
  ctx.fillRect(0, 0, w, h);
  switch (mode) {
    case 'gradient':
    case 'color-ramps': {
      const rows = mode === 'gradient' ? ['#fff'] : ['#f00', '#0f0', '#00f'];
      rows.forEach((color, i) => {
        const gradient = ctx.createLinearGradient(0, 0, w, 0);
        gradient.addColorStop(0, '#000');
        gradient.addColorStop(1, color);
        ctx.fillStyle = gradient;
        ctx.fillRect(0, i * h / rows.length, w, h / rows.length);
      });
      break;
    }
    case 'near-black':
    case 'near-white':
      for (let i = 0; i < 12; i++) {
        const c = (mode === 'near-black' ? 0 : 233) + i * 2;
        ctx.fillStyle = `rgb(${c},${c},${c})`;
        ctx.fillRect(Math.floor(i * w / 12), 0, Math.ceil(w / 12), h);
      }
      break;
    case 'checkerboard':
    case 'horizontal-lines':
    case 'vertical-lines':
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#000';
      if (mode === 'checkerboard') {
        for (let y = 0; y < h; y += 16) {
          for (let x = y % 32; x < w; x += 32) ctx.fillRect(x, y, 16, 16);
        }
      } else if (mode === 'horizontal-lines') {
        for (let y = 0; y < h; y += 2) ctx.fillRect(0, y, w, 1);
      } else {
        for (let x = 0; x < w; x += 2) ctx.fillRect(x, 0, 1, h);
      }
      break;
    case 'grid': {
      ctx.strokeStyle = '#0a0a0a';
      ctx.lineWidth = Math.max(1, w / 720);
      ctx.beginPath();
      const step = Math.min(w, h) / 8;
      for (let x = w / 2 % step; x <= w; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = h / 2 % step; y <= h; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, Math.min(w, h) * 0.35, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'motion': {
      const vertical = direction === 'down' || direction === 'up';
      const extent = vertical ? h : w;
      const size = Math.max(20, extent * 0.06);
      let position = distance % (extent + size) - size;
      if (direction === 'left' || direction === 'up') position = extent - size - position;
      ctx.fillStyle = '#0a0a0a';
      if (vertical) ctx.fillRect(w * 0.2, position, w * 0.6, size);
      else ctx.fillRect(position, h * 0.2, size, h * 0.6);
      break;
    }
    case 'timing': {
      const unit = Math.min(w / 16, h / 9);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#475569';
      ctx.font = `500 ${unit * 0.58}px system-ui`;
      ctx.fillText('Browser repaint', w / 2, h * 0.45 - unit * 1.43);
      ctx.fillText(repaint ? `${repaint.ms} ms median interval` : 'Keep this tab active', w / 2, h * 0.45 + unit * 1.5);
      ctx.fillStyle = '#202833';
      ctx.font = `600 ${unit * (repaint ? 1.85 : 1.1)}px system-ui`;
      ctx.fillText(repaint ? `≈ ${repaint.hz} Hz` : 'Sampling…', w / 2, h * 0.45);
    }
  }
}
