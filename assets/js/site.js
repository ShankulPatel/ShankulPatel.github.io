/* Shared behaviour: theme, navigation, reveals, filters, interests map, photos. */
(() => {
  const root = document.documentElement;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // Theme
  const themeBtn = $('.theme');
  const paintTheme = () => {
    const dark = root.dataset.theme !== 'light';
    themeBtn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
    $('meta[name=theme-color]').content = dark ? '#070b18' : '#f7f9fd';
  };
  themeBtn.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    try { localStorage.setItem('theme', root.dataset.theme); } catch (e) { /* storage blocked */ }
    paintTheme();
    document.dispatchEvent(new Event('themechange'));
  });
  paintTheme();

  // Mobile menu
  const menu = $('.menu');
  const setMenu = open => {
    root.classList.toggle('open', open);
    menu.setAttribute('aria-expanded', open);
    menu.textContent = open ? 'Close' : 'Menu';
  };
  menu.addEventListener('click', () => setMenu(!root.classList.contains('open')));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && root.classList.contains('open')) { setMenu(false); menu.focus(); }
  });
  $('#main').addEventListener('click', () => setMenu(false));

  // Scroll progress and the timeline rail
  const bar = $('.progress'), line = $('#timeline');
  let queued = false;
  const onScroll = () => {
    queued = false;
    const max = root.scrollHeight - innerHeight;
    bar.style.setProperty('--p', max > 0 ? Math.min(1, scrollY / max) : 0);
    root.classList.toggle('scrolled', scrollY > 8);
    if (line) {
      const r = line.getBoundingClientRect();
      line.style.setProperty('--t', Math.max(0, Math.min(1, (innerHeight * 0.7 - r.top) / r.height)));
    }
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener('resize', onScroll);
  onScroll();

  // Reveals
  const seen = new IntersectionObserver(entries => {
    let n = 0;
    for (const e of entries) if (e.isIntersecting) {
      e.target.style.setProperty('--d', Math.min(n++, 5) * 0.07 + 's');
      e.target.classList.add('in');
      seen.unobserve(e.target);
    }
  }, { rootMargin: '0px 0px -8% 0px' });
  $$('.rv').forEach(el => seen.observe(el));

  // Filters (publications)
  $$('.filters').forEach(group => {
    const scope = group.closest('section');
    group.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      $$('button', group).forEach(x => x.setAttribute('aria-pressed', x === b));
      $$('article[data-tags]', scope).forEach(a => {
        a.hidden = !!b.dataset.filter && a.dataset.tags !== b.dataset.filter;
        a.classList.add('in');
      });
    });
  });

  // Copy BibTeX
  $$('[data-copy]').forEach(b => {
    const label = b.textContent;
    b.addEventListener('click', async () => {
      let ok = true;
      try { await navigator.clipboard.writeText(b.dataset.copy); }
      catch (e) {
        const t = document.createElement('textarea');
        t.value = b.dataset.copy;
        document.body.append(t);
        t.select();
        ok = document.execCommand('copy');
        t.remove();
      }
      b.textContent = ok ? 'Copied' : 'Copy failed';
      setTimeout(() => { b.textContent = label; }, 1800);
    });
  });

  // Interests map
  const map = $('#map');
  if (map) {
    const svg = $('svg', map), btns = $$('[data-topic]', map), items = $$('[data-topics]', map);
    const ids = i => i.dataset.topics.split(' ');
    let pinned = '';
    const draw = () => {
      const o = map.getBoundingClientRect();
      const left = btns.map(b => { const r = b.getBoundingClientRect(); return [r.right - o.left + 22, r.top + r.height / 2 - o.top]; });
      const right = items.map(i => { const r = i.getBoundingClientRect(); return [r.left - o.left - 20, r.top + r.height / 2 - o.top]; });
      const dot = (p, ref) => `<circle ${ref} cx="${p[0]}" cy="${p[1]}" r="3.5"/>`;
      svg.innerHTML = btns.map((b, t) => items.map((it, n) => {
        if (!ids(it).includes(b.dataset.topic)) return '';
        const [x1, y1] = left[t], [x2, y2] = right[n], m = (x1 + x2) / 2;
        return `<path data-t="${b.dataset.topic}" data-n="${n}" d="M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}"/>`;
      }).join('')).join('') + left.map((p, t) => dot(p, `data-t="${btns[t].dataset.topic}"`)).join('') + right.map((p, n) => dot(p, `data-n="${n}"`)).join('');
      show(pinned);
    };
    // Highlight one topic, or the topics behind one item (n >= 0). With neither, show every link.
    const show = (id, n = -1) => {
      const topicOn = t => n >= 0 ? ids(items[n]).includes(t) : t === id;
      const itemOn = k => n >= 0 ? k === n : !!id && ids(items[k]).includes(id);
      map.classList.toggle('active', !!id || n >= 0);
      btns.forEach(b => {
        b.parentElement.classList.toggle('on', topicOn(b.dataset.topic));
        b.setAttribute('aria-pressed', b.dataset.topic === pinned);
      });
      items.forEach((i, k) => i.classList.toggle('on', itemOn(k)));
      $$('path', svg).forEach(p => p.classList.toggle('on', topicOn(p.dataset.t) && itemOn(+p.dataset.n)));
      $$('circle', svg).forEach(c => c.classList.toggle('on', c.dataset.t ? topicOn(c.dataset.t) : itemOn(+c.dataset.n)));
    };
    const hover = (el, fn) => {
      el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') fn(); });
      el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') show(pinned); });
    };
    btns.forEach(b => {
      b.addEventListener('click', () => { pinned = pinned === b.dataset.topic ? '' : b.dataset.topic; show(pinned); });
      hover(b, () => show(b.dataset.topic));
    });
    items.forEach((i, n) => hover(i, () => show('', n)));
    new ResizeObserver(draw).observe(map);
    document.fonts.ready.then(draw);
  }

  // Project previews
  const stage = $('.stage');
  if (stage) {
    const links = $$('.showcase a'), pics = $$('img', stage);
    const pick = i => {
      links.forEach((a, k) => a.classList.toggle('on', k === i));
      pics.forEach((p, k) => p.classList.toggle('on', k === i));
    };
    links.forEach((a, i) => ['pointerenter', 'focus'].forEach(ev => a.addEventListener(ev, () => pick(i))));
    pick(0);
  }

  // Gallery strip
  const strip = $('.strip');
  if (strip) $$('.strip-nav button').forEach(b => b.addEventListener('click', () =>
    strip.scrollBy({ left: b.dataset.dir * strip.clientWidth * 0.7, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })));

  // Photo viewer: browse the photos that belong together with the buttons or arrow keys
  const photos = $$('.photo');
  if (photos.length) {
    const d = document.createElement('dialog');
    d.innerHTML = '<div class="viewer-bar"><p aria-live="polite"></p><button type="button" data-step="-1">Previous</button><button type="button" data-step="1">Next</button><button type="button" data-close>Close</button></div>';
    d.setAttribute('aria-label', 'Photo viewer');
    document.body.append(d);
    let set = [], at = 0;
    const view = i => {
      at = (i + set.length) % set.length;
      const alt = $('img', set[at]).alt, big = new Image();
      Object.assign(big, { src: set[at].dataset.full, alt });
      $('img', d)?.remove();
      d.prepend(big);
      $('p', d).textContent = set.length > 1 ? `${alt} (${at + 1} of ${set.length})` : alt;
      $$('[data-step]', d).forEach(b => { b.hidden = set.length < 2; });
    };
    d.addEventListener('click', e => {
      const step = e.target.dataset.step;
      if (step) view(at + +step);
      else if (e.target === d || 'close' in e.target.dataset) d.close();
    });
    d.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') view(at + 1);
      if (e.key === 'ArrowLeft') view(at - 1);
    });
    photos.forEach(p => p.addEventListener('click', () => {
      set = $$('.photo', p.closest('.mosaic, .strip, .project-body'));
      view(set.indexOf(p));
      d.showModal();
    }));
  }

  // Section links on long pages
  const sub = $('.subnav');
  if (sub) {
    const links = $$('a', sub), row = $('.wrap', sub);
    const spy = new IntersectionObserver(entries => entries.forEach(e => {
      const a = links.find(l => l.hash === '#' + e.target.id);
      if (!e.isIntersecting) { a.removeAttribute('aria-current'); return; }
      a.setAttribute('aria-current', 'true');
      row.scrollTo({ left: a.offsetLeft - 40 });
    }), { rootMargin: '-35% 0px -64% 0px' });
    links.forEach(a => spy.observe($(a.hash)));
  }
})();
