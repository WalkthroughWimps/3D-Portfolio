// Labs only: lets a visitor try the gallery with their own photos.
// Photos are resized in the browser and kept in this browser's IndexedDB; nothing is uploaded.
(() => {
  'use strict';
  const DB_NAME = 'cake-labs-gallery', STORE = 'photos', MAX_PHOTOS = 12, MAX_EDGE = 1600, MAX_FILE_BYTES = 25 * 1024 * 1024;

  function openDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath:'id', autoIncrement:true });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function withStore(mode, work) {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode), result = work(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(result?.result ?? result);
        tx.onerror = tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
  }
  const listPhotos = () => withStore('readonly', store => store.getAll());
  const addPhoto = record => withStore('readwrite', store => store.add(record));
  const removePhoto = id => withStore('readwrite', store => store.delete(id));
  const clearPhotos = () => withStore('readwrite', store => store.clear());

  // Re-encode through a canvas: keeps storage small and drops camera metadata such as GPS location.
  async function resize(file) {
    const bitmap = await createImageBitmap(file, { imageOrientation:'from-image' });
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.86));
    if (!blob) throw new Error('This browser could not convert that image.');
    return blob;
  }

  function init() {
    if (document.body?.dataset.page !== 'gallery') return;
    const grid = document.querySelector('.gallery-grid');
    if (!grid || grid.dataset.labsGalleryReady === 'true') return;
    grid.dataset.labsGalleryReady = 'true';
    const samples = [...grid.querySelectorAll('figure')];
    const urls = new Map();

    const panel = document.createElement('section');
    panel.className = 'labs-gallery-tools';
    panel.setAttribute('aria-label', 'Try the gallery with your own photos');
    const input = Object.assign(document.createElement('input'), { type:'file', accept:'image/*', multiple:true, hidden:true, id:'labs-gallery-input' });
    const add = Object.assign(document.createElement('button'), { type:'button', className:'button labs-gallery-add', textContent:'Add your photos' });
    const removeCurrent = Object.assign(document.createElement('button'), { type:'button', className:'labs-gallery-link', textContent:'Remove this photo', hidden:true });
    const removeAll = Object.assign(document.createElement('button'), { type:'button', className:'labs-gallery-link', textContent:'Remove all my photos', hidden:true });
    const note = Object.assign(document.createElement('p'), { className:'labs-gallery-note' });
    note.setAttribute('role', 'status');
    const buttons = document.createElement('div');
    buttons.className = 'labs-gallery-buttons';
    buttons.append(add, removeCurrent, removeAll);
    panel.append(input, buttons, note);
    (document.querySelector('.page-actions') || grid.parentElement.lastElementChild).insertAdjacentElement('beforebegin', panel);

    const defaultNote = 'Try it with your own cake photos. They stay in this browser and are never uploaded.';
    function render(photos, message) {
      for (const figure of grid.querySelectorAll('figure[data-labs-photo]')) {
        if (!photos.some(photo => String(photo.id) === figure.dataset.labsPhoto)) {
          URL.revokeObjectURL(urls.get(figure.dataset.labsPhoto)); urls.delete(figure.dataset.labsPhoto); figure.remove();
        }
      }
      photos.forEach((photo, index) => {
        const key = String(photo.id);
        if (grid.querySelector(`figure[data-labs-photo="${key}"]`)) return;
        const url = URL.createObjectURL(photo.blob); urls.set(key, url);
        const figure = document.createElement('figure'); figure.dataset.labsPhoto = key;
        const img = Object.assign(document.createElement('img'), { src:url, alt:`Your cake photo ${index + 1}`, loading:index === 0 ? 'eager' : 'lazy', decoding:'async' });
        figure.append(img);
        grid.insertBefore(figure, samples[0] || null);
      });
      // Your photos replace the sample photos while any are saved.
      for (const figure of samples) figure.hidden = photos.length > 0;
      removeAll.hidden = photos.length === 0;
      removeCurrent.hidden = photos.length === 0;
      add.disabled = photos.length >= MAX_PHOTOS;
      note.textContent = message || (photos.length
        ? `Showing your ${photos.length === 1 ? 'photo' : `${photos.length} photos`} in place of the samples. ${photos.length >= MAX_PHOTOS ? `That is the ${MAX_PHOTOS}-photo limit. ` : ''}${photos.length === 1 ? 'It stays' : 'They stay'} in this browser only.`
        : defaultNote);
    }
    const refresh = async message => {
      try { render(await listPhotos(), message); }
      catch { note.textContent = 'This browser is blocking local storage, so photos cannot be added here.'; add.disabled = true; }
    };

    add.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const files = [...input.files]; input.value = '';
      if (!files.length) return;
      const existing = (await listPhotos()).length;
      const room = MAX_PHOTOS - existing;
      const skipped = [];
      add.disabled = true; note.textContent = 'Adding your photos…';
      for (const file of files.slice(0, Math.max(0, room))) {
        if (!file.type.startsWith('image/') || file.size > MAX_FILE_BYTES) { skipped.push(file.name); continue; }
        try { await addPhoto({ blob:await resize(file), added:Date.now() }); }
        catch { skipped.push(file.name); }
      }
      const overLimit = Math.max(0, files.length - Math.max(0, room));
      const problems = [skipped.length && `${skipped.length} file${skipped.length === 1 ? '' : 's'} could not be read as photos`, overLimit && `${overLimit} went past the ${MAX_PHOTOS}-photo limit`].filter(Boolean);
      await refresh();
      if (problems.length) note.textContent += ` (${problems.join('; ')}.)`;
    });
    removeCurrent.addEventListener('click', async () => {
      const current = grid.querySelector('figure[data-labs-photo][data-page-current="true"]');
      if (!current) { note.textContent = 'Go to one of your photos to remove it.'; return; }
      await removePhoto(Number(current.dataset.labsPhoto));
      await refresh();
    });
    removeAll.addEventListener('click', async () => { await clearPhotos(); await refresh(); });
    refresh();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once:true });
  else init();
})();
