(() => {
  const busyElsewhere = target => Boolean(document.querySelector('dialog[open]')) ||
    (target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="slider"], [role="tab"], [role="menu"], .editor')));

  // Mouse wheel and trackpad. The first nudge of a scroll moves one photo. Keeping the scroll going moves steadily
  // through more, but each one takes real distance and time, and nothing is saved up, so it stops when you stop.
  // A trackpad keeps sending ever smaller movements after a flick; those fading ones are ignored.
  const FIRST_STEP = 30, NEXT_STEP = 300, STEP_MS = 170, QUIET_MS = 180;
  const followWheel = (container, controls, move) => {
    let sum = 0, steps = 0, peak = 0, direction = 0, lastEvent = -Infinity, lastStep = -Infinity;
    addEventListener('wheel', event => {
      if (event.ctrlKey || event.shiftKey || event.defaultPrevented || controls.hidden || busyElsewhere(event.target)) return;
      // On a window too short for the page, scrolling away from the photo still scrolls the page.
      const page = document.scrollingElement;
      const pageScrolls = page.scrollHeight > page.clientHeight + 1 && getComputedStyle(page).overflowY !== 'hidden' && getComputedStyle(document.body).overflowY !== 'hidden';
      if (pageScrolls && !(event.target instanceof Node && (container.contains(event.target) || controls.contains(event.target)))) return;
      const unit = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? innerHeight : 1;
      const delta = (Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY) * unit;
      if (!delta) return;
      event.preventDefault();
      const now = event.timeStamp, size = Math.abs(delta);
      if (now - lastEvent > QUIET_MS || Math.sign(delta) !== direction) { sum = 0; steps = 0; peak = 0; direction = Math.sign(delta); }
      lastEvent = now;
      peak = Math.max(size, peak * .985);
      if (steps && size < peak * .5) return;
      const needed = steps ? NEXT_STEP : FIRST_STEP;
      sum = Math.min(needed, sum + size);
      if (sum < needed || now - lastStep < STEP_MS) return;
      sum = 0; steps++; lastStep = now;
      move(direction);
    }, { passive: false });
  };

  const makeCarousel = (container, selector, label, { wholePage = false } = {}) => {
    if (!container || container.dataset.pageCarouselReady === 'true') return;
    container.dataset.pageCarouselReady = 'true';
    const items = () => [...container.querySelectorAll(selector)];
    const controls = document.createElement('div');
    controls.className = 'page-carousel-controls';
    controls.setAttribute('aria-label', `${label} pages`);
    const previous = document.createElement('button');
    previous.type = 'button';
    previous.className = 'button carousel-arrow';
    previous.textContent = '← Previous';
    previous.setAttribute('aria-label', `Previous ${label.toLowerCase()}`);
    const count = document.createElement('span');
    count.className = 'carousel-count';
    count.setAttribute('aria-live', 'polite');
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'button carousel-arrow';
    next.textContent = 'Next →';
    next.setAttribute('aria-label', `Next ${label.toLowerCase()}`);
    controls.append(previous, count, next);
    container.insertAdjacentElement('afterend', controls);
    let index = 0;

    const render = () => {
      const all = items();
      const available = all.filter(item => !item.hidden);
      if (index >= available.length) index = Math.max(0, available.length - 1);
      all.forEach(item => {
        const current = available[index] === item;
        item.dataset.pageCurrent = String(current);
        item.setAttribute('aria-hidden', String(!current));
      });
      controls.hidden = available.length < 2;
      count.textContent = available.length ? `${index + 1} of ${available.length}` : '';
    };
    // Going past either end wraps around.
    const move = delta => {
      const total = items().filter(item => !item.hidden).length;
      if (total < 2) return;
      index = (index + delta + total) % total;
      container.dataset.slideFrom = delta < 0 ? 'left' : 'right';
      render();
    };
    previous.addEventListener('click', () => move(-1));
    next.addEventListener('click', () => move(1));
    // The gallery answers the arrow keys anywhere on its page; other carousels only while their buttons have focus.
    const keys = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
    (wholePage ? document : controls).addEventListener('keydown', event => {
      const delta = keys[event.key];
      if (!delta || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || controls.hidden) return;
      if (busyElsewhere(event.target)) return;
      event.preventDefault();
      move(delta);
    });
    if (wholePage) followWheel(container, controls, move);
    container.addEventListener('touchstart', event => {
      container.dataset.swipeX = String(event.changedTouches[0]?.clientX ?? '');
    }, { passive: true });
    container.addEventListener('touchend', event => {
      const start = Number(container.dataset.swipeX);
      const end = event.changedTouches[0]?.clientX;
      if (Number.isFinite(start) && Number.isFinite(end) && Math.abs(end - start) > 45) move(end < start ? 1 : -1);
    }, { passive: true });
    new MutationObserver(render).observe(container, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
    render();
  };

  const gallery = document.querySelector('.gallery-grid');
  makeCarousel(gallery, 'figure', 'Gallery photos', { wholePage: true });
  // Fetch the other photos once the page is up, so quick browsing never lands on an empty frame.
  if (gallery) addEventListener('load', () => { for (const img of gallery.querySelectorAll('img')) img.loading = 'eager'; }, { once: true });
  const infoGrid = document.querySelector('.page-content > .info-grid');
  makeCarousel(infoGrid, '.info-card', 'Studio details');
})();
