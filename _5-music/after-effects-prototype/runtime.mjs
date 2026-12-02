/** Development-only bridge for the pre-rendered Baby symbols prototype. */
export function createMusicAfterEffectsPrototype({ metadataUrl, videoUrl, createVideo } = {}) {
  const video = createVideo ? createVideo() : document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = videoUrl;
  video.setAttribute?.('aria-hidden', 'true');
  video.style.display = 'none';
  document.body.append(video);
  let metadata = null;
  let enabled = false;
  let disposed = false;
  const ready = fetch(metadataUrl).then(response => {
    if (!response.ok) throw new Error(`Prototype metadata request failed (${response.status})`);
    return response.json();
  }).then(value => { metadata = value; return value; });
  ready.catch(error => console.warn('[Music AE prototype] metadata unavailable', error));

  function isActive({ trackKey, playing, nowSec }) {
    const start = metadata?.excerpt.mediaOriginVisualSec;
    const active = enabled && !disposed && trackKey === 'baby' && metadata && video.readyState >= 2
      && Number.isFinite(nowSec) && nowSec >= start && nowSec < start + metadata.excerpt.durationSec;
    if (!active && !video.paused) video.pause();
    return !!active;
  }
  function draw(ctx, width, height, { playing, nowSec, playbackRate = 1 }) {
    if (!isActive({ trackKey: 'baby', playing: true, nowSec })) return false;
    const target = Math.max(0, nowSec - metadata.excerpt.mediaOriginVisualSec);
    if (Math.abs(video.currentTime - target) > 0.09) video.currentTime = Math.min(target, Math.max(0, metadata.excerpt.durationSec - 1 / metadata.excerpt.frameRate));
    video.playbackRate = playbackRate;
    if (playing && video.paused) video.play().catch(() => {});
    else if (!playing && !video.paused) video.pause();
    if (video.readyState >= 2) ctx.drawImage(video, 0, 0, width, height);
    return true;
  }
  function setEnabled(value) {
    enabled = !!value && !disposed;
    if (!enabled) video.pause();
    return { enabled, metadataReady: !!metadata, videoReady: video.readyState >= 2 };
  }
  function dispose() {
    disposed = true;
    enabled = false;
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.remove();
  }
  return { ready, isActive, draw, setEnabled, dispose, get metadata() { return metadata; } };
}
