import { mountSettingsContextMenu } from '../panel-assembly/SettingsContextMenu.mjs';

/** General authoring tools use the same Constructor host on every main page. */
export function createGeneralConstructor({ root = document, stickyNotes } = {}) {
  const element = root.createElement('section');
  element.className = 'general-constructor';
  const appearance = root.createElement('section');
  appearance.dataset.sharedSettings = '';
  appearance.innerHTML = '<h3>Side panels</h3><label>Scrollbar thickness <output data-scrollbar-thickness>32 px</output><input type="range" min="12" max="64" step="1" aria-label="Scrollbar thickness" data-setting="interface.scrollbarThickness"></label>';
  element.append(appearance);
  if (stickyNotes?.constructorElement) {
    // The note owner exports anchors and content, rather than copied form values.
    stickyNotes.constructorElement.dataset.panel = 'sticky-notes';
    element.append(stickyNotes.constructorElement);
  }
  return element;
}

export function mountGeneralConstructorTransfer(element, stickyNotes) {
  return mountSettingsContextMenu(element, target => {
    if (!stickyNotes?.readBundle || !stickyNotes?.importBundle || !target.closest('.sticky-notes-constructor')) return null;
    return {
      label: 'Sticky notes', filename: 'sticky-notes.json',
      read: () => stickyNotes.readBundle(),
      apply: data => stickyNotes.importBundle(data)
    };
  });
}
