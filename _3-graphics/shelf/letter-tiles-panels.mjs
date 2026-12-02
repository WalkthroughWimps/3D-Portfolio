const compactQuery = window.matchMedia('(max-width: 820px)');
const root = document.documentElement;
let lastInputType = 'keyboard';

const panels = [
  createPanel('recent-words-panel', 'recent-words-content'),
  createPanel('mouse-guide-panel', 'mouse-guide-content')
].filter(Boolean);

function createPanel(panelId, contentId) {
  const panel = document.getElementById(panelId);
  const content = document.getElementById(contentId);
  const trigger = panel?.querySelector('.side-panel-tab');
  if (!panel || !content || !trigger) return null;
  return { panel, content, trigger, timer: 0, pinned: false, open: false, suppressFocus: false, mouseFocus: false };
}

function dispatchChange(reason, panel = null) {
  requestAnimationFrame(() => {
    document.dispatchEvent(new CustomEvent('letter-panels-change', {
      detail: {
        compact: compactQuery.matches,
        reason,
        recentOpen: panels[0]?.open ?? false,
        guideOpen: panels[1]?.open ?? false,
        panel: panel?.panel.id ?? null
      }
    }));
  });
}

function setOpen(state, open, reason = 'state') {
  if (!state || state.open === open) return;
  state.open = open;
  state.panel.dataset.open = String(open);
  state.content.inert = compactQuery.matches && !open;
  state.content.setAttribute('aria-hidden', String(compactQuery.matches && !open));
  state.trigger.setAttribute('aria-expanded', String(open));
  state.trigger.setAttribute('aria-label', `${open ? 'Hide' : 'Show'} ${state.panel.id === 'recent-words-panel' ? 'recent words' : 'mouse commands'}`);
  dispatchChange(reason, state);
}

function cancelHide(state) {
  window.clearTimeout(state.timer);
  state.timer = 0;
}

function focusKeepsOpen(state) {
  const active = document.activeElement;
  return state.panel.contains(active) && !(state.mouseFocus && active === state.trigger);
}

function scheduleHide(state, reason) {
  cancelHide(state);
  state.timer = window.setTimeout(() => {
    state.timer = 0;
    if (!state.pinned && !focusKeepsOpen(state)) setOpen(state, false, reason);
  }, 1200);
}

function syncBreakpoint(reason = 'breakpoint') {
  const compact = compactQuery.matches;
  root.dataset.compactPanels = String(compact);
  for (const state of panels) {
    cancelHide(state);
    state.pinned = false;
    state.mouseFocus = false;
    if (compact) {
      setOpen(state, false, reason);
      state.content.inert = true;
      state.content.setAttribute('aria-hidden', 'true');
      state.trigger.setAttribute('aria-expanded', 'false');
    } else {
      state.open = false;
      delete state.panel.dataset.open;
      state.content.inert = false;
      state.content.setAttribute('aria-hidden', 'false');
      state.trigger.setAttribute('aria-expanded', 'false');
      state.trigger.setAttribute('aria-label', `Show ${state.panel.id === 'recent-words-panel' ? 'recent words' : 'mouse commands'}`);
    }
  }
  dispatchChange(reason);
}

for (const state of panels) {
  state.trigger.addEventListener('click', () => {
    if (!compactQuery.matches) return;
    cancelHide(state);
    if (lastInputType === 'mouse') {
      state.pinned = false;
      state.mouseFocus = document.activeElement === state.trigger;
      setOpen(state, true, 'mouse-activate');
    } else {
      state.mouseFocus = false;
      state.pinned = !state.pinned;
      setOpen(state, state.pinned, 'toggle');
    }
  });

  state.panel.addEventListener('pointerenter', () => {
    if (!compactQuery.matches) return;
    cancelHide(state);
    setOpen(state, true, 'pointer-enter');
  });
  state.panel.addEventListener('pointerleave', event => {
    if (!compactQuery.matches || event.pointerType === 'touch') return;
    if (!state.pinned && !focusKeepsOpen(state)) scheduleHide(state, 'pointer-leave');
  });

  state.panel.addEventListener('focusin', event => {
    if (!compactQuery.matches) return;
    cancelHide(state);
    state.mouseFocus = lastInputType === 'mouse' && event.target === state.trigger;
    if (!state.suppressFocus) setOpen(state, true, 'focus-enter');
  });
  state.panel.addEventListener('focusout', () => {
    if (!compactQuery.matches) return;
    queueMicrotask(() => {
      if (!state.panel.contains(document.activeElement)) {
        state.suppressFocus = false;
        state.mouseFocus = false;
        if (!state.pinned) scheduleHide(state, 'focus-leave');
      }
    });
  });

  state.panel.addEventListener('transitionend', event => {
    if (event.target === state.panel && event.propertyName === 'transform') dispatchChange('transition-end', state);
  });
}

document.addEventListener('pointerdown', event => {
  lastInputType = event.pointerType || 'mouse';
  if (!compactQuery.matches) return;
  for (const state of panels) {
    if (state.panel.contains(event.target)) continue;
    cancelHide(state);
    state.pinned = false;
    setOpen(state, false, 'outside-pointer');
  }
});

document.addEventListener('keydown', event => {
  lastInputType = 'keyboard';
  if (event.key !== 'Escape' || !compactQuery.matches) return;
  const active = panels.find(state => state.panel.contains(document.activeElement));
  for (const state of panels) {
    cancelHide(state);
    state.pinned = false;
    state.mouseFocus = false;
    setOpen(state, false, 'escape');
  }
  if (active) {
    active.suppressFocus = true;
    active.trigger.focus({ preventScroll: true });
  }
});

compactQuery.addEventListener('change', () => syncBreakpoint());
syncBreakpoint('initial');
