/* Hero: a campus photograph as image patches. Patches resolve from noise, and each
   caption word draws lines to the patches it refers to. Regions are placed by hand. */
(() => {
  const cv = document.getElementById('field');
  const ctx = cv && cv.getContext('2d');
  if (!ctx || !window.PATCHES) return;
  const { w: W, h: H, d } = window.PATCHES, N = W * H;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // [word, centre x, centre y, radius x, radius y] in 0..1 of the photograph
  const PHOTOS = [
    { key: 'statue', words: [['Statue', .5, .5, .1, .42], ['of'], ['Jawaharlal', .5, .2, .08, .14], ['Nehru', .5, .52, .09, .3]] },
    { key: 'night', words: [['A'], ['Night', .74, .16, .24, .18], ['in'], ['JNU', .47, .64, .24, .1]] },
    { key: 'hall', words: [['JNU', .5, .8, .4, .1], ['Convention', .5, .45, .4, .16], ['Center', .5, .45, .12, .22]] },
  ];
  PHOTOS.forEach(p => { p.lum = Uint8Array.from(atob(d[p.key]), c => c.charCodeAt(0)); });

  const now = new Float32Array(N), from = new Float32Array(N), att = new Float32Array(N), attTo = new Float32Array(N);
  const noise = Float32Array.from({ length: N }, Math.random), delay = Float32Array.from({ length: N }, Math.random);
  const tokens = document.querySelector('.tokens'), pauseBtn = document.getElementById('pause');
  let photo = 0, word = -1, lines = [], start = 0, box, colours, dpr, focus = 0;
  let visible = true, paused = still, raf = 0, last = 0, wordAt = 0, held = false;

  const readColours = () => {
    const light = document.documentElement.dataset.theme === 'light';
    const stops = light ? [[214, 224, 244], [92, 130, 232], [24, 52, 150], [10, 20, 60]] : [[16, 26, 56], [38, 78, 190], [96, 160, 255], [214, 244, 255]];
    const hot = light ? [10, 113, 135] : [116, 225, 240];
    const ramp = (arr, t) => {
      const x = t * (arr.length - 1), i = Math.min(arr.length - 2, x | 0), f = x - i;
      return arr[i].map((v, k) => v + (arr[i + 1][k] - v) * f);
    };
    const css = c => `rgb(${c.map(Math.round).join()})`;
    colours = { cool: [], hot: [], line: css(hot) };
    for (let i = 0; i < 32; i++) {
      const c = ramp(stops, i / 31);
      colours.cool.push(css(c));
      colours.hot.push(css(c.map((v, k) => v + (hot[k] - v) * .5)));
    }
  };

  // Right edge of the hero text, so the patches never run behind it.
  const textEdge = left => Math.max(...[...document.querySelector('.hero-text').children].map(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect().right - left;
  }));

  const layout = () => {
    const r = cv.getBoundingClientRect();
    dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = Math.round(r.width * dpr);
    cv.height = Math.round(r.height * dpr);
    const small = r.width <= 1020;
    // The picture ends where the caption words begin. Beside the text on large screens, below it on small ones.
    const bottom = tokens.getBoundingClientRect().top - r.top;
    const y0 = small ? tokens.parentElement.getBoundingClientRect().top - r.top : 0;
    const clear = small ? 0 : textEdge(r.left) + 28;
    const cell = Math.max((r.width - clear) / W, (bottom - y0) / H);
    box = { w: r.width, h: r.height, cell, x: small ? (r.width - cell * W) / 2 : r.width - cell * W, y: y0 + (bottom - y0 - cell * H) / 2, y0, bottom, small, clear };
  };

  const setWord = i => {
    word = i;
    const t = PHOTOS[photo].words[i], lum = PHOTOS[photo].lum, scored = [];
    attTo.fill(0);
    if (t && t.length > 1) {
      for (let n = 0; n < N; n++) {
        const u = ((n % W) / W - t[1]) / t[3], v = ((n / W | 0) / H - t[2]) / t[4];
        const a = Math.exp(-(u * u + v * v) * 1.4);
        attTo[n] = a;
        if (a > .45) scored.push([a * (.35 + lum[n] / 255) * (.5 + noise[n]), n]);
      }
      scored.sort((a, b) => b[0] - a[0]);
    }
    lines = scored.slice(0, 16).map(s => s[1]);
    [...tokens.children].forEach((b, k) => { if (b.tagName === 'BUTTON') b.setAttribute('aria-pressed', k === i); });
    wordAt = performance.now();
  };

  const setPhoto = i => {
    from.set(now);
    photo = i % PHOTOS.length;
    tokens.replaceChildren(...PHOTOS[photo].words.map((t, k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = t[0];
      b.addEventListener('click', () => { held = true; setWord(k); kick(); });
      b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { held = true; setWord(k); kick(); } });
      b.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') held = false; });
      return b;
    }));
    start = performance.now();
    setWord(nextWord(-1));
  };
  // Only words tied to a region are shown automatically.
  const nextWord = i => PHOTOS[photo].words.findIndex((t, k) => k > i && t.length > 1);

  const draw = t => {
    const { cell, x: ox, y: oy, y0, bottom, small } = box, lum = PHOTOS[photo].lum;
    const age = still ? 9 : (t - start) / 1000;
    focus += ((word >= 0 && lines.length ? 1 : 0) - focus) * (still ? 1 : .08);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, box.w, box.h);
    const fadeL = box.clear, fadeW = small ? 1 : box.w * .14;
    for (let n = 0; n < N; n++) {
      const cx = n % W, cy = n / W | 0, x = ox + cx * cell, y = oy + cy * cell;
      if (x > box.w || x < -cell || y > bottom || y < (small ? y0 : -cell)) continue;
      const target = lum[n] / 255;
      const k = Math.max(0, Math.min(1, (age - delay[n] * 1.5) / .9)), e = k * k * (3 - 2 * k);
      const jitter = e < 1 ? (noise[n] - .5) * (1 - e) * e * 3 : 0;
      now[n] = from[n] + (target - from[n]) * e + jitter;
      att[n] += (attTo[n] - att[n]) * (still ? 1 : .09);
      const wave = still ? 0 : Math.sin(t * .0011 + noise[n] * 6.28 + cx * .12) * .05;
      let v = now[n] * (1 + wave) * (1 - focus * .42 * (1 - att[n])) + att[n] * focus * .05;
      let edge = small ? 1 : Math.max(0, Math.min(1, (x - fadeL) / fadeW));
      edge *= Math.max(0, Math.min(1, (bottom - y) / (small ? 70 : 150)));
      if (small) edge *= Math.min(1, (y - y0) / 60);
      v = Math.max(0, Math.min(1, v));
      const s = cell * (.16 + .74 * Math.sqrt(v)) * Math.sqrt(edge);
      if (s < .35) continue;
      ctx.fillStyle = (att[n] * focus > .42 ? colours.hot : colours.cool)[v * 31 | 0];
      ctx.fillRect(x + (cell - s) / 2, y + (cell - s) / 2, s, s);
    }
    const token = tokens.children[word];
    if (token && lines.length) {
      const a = token.getBoundingClientRect(), o = cv.getBoundingClientRect();
      const sx = a.left + a.width / 2 - o.left, sy = a.top - o.top;
      const grow = still ? 1 : Math.min(1, (t - wordAt) / 800), g = 1 - (1 - grow) ** 3;
      ctx.strokeStyle = colours.line;
      ctx.lineWidth = 1;
      ctx.globalAlpha = .42 * focus;
      ctx.setLineDash([g * 1600, 1600]);
      ctx.beginPath();
      for (const n of lines) {
        const x = ox + (n % W + .5) * cell, y = oy + ((n / W | 0) + .5) * cell;
        if (x < box.clear || x > box.w || y < y0 || y > sy) continue;
        ctx.moveTo(sx, sy);
        ctx.bezierCurveTo(sx, sy - (sy - y) * .5, x, y + (sy - y) * .4, x, y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
  };

  const settled = t => t - start > 2800 && t - wordAt > 1400;
  const frame = t => {
    raf = 0;
    if (t - last > 30) { // about 30 frames a second is enough for this motion
      last = t;
      draw(t);
      if (!paused && !held && t - wordAt > 3600) {
        const n = nextWord(word);
        if (n >= 0) setWord(n); else setPhoto(photo + 1);
      }
    }
    if (visible && !document.hidden && !still && (!paused || !settled(t))) raf = requestAnimationFrame(frame);
  };
  const kick = () => {
    if (still) draw(performance.now());
    else if (!raf && visible) raf = requestAnimationFrame(frame);
  };

  document.getElementById('next-photo').addEventListener('click', () => { held = false; setPhoto(photo + 1); kick(); });
  if (still) pauseBtn.hidden = true;
  pauseBtn.addEventListener('click', () => {
    paused = !paused;
    pauseBtn.setAttribute('aria-pressed', paused);
    pauseBtn.textContent = paused ? 'Play' : 'Pause';
    wordAt = performance.now();
    kick();
  });
  document.addEventListener('themechange', () => { readColours(); draw(performance.now()); kick(); });
  document.addEventListener('visibilitychange', kick);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick(); }).observe(cv);
  new ResizeObserver(() => { layout(); draw(performance.now()); kick(); }).observe(cv);

  document.fonts.ready.then(() => { layout(); draw(performance.now()); kick(); });

  readColours();
  layout();
  now.set(noise.map(v => v * .35));
  setPhoto(0);
  layout();
  kick();
})();
