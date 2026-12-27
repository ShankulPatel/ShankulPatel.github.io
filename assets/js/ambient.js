/* Ambient experience: a live local clock and greeting, and a faint layer behind the page that
   follows the visitor's local time and, once they choose to share their location, the weather
   there (Open-Meteo, no API key). Lighting is CSS gradients, clouds and fog are slow CSS drifts,
   and rain, snow, stars and floating motes of light are drawn on one small canvas.

   Interaction: a soft light follows the mouse and pushes nearby particles aside, stars near the
   pointer link up to it, and a click or tap sends a ripple through the particles.

   Clock: any element with data-ambient-clock shows the greeting, date and time. Pages without
   one get a small clock in the footer.

   Tuning: change CONFIG below, or set data-ambient-intensity on <html>.
   Testing: add ?ambient=rain|snow|fog|cloudy|clear|night|none and ?ambient-time=morning|day|evening|night
   to any URL, and ?ambient-intensity=2 to see effects more clearly. In the console:
   AmbientWeather.simulate('snow', 'night'), AmbientWeather.live(), AmbientWeather.state. */
(() => {
  const CONFIG = {
    intensity: 1.4,        // scales every opacity: 0.5 is fainter, 1.5 stronger (0 to 3)
    density: 1,            // scales how many raindrops, snowflakes and stars there are
    refreshMinutes: 30,    // how often the weather is checked while the page is open
    timeoutMs: 8000,       // give up on the weather service after this long
    parallax: 14,          // how far, in pixels, the particles follow the pointer (0 turns it off)
  };

  const root = document.documentElement;
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } },
  };
  const q = new URLSearchParams(location.search);
  const num = (v, d) => (v != null && v !== '' && isFinite(+v) ? +v : d);
  const intensity = Math.max(0, Math.min(3, num(q.get('ambient-intensity'), num(root.dataset.ambientIntensity, CONFIG.intensity))));
  const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
  const smallMQ = matchMedia('(max-width: 760px), (pointer: coarse)');
  const nav = navigator, conn = nav.connection || {};
  // Weak devices and data saver get the lighting and drifting mist only, without the canvas.
  const lite = !!conn.saveData || (nav.deviceMemory && nav.deviceMemory <= 2) || (nav.hardwareConcurrency && nav.hardwareConcurrency <= 2);

  // ---------- weather and time ----------

  // WMO weather codes, as Open-Meteo reports them
  const fromCode = c => {
    if (c == null) return { kind: 'none', label: '' };
    if (c === 45 || c === 48) return { kind: 'fog', amount: 1, label: 'fog' };
    if (c >= 51 && c <= 57) return { kind: 'rain', amount: .55, label: 'drizzle' };
    if (c >= 61 && c <= 67) return { kind: 'rain', amount: { 61: .7, 66: .7, 65: 1.25, 67: 1.25 }[c] || 1, label: c === 61 ? 'light rain' : c >= 65 ? 'heavy rain' : 'rain' };
    if (c >= 80 && c <= 82) return { kind: 'rain', amount: [.8, 1, 1.25][c - 80], label: 'rain showers' };
    if (c >= 95) return { kind: 'rain', amount: 1.3, label: 'a thunderstorm' }; // never any lightning flashes
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) return { kind: 'snow', amount: c === 75 || c === 86 ? 1.3 : c === 73 ? 1 : .7, label: 'snow' };
    if (c === 3) return { kind: 'cloudy', amount: 1, label: 'overcast skies' };
    if (c === 2) return { kind: 'cloudy', amount: .6, label: 'some cloud' };
    return { kind: 'clear', amount: 1, label: 'clear skies' };
  };
  const SIM = {
    clear: { kind: 'clear', amount: 1, label: 'clear skies' }, sunny: { kind: 'clear', amount: 1, label: 'clear skies' },
    cloudy: { kind: 'cloudy', amount: 1, label: 'overcast skies' }, rain: { kind: 'rain', amount: 1, label: 'rain' },
    fog: { kind: 'fog', amount: 1, label: 'fog' }, snow: { kind: 'snow', amount: 1, label: 'snow' }, none: { kind: 'none', label: '' },
    night: { kind: 'clear', amount: 1, label: 'clear skies' },
  };
  const PHASES = ['morning', 'day', 'evening', 'night'];

  // With sunrise and sunset for the visitor's own position, follow the sun; otherwise the clock.
  const phaseAt = (now, sun) => {
    if (sun && sun.rise && sun.set) {
      const t = now / 1000;
      if (t < sun.rise - 1800 || t > sun.set + 2400) return 'night';
      if (t < sun.rise + 9000) return 'morning';
      return t > sun.set - 7200 ? 'evening' : 'day';
    }
    const d = new Date(now), h = d.getHours() + d.getMinutes() / 60;
    return h < 5.5 || h >= 19.75 ? 'night' : h < 9 ? 'morning' : h < 17 ? 'day' : 'evening';
  };

  // ---------- palette (r, g, b, alpha before intensity) ----------

  const PAL = {
    dark: {
      phase: {
        morning: { glow: [255, 178, 122, .075] },
        day: { glow: [150, 190, 255, .05], wash: [90, 130, 210, .03] },
        evening: { glow: [255, 146, 104, .07], wash: [128, 96, 186, .05], low: [255, 128, 96, .03] },
        night: { glow: [84, 112, 214, .06], wash: [22, 32, 86, .12] },
      },
      sunny: [255, 200, 130, .085],
      weather: {
        cloudy: { wash: [150, 162, 190, .035], mist: [176, 190, 224, .05], dim: .5 },
        rain: { wash: [110, 132, 176, .045], mist: [150, 166, 204, .03], dim: .3 },
        fog: { wash: [160, 172, 200, .04], low: [170, 182, 210, .05], mist: [184, 196, 224, .07], dim: .35 },
        snow: { wash: [196, 212, 240, .035], dim: .5 },
      },
      rain: [196, 214, 255], snow: [236, 243, 255], star: [222, 232, 255],
      mote: { morning: [255, 206, 160], day: [210, 226, 255], evening: [255, 180, 150], night: [200, 214, 255] },
      halo: .15,
    },
    light: {
      phase: {
        morning: { glow: [255, 170, 96, .1] },
        day: { glow: [150, 192, 245, .08], wash: [130, 170, 230, .035] },
        evening: { glow: [255, 140, 84, .09], wash: [150, 110, 196, .05], low: [255, 150, 110, .04] },
        night: { glow: [70, 92, 170, .07], wash: [40, 58, 128, .06] },
      },
      sunny: [255, 196, 110, .11],
      weather: {
        cloudy: { wash: [90, 102, 128, .04], mist: [110, 124, 156, .05], dim: .5 },
        rain: { wash: [70, 90, 130, .05], mist: [100, 116, 150, .035], dim: .3 },
        fog: { wash: [140, 150, 172, .05], low: [130, 142, 166, .06], mist: [150, 160, 182, .08], dim: .35 },
        snow: { wash: [120, 140, 180, .035], dim: .5 },
      },
      rain: [62, 82, 132], snow: [112, 132, 178], star: null, // stars would not read on a light page
      mote: { morning: [196, 120, 50], day: [70, 110, 180], evening: [168, 86, 118], night: [60, 80, 150] },
      halo: .17,
    },
  };
  const rgba = (c, k = 1) => (c ? `rgba(${c[0]},${c[1]},${c[2]},${Math.min(1, c[3] * k * intensity).toFixed(4)})` : 'rgba(0,0,0,0)');

  // ---------- state ----------

  const simKind = q.get('ambient'), simTime = q.get('ambient-time');
  const state = {
    enabled: store.get('ambient') !== 'off',
    weather: SIM.none, phase: 'day', sun: null,
    source: 'time',     // time (no weather) | you | sim
    status: 'time',     // time | loading | ok | unavailable
    sim: null,
  };
  if (simKind && SIM[simKind] || PHASES.includes(simTime)) {
    state.sim = { weather: SIM[simKind] || SIM.clear, phase: PHASES.includes(simTime) ? simTime : simKind === 'night' ? 'night' : null };
  }

  let layer, mist, cv, ctx, ctl, statusEl, locBtn, toggleBtn, phaseTimer = 0, refreshTimer = 0;
  const fine = matchMedia('(pointer: fine)').matches;
  const tilt = { x: 0, y: 0, tx: 0, ty: 0 }; // pointer parallax, eased each frame

  // ---------- particles ----------

  const field = { mode: '', items: [], w: 0, h: 0, dpr: 1, raf: 0, last: 0, fps: 30, colour: null, halo: null };
  const pointer = { x: -1e4, y: -1e4, on: false, at: 0 };
  const ripples = [];
  const REACH = 150, PUSH = 46, RING = 1400, RING_R = 340;

  const seed = (mode, amount) => {
    const { w, h } = field, area = w * h, k = CONFIG.density * (smallMQ.matches ? .5 : 1);
    const rnd = (a, b) => a + Math.random() * (b - a);
    let n = 0;
    if (mode === 'rain') n = Math.min(130, area / 21000 * amount * k);
    if (mode === 'snow') n = Math.min(70, area / 36000 * amount * k);
    if (mode === 'stars') n = Math.min(56, Math.max(18, area / 36000 * k));
    if (mode === 'motes') n = Math.min(46, Math.max(12, area / 26000 * amount * k));
    field.items = Array.from({ length: Math.round(n) }, () => {
      if (mode === 'rain') return { x: rnd(0, w), y: rnd(-h, h), len: rnd(9, 20), v: rnd(230, 380) };
      if (mode === 'snow') return { x: rnd(0, w), y: rnd(-h, h), r: rnd(.7, 1.8), v: rnd(16, 36), p: rnd(0, 6.28), s: rnd(.25, .6), a: rnd(.18, .42) };
      if (mode === 'motes') return { x: rnd(0, w), y: rnd(0, h), r: rnd(1, 2.6), a: rnd(.2, .5), vx: rnd(-5, 5), vy: rnd(-13, -4), p: rnd(0, 6.28), s: rnd(.3, .8) };
      return { x: rnd(0, w), y: rnd(0, h * .78), r: rnd(.6, 1.5), a: rnd(.22, .6), p: rnd(0, 6.28), s: rnd(.6, 1.5) };
    });
    field.fps = smallMQ.matches ? 24 : 30;
  };

  // Where a particle is drawn once the pointer and any ripples have pushed it (ox, oy), and how
  // close it is to them (near, 0 to 1). The particle's own position is left alone, so it settles back.
  let px = 0, py = 0, sx = 0, sy = 0, ox = 0, oy = 0, near = 0, now = 0;
  const displace = (x, y) => {
    ox = x; oy = y; near = 0;
    if (pointer.on) {
      const dx = x - px, dy = y - py, d2 = dx * dx + dy * dy;
      if (d2 < REACH * REACH && d2 > 1) {
        const d = Math.sqrt(d2), k = 1 - d / REACH, f = k * k * PUSH / d;
        near = k; ox += dx * f; oy += dy * f;
      }
    }
    for (const r of ripples) {
      const age = (now - r.t0) / RING, dx = x - (r.x - sx), dy = y - (r.y - sy);
      const d = Math.sqrt(dx * dx + dy * dy) || 1, band = 1 - Math.abs(d - age * RING_R) / 50;
      if (band > 0) { const f = band * 24 * (1 - age) / d; ox += dx * f; oy += dy * f; near = Math.max(near, band * (1 - age)); }
    }
  };
  const alpha = v => Math.min(1, v * intensity).toFixed(3);

  const draw = (dt, t) => {
    const { w, h, items, mode, colour: c, dpr } = field;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    tilt.x += (tilt.tx - tilt.x) * .06; tilt.y += (tilt.ty - tilt.y) * .06;
    const depth = mode === 'stars' ? .5 : 1;
    sx = tilt.x * depth; sy = tilt.y * depth; px = pointer.x - sx; py = pointer.y - sy; now = t;
    while (ripples.length && t - ripples[0].t0 > RING) ripples.shift();
    ctx.setTransform(dpr, 0, 0, dpr, sx * dpr, sy * dpr);

    // a soft light under the mouse
    if (pointer.on && fine && field.halo) {
      const g = ctx.createRadialGradient(px, py, 0, px, py, 280);
      g.addColorStop(0, `rgba(${field.halo},${alpha(field.haloA)})`);
      g.addColorStop(1, `rgba(${field.halo},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(px - 280, py - 280, 560, 560);
    }
    // rings where the visitor clicked or tapped
    ctx.lineWidth = 1;
    for (const r of ripples) {
      const age = (t - r.t0) / RING;
      ctx.strokeStyle = `rgba(${c},${alpha(.38 * (1 - age) * (1 - age))})`;
      ctx.beginPath(); ctx.arc(r.x - sx, r.y - sy, age * RING_R, 0, 6.2832); ctx.stroke();
    }

    if (mode === 'rain') {
      // Three alpha buckets keep it to three strokes a frame.
      for (let b = 0; b < 3; b++) {
        ctx.strokeStyle = `rgba(${c},${alpha(.045 + b * .035)})`;
        ctx.beginPath();
        for (let i = b; i < items.length; i += 3) {
          const d = items[i];
          d.y += d.v * dt; d.x += d.v * .06 * dt;
          if (d.y > h + 20) { d.y = -d.len - Math.random() * 120; d.x = Math.random() * w; }
          if (d.x > w + 10) d.x -= w + 20;
          displace(d.x, d.y);
          ctx.moveTo(ox, oy); ctx.lineTo(ox + d.len * .06, oy + d.len);
        }
        ctx.stroke();
      }
    } else if (mode === 'snow') {
      ctx.fillStyle = `rgb(${c})`;
      for (const f of items) {
        f.y += f.v * dt; f.p += f.s * dt;
        if (f.y > h + 6) { f.y = -6; f.x = Math.random() * w; }
        displace(f.x + Math.sin(f.p) * 14, f.y);
        ctx.globalAlpha = Math.min(1, f.a * (1 + near) * intensity);
        ctx.beginPath(); ctx.arc(ox, oy, f.r, 0, 6.2832); ctx.fill();
      }
    } else if (mode === 'motes') {
      ctx.fillStyle = `rgb(${c})`;
      const s = t / 1000;
      for (const f of items) {
        f.p += f.s * dt;
        f.x += (f.vx + Math.sin(f.p) * 4) * dt; f.y += f.vy * dt;
        if (f.y < -10) { f.y = h + 10; f.x = Math.random() * w; }
        if (f.x < -10) f.x += w + 20; else if (f.x > w + 10) f.x -= w + 20;
        displace(f.x, f.y);
        ctx.globalAlpha = Math.min(1, f.a * (.7 + .3 * Math.sin(s * f.s + f.p)) * (1 + 1.6 * near) * intensity);
        ctx.beginPath(); ctx.arc(ox, oy, f.r * (1 + .5 * near), 0, 6.2832); ctx.fill();
      }
    } else if (mode === 'stars') {
      const s = t / 1000;
      // faint lines from the pointer to the stars around it
      if (pointer.on) {
        ctx.lineWidth = .6;
        for (const st of items) {
          const dx = st.x - px, dy = st.y - py, d = Math.sqrt(dx * dx + dy * dy);
          if (d < 220) {
            ctx.strokeStyle = `rgba(${c},${alpha((1 - d / 220) * .32)})`;
            ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(st.x, st.y); ctx.stroke();
          }
        }
      }
      ctx.fillStyle = `rgb(${c})`;
      for (const st of items) {
        displace(st.x, st.y);
        ctx.globalAlpha = Math.min(1, st.a * (.55 + .45 * Math.sin(s * st.s * .7 + st.p)) * (1 + 1.4 * near) * intensity);
        const r = st.r * 1.6 * (1 + .6 * near);
        ctx.fillRect(ox - r / 2, oy - r / 2, r, r);
      }
    }
    ctx.globalAlpha = 1;
  };

  const frame = t => {
    field.raf = requestAnimationFrame(frame);
    const idle = !ripples.length && !(pointer.on && t - pointer.at < 3000) && (field.mode === 'stars' || field.mode === 'motes');
    if (t - field.last < 1000 / (idle ? 15 : field.fps) - 2) return;
    const dt = field.last ? Math.min(.1, (t - field.last) / 1000) : 0;
    field.last = t;
    draw(dt, t);
  };
  const stopLoop = () => { cancelAnimationFrame(field.raf); field.raf = 0; field.last = 0; };
  const startLoop = () => { if (!field.raf && field.mode && !document.hidden) field.raf = requestAnimationFrame(frame); };

  const resize = () => {
    if (!cv) return;
    const r = layer.getBoundingClientRect(), widthChanged = Math.round(r.width) !== field.w;
    field.dpr = Math.min(devicePixelRatio || 1, 1.5);
    field.w = Math.round(r.width); field.h = Math.round(r.height);
    cv.width = Math.round(field.w * field.dpr); cv.height = Math.round(field.h * field.dpr);
    if (field.mode && (widthChanged || !field.items.length)) seed(field.mode, field.amount);
    if (field.mode) draw(0, performance.now());
  };

  let swapTimer = 0;
  const setParticles = (mode, amount, colour) => {
    if (!cv) return;
    const same = mode === field.mode && amount === field.amount;
    field.colour = colour ? colour.join(',') : field.colour;
    if (same) { if (!mode) stopLoop(); else startLoop(); return; }
    clearTimeout(swapTimer);
    cv.classList.remove('on'); // fade out, swap, fade back in
    swapTimer = setTimeout(() => {
      field.mode = mode; field.amount = amount;
      if (!mode) { stopLoop(); field.items = []; ctx.clearRect(0, 0, cv.width, cv.height); return; }
      seed(mode, amount);
      startLoop();
      cv.classList.add('on');
    }, field.mode ? 2600 : 0);
  };

  // ---------- painting the layer ----------

  const MIST = {
    cloudy: [[-12, -10, 72, 40, 230, -40], [44, 2, 66, 34, 270, -150], [14, 26, 56, 28, 200, -90]],
    fog: [[-22, 40, 92, 52, 160, -30], [30, 52, 96, 50, 190, -100], [-6, 70, 112, 42, 210, -60], [40, 16, 82, 42, 250, -170]],
  };
  const setMist = (kind, amount, colour) => {
    const spec = MIST[kind === 'rain' ? 'cloudy' : kind];
    if (!spec) { mist.style.opacity = 0; return; }
    if (mist.dataset.kind !== kind) {
      mist.dataset.kind = kind;
      mist.replaceChildren(...spec.map(([l, t, w, h, d, dl]) => {
        const i = document.createElement('i');
        i.style.cssText = `left:${l}vw;top:${t}vh;width:${w}vw;height:${h}vh;animation-duration:${d}s;animation-delay:${dl}s`;
        return i;
      }));
    }
    layer.style.setProperty('--amb-mist', rgba(colour));
    mist.style.opacity = Math.min(1, amount);
  };

  const paint = () => {
    if (!layer) return;
    const theme = root.dataset.theme === 'light' ? 'light' : 'dark', P = PAL[theme];
    const wx = state.sim ? state.sim.weather : state.weather;
    const phase = (state.sim && state.sim.phase) || phaseAt(Date.now(), state.sun);
    const base = P.phase[phase], mod = P.weather[wx.kind] || {};
    const sunny = wx.kind === 'clear' && phase !== 'night';
    const glow = sunny ? P.sunny : base.glow;
    const dim = mod.dim ? 1 - (1 - mod.dim) * Math.min(1, wx.amount || 1) : 1;
    layer.style.setProperty('--amb-glow', rgba(glow, dim));
    layer.style.setProperty('--amb-wash', rgba(phase === 'night' ? base.wash : mod.wash || base.wash));
    layer.style.setProperty('--amb-low', rgba(mod.low || base.low));
    layer.dataset.weather = wx.kind; layer.dataset.phase = phase;
    setMist(wx.kind, wx.kind === 'rain' ? .6 : wx.amount || 1, mod.mist);

    const motion = !reduceMQ.matches && !lite;
    let mode = '', colour = null;
    if (motion && wx.kind === 'rain') { mode = 'rain'; colour = P.rain; }
    else if (motion && wx.kind === 'snow') { mode = 'snow'; colour = P.snow; }
    else if (motion && phase === 'night' && (wx.kind === 'clear' || wx.kind === 'none') && P.star) { mode = 'stars'; colour = P.star; }
    else if (motion) { mode = 'motes'; colour = P.mote[phase]; }
    field.halo = glow.slice(0, 3).join(','); field.haloA = P.halo * dim;
    setParticles(mode, mode === 'motes' ? (wx.kind === 'cloudy' || wx.kind === 'fog' ? .6 : 1) : wx.amount || 1, colour);
    state.phase = phase;
    describe();
  };

  // ---------- weather service ----------

  const fetchWeather = async (lat, lon) => {
    const key = `${lat},${lon}`, max = CONFIG.refreshMinutes * 60000;
    try {
      const c = JSON.parse(store.get('ambient-weather'));
      if (c && c.key === key && Date.now() - c.at < max) return c.data;
    } catch (e) { /* no usable cache */ }
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), CONFIG.timeoutMs);
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=weather_code&daily=sunrise,sunset&timezone=auto&timeformat=unixtime&forecast_days=1`;
      const r = await fetch(url, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!r.ok) throw new Error('Weather service answered ' + r.status);
      const j = await r.json();
      const data = { code: j.current && j.current.weather_code, rise: j.daily && j.daily.sunrise && j.daily.sunrise[0], set: j.daily && j.daily.sunset && j.daily.sunset[0] };
      if (typeof data.code !== 'number') throw new Error('Weather service sent no weather code');
      store.set('ambient-weather', JSON.stringify({ key, at: Date.now(), data }));
      return data;
    } finally { clearTimeout(timer); }
  };

  // Coordinates are rounded to about 10 km before they are stored or sent anywhere.
  const round = v => Math.round(v * 10) / 10;
  const locate = () => new Promise((res, rej) => nav.geolocation.getCurrentPosition(
    p => res({ lat: round(p.coords.latitude), lon: round(p.coords.longitude) }), rej,
    { enableHighAccuracy: false, maximumAge: 3600000, timeout: 15000 }));

  // Ask for the position only if this visitor chose to share it before and the browser still allows it.
  const mayLocate = async () => {
    if (!store.get('ambient-geo') || !nav.geolocation || !nav.permissions) return false;
    try { return (await nav.permissions.query({ name: 'geolocation' })).state === 'granted'; } catch (e) { return false; }
  };

  let busy = false;
  const refresh = async () => {
    if (busy || !state.enabled || state.sim) return;
    busy = true;
    try {
      // Without the visitor's permission there is no weather and no request: the sky follows the clock.
      if (!(await mayLocate())) Object.assign(state, { weather: SIM.none, sun: null, source: 'time', status: 'time' });
      else {
        const at = await locate();
        store.set('ambient-geo', `${at.lat},${at.lon}`);
        const data = await fetchWeather(at.lat, at.lon);
        Object.assign(state, { weather: fromCode(data.code), sun: { rise: data.rise, set: data.set }, source: 'you', status: 'ok' });
      }
    } catch (e) {
      // Offline or the service is down: keep the last known sky, or only follow the clock.
      state.status = 'unavailable';
      if (state.weather.kind === 'none') state.sun = null;
    } finally { busy = false; }
    paint();
  };

  // ---------- footer control ----------

  const describe = () => {
    if (!statusEl) return;
    let text;
    if (!state.enabled) text = 'The ambient background is off.';
    else if (state.sim) text = `Showing a simulated sky: ${state.sim.weather.label || 'no weather'}, ${state.phase}.`;
    else if (state.source === 'you' && state.weather.kind !== 'none') text = `The background follows your local time of day and the weather where you are: ${state.weather.label}.`;
    else if (state.status === 'unavailable') text = 'The background follows your local time of day. Local weather is unavailable right now.';
    else text = 'The background follows your local time of day.';
    if (state.enabled && (reduceMQ.matches || lite) && ['rain', 'snow'].includes((state.sim || state).weather.kind)) text += ' Only the light changes on this device.';
    statusEl.textContent = text;
    toggleBtn.textContent = state.enabled ? 'Turn off' : 'Turn on';
    toggleBtn.setAttribute('aria-pressed', state.enabled);
    locBtn.hidden = !state.enabled || !!state.sim || !nav.geolocation;
    locBtn.textContent = store.get('ambient-geo') ? 'Hide local weather' : 'Show local weather';
  };

  const buildControl = () => {
    const foot = document.querySelector('.foot .wrap'), legal = foot && foot.querySelector('.legal');
    if (!foot) return;
    ctl = document.createElement('div');
    ctl.className = 'ambient-ctl';
    ctl.innerHTML = '<p aria-live="polite"></p><button type="button" data-loc></button><button type="button" data-toggle aria-label="Ambient background"></button>';
    [statusEl, locBtn, toggleBtn] = [ctl.querySelector('p'), ctl.querySelector('[data-loc]'), ctl.querySelector('[data-toggle]')];
    toggleBtn.addEventListener('click', () => {
      state.enabled = !state.enabled;
      store.set('ambient', state.enabled ? null : 'off');
      state.enabled ? start() : stop();
      describe();
    });
    locBtn.addEventListener('click', async () => {
      if (store.get('ambient-geo')) { // forget the position and the weather, follow the clock only
        store.set('ambient-geo', null); store.set('ambient-weather', null);
        Object.assign(state, { weather: SIM.none, sun: null, source: 'time', status: 'time' });
        paint();
        return;
      }
      locBtn.disabled = true;
      statusEl.textContent = 'Waiting for your browser to share your approximate location…';
      try {
        const at = await locate(); // the browser asks the visitor here, only after this click
        store.set('ambient-geo', `${at.lat},${at.lon}`);
        const data = await fetchWeather(at.lat, at.lon);
        Object.assign(state, { weather: fromCode(data.code), sun: { rise: data.rise, set: data.set }, source: 'you', status: 'ok' });
        paint();
      } catch (e) {
        if (e && e.code !== 1 && store.get('ambient-geo')) state.status = 'unavailable';
        describe();
        statusEl.textContent = e && e.code === 1 ? 'Location was not shared, so the background follows your local time of day only.' : statusEl.textContent;
      } finally { locBtn.disabled = false; }
    });
    // Pages without their own clock show a small one here.
    if (!document.querySelector('[data-ambient-clock]')) {
      const c = document.createElement('p');
      c.className = 'clock';
      c.dataset.ambientClock = '';
      ctl.prepend(c);
    }
    foot.insertBefore(ctl, legal);
  };

  // ---------- clock and greeting ----------

  const lang = /^en\b/i.test(nav.language || '') ? nav.language : 'en-GB';
  const greeting = h => (h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : h >= 17 && h < 21 ? 'Good evening' : 'Good night');
  const clocks = [];
  let clockTimer = 0;
  const tick = () => {
    const now = new Date(), narrow = smallMQ.matches && innerWidth < 560;
    const date = now.toLocaleDateString(lang, { weekday: narrow ? 'short' : 'long', day: 'numeric', month: narrow ? 'short' : 'long' });
    const parts = new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short' }).formatToParts(now);
    const part = type => (parts.find(x => x.type === type) || {}).value || '';
    const hm = `${part('hour')}:${part('minute')}`, sec = part('second'), period = part('dayPeriod'), zone = part('timeZoneName');
    const pad = n => String(n).padStart(2, '0');
    const iso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    for (const c of clocks) {
      c.greet.textContent = greeting(now.getHours());
      c.date.textContent = date;
      c.hm.textContent = hm;
      c.sec.textContent = ':' + sec;
      c.time.dateTime = iso;
      c.period.textContent = period;
      c.zone.textContent = zone;
    }
    clearTimeout(clockTimer);
    clockTimer = setTimeout(tick, 1000 - (Date.now() % 1000) + 5); // land just after each new second
  };
  const startClocks = () => {
    document.querySelectorAll('[data-ambient-clock]').forEach(el => {
      el.innerHTML = '<span class="line"><span class="greet"></span><span class="date"></span></span>'
        + '<span class="digits"><time><span class="hm"></span><span class="sec"></span></time><small class="period"></small><small class="zone"></small></span>';
      el.setAttribute('aria-live', 'off');
      const $ = sel => el.querySelector(sel);
      clocks.push({ greet: $('.greet'), date: $('.date'), time: $('time'), hm: $('.hm'), sec: $('.sec'), period: $('.period'), zone: $('.zone') });
    });
    if (clocks.length) tick();
  };

  // ---------- life cycle ----------

  const start = () => {
    if (layer) return;
    layer = document.createElement('div');
    layer.className = 'ambient';
    layer.setAttribute('aria-hidden', 'true');
    mist = document.createElement('div');
    mist.className = 'ambient-mist';
    layer.append(mist);
    if (!lite) {
      cv = document.createElement('canvas');
      ctx = cv.getContext('2d');
      if (ctx) layer.append(cv); else cv = null;
    }
    document.body.prepend(layer);
    root.classList.add('ambient-on');
    if (cv) { resize(); new ResizeObserver(resize).observe(layer); }
    paint();
    requestAnimationFrame(() => requestAnimationFrame(() => layer && layer.classList.add('in')));
    phaseTimer = setInterval(() => { if (!document.hidden) paint(); }, 60000);
    refreshTimer = setInterval(() => { if (!document.hidden) refresh(); }, CONFIG.refreshMinutes * 60000);
    refresh();
  };

  const stop = () => {
    clearInterval(phaseTimer); clearInterval(refreshTimer); clearTimeout(swapTimer);
    stopLoop();
    Object.assign(field, { mode: '', items: [], w: 0 });
    if (layer) layer.remove();
    layer = mist = cv = ctx = null;
    root.classList.remove('ambient-on');
  };

  document.addEventListener('visibilitychange', () => {
    if (clocks.length) { clearTimeout(clockTimer); if (!document.hidden) tick(); }
    if (!layer) return;
    if (document.hidden) { stopLoop(); return; }
    startLoop();
    paint();
    try {
      const c = JSON.parse(store.get('ambient-weather'));
      if (!c || Date.now() - c.at > CONFIG.refreshMinutes * 60000) refresh();
    } catch (e) { refresh(); }
  });
  document.addEventListener('themechange', paint); // same particles, new colours
  const onMedia = () => { if (layer) paint(); };
  (reduceMQ.addEventListener ? reduceMQ.addEventListener('change', onMedia) : reduceMQ.addListener(onMedia));

  addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.on = true; pointer.at = performance.now();
    tilt.tx = (e.clientX / innerWidth - .5) * -2 * CONFIG.parallax;
    tilt.ty = (e.clientY / innerHeight - .5) * -2 * CONFIG.parallax;
  }, { passive: true });
  const away = () => { pointer.on = false; };
  document.addEventListener('mouseout', e => { if (!e.relatedTarget) away(); }); // the mouse left the window
  addEventListener('blur', away);
  addEventListener('pointerdown', e => {
    if (!field.mode || e.button > 0) return;
    ripples.push({ x: e.clientX, y: e.clientY, t0: performance.now() });
    if (ripples.length > 4) ripples.shift();
  }, { passive: true });

  buildControl();
  startClocks();
  if (state.enabled) start(); else describe();

  // For trying the effects from the console.
  window.AmbientWeather = {
    get state() { return { enabled: state.enabled, weather: (state.sim || state).weather.kind, phase: state.phase, source: state.sim ? 'sim' : state.source, status: state.status, intensity, lite }; },
    simulate(weather = 'rain', phase = null) {
      state.sim = { weather: SIM[weather] || SIM.clear, phase: PHASES.includes(phase) ? phase : weather === 'night' ? 'night' : null };
      if (!state.enabled) { state.enabled = true; start(); } else paint();
    },
    live() { state.sim = null; paint(); refresh(); },
    on() { if (!state.enabled) toggleBtn.click(); },
    off() { if (state.enabled) toggleBtn.click(); },
  };
})();
