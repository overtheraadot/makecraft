// Everything the player reads: the five HUD figures, the seed hotbar, the
// title/end/pause screens and the small toast line.

import { GOAL, HOLLOW_LIMIT, SEEDS } from './blocks.js';
import { drawPixelText, textWidth, GLYPH_H } from './pixelfont.js';

const $ = (id) => document.getElementById(id);

const PAPER = '#f4f1e4';
const SHADOW = 'rgba(0,0,0,0.5)';

// Draw a HUD figure (big number + smaller suffix, e.g. 91/120) as
// Monocraft pixel glyphs on a canvas, bottom-aligned, with the hard
// offset shadow Minecraft text has. The canvas is sized exactly to the
// string; re-rendering it each frame is a handful of fillRects.
function drawFigure(canvas, main, suffix, scaleMain, scaleSuffix, color) {
  const wMain = textWidth(main, scaleMain);
  const wSuf = suffix ? textWidth(suffix, scaleSuffix) : 0;
  const gap = suffix ? scaleMain : 0;
  const w = wMain + gap + wSuf + scaleMain;
  const h = GLYPH_H * scaleMain + scaleMain;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
  }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  drawPixelText(ctx, main, 0, 0, scaleMain, color, SHADOW);
  if (suffix) {
    const ySuf = GLYPH_H * scaleMain - GLYPH_H * scaleSuffix;
    drawPixelText(ctx, suffix, wMain + gap, ySuf, scaleSuffix, color, SHADOW);
  }
}

export class Hud {
  constructor() {
    this.hud = $('hud');
    this.title = $('title');
    this.end = $('end');
    this.pause = $('pause');
    this.bloomCount = $('bloom-count');
    this.bloomBar = $('bloom-bar');
    this.grownCount = $('grown-count');
    this.timer = $('timer');
    this.hollowPct = $('hollow-pct');
    this.hollowBar = $('hollow-bar');
    this.lightLevel = $('light-level');
    this.lightBar = $('light-bar');
    this.lightNote = $('light-note');
    // Pixel-font figures: each big number (+ its smaller suffix) renders
    // as Monocraft glyphs on a canvas that replaces the text span. The
    // .den sibling spans are removed — the suffix is drawn in the canvas.
    this.bloomCanvas = this.attachFigure(this.bloomCount);
    this.hollowCanvas = this.attachFigure(this.hollowPct);
    this.lightCanvas = this.attachFigure(this.lightLevel);
    this.timerCanvas = this.attachFigure(this.timer);
    this.toastEl = $('toast');
    this.warning = $('hollow-warning');
    this.slots = Array.from(document.querySelectorAll('.slot'));
    this.countEls = this.slots.map((slot) => slot.querySelector('.count'));
    this.endTitle = $('end-title');
    this.endEyebrow = $('end-eyebrow');
    this.endReason = $('end-reason');
    this.endBloom = $('end-bloom');
    this.endGrown = $('end-grown');
    this.endHollow = $('end-hollow');
    this.endTime = $('end-time');
    this.toastTimer = 0;
  }

  // Replace a text span with a pixel-font canvas. Any .den sibling
  // (the smaller "/120", "%", "/100") is removed — it is drawn inside
  // the canvas by drawFigure instead.
  attachFigure(span) {
    const parent = span.parentElement;
    const den = parent ? parent.querySelector('.den') : null;
    if (den) den.remove();
    const canvas = document.createElement('canvas');
    canvas.className = 'pixel-figure';
    parent.replaceChild(canvas, span);
    return canvas;
  }

  showHud(on) {
    this.hud.classList.toggle('is-hidden', !on);
  }

  showTitle(on) {
    this.title.classList.toggle('is-hidden', !on);
  }

  showPause(on) {
    this.pause.classList.toggle('is-hidden', !on);
  }

  update(state, selected, inventory) {
    const bloom = Math.min(state.bloom, GOAL);
    drawFigure(this.bloomCanvas, String(bloom), '/120', 3, 2, PAPER);
    this.bloomBar.style.width = `${(bloom / GOAL) * 100}%`;
    this.grownCount.textContent = String(state.grown);

    const seconds = Math.max(0, Math.ceil(state.timeLeft));
    const mm = Math.floor(seconds / 60);
    const ss = String(seconds % 60).padStart(2, '0');
    drawFigure(this.timerCanvas, `${mm}:${ss}`, '', 4, 2, seconds <= 30 ? '#ff9a8a' : '#ffffff');
    this.timer.classList.toggle('is-low', seconds <= 30);

    const hollow = Math.min(100, Math.round(state.hollow));
    drawFigure(this.hollowCanvas, String(hollow), '%', 3, 2, PAPER);
    this.hollowBar.style.width = `${Math.min(100, (state.hollow / HOLLOW_LIMIT) * 100)}%`;

    const light = Math.round(state.light);
    drawFigure(this.lightCanvas, String(light), '/100', 3, 2, PAPER);
    this.lightBar.style.width = `${light}%`;
    this.lightNote.textContent = `growth ×${(0.55 + light / 100).toFixed(1)}`;

    for (let i = 0; i < SEEDS.length; i++) {
      this.countEls[i].textContent = String(inventory.seeds[i]);
      this.slots[i].classList.toggle('is-empty', inventory.seeds[i] <= 0);
      this.slots[i].classList.toggle('is-active', selected === i);
    }
    this.countEls[4].textContent = String(inventory.earth);
    this.slots[4].classList.toggle('is-empty', inventory.earth <= 0);
    this.slots[4].classList.toggle('is-active', selected === 4);

    const danger = state.hollow >= 38;
    this.warning.classList.toggle('is-on', danger && state.phase === 'play');
  }

  toast(message, tone = 'plain') {
    this.toastEl.textContent = message;
    this.toastEl.style.color = tone === 'bad' ? '#ff8fa8' : tone === 'good' ? '#7dffb0' : '';
    this.toastEl.classList.add('is-on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('is-on'), 2200);
  }

  showEnd(win, reason, stats) {
    this.end.classList.remove('is-hidden', 'is-win', 'is-lose');
    this.end.classList.add(win ? 'is-win' : 'is-lose');
    this.endTitle.textContent = win ? 'BLOOM' : 'THE HOLLOW';
    this.endEyebrow.textContent = win ? 'the island flowers' : 'the island goes quiet';
    this.endReason.textContent = reason;
    this.endBloom.textContent = `${stats.bloom}/${GOAL}`;
    this.endGrown.textContent = String(stats.grown);
    this.endHollow.textContent = `${Math.round(stats.hollow)}%`;
    this.endTime.textContent = this.formatTime(stats.elapsed);
    this.end.classList.remove('is-hidden');
  }

  hideEnd() {
    this.end.classList.add('is-hidden');
  }

  formatTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
}
