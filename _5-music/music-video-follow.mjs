// Muted picture follows the recorded audio clock. Never change the audio or
// wait seconds for a large startup/decoder error to converge through speed alone.
// A jump inside the video can hang for good in Chrome while the 3D scene is drawing, but playing on from a
// decoded frame does not. So a small lag is made up by playing faster, and a hung jump is restarted from the top.
const CATCH_UP_SEC = 4;
const RESTART_CATCH_UP_SEC = 12;
const HUNG_SEEK_MS = 2500;

function hasData(video, time) {
  const ranges = video.buffered;
  for(let i = 0; i < (ranges?.length || 0); i++) if(ranges.start(i) <= time + .05 && ranges.end(i) >= time + .5) return true;
  return false;
}

export function followRecordedVideo(video, {targetTime, rate, playing, seek = false, nowMs}, state) {
  if(!video || !Number.isFinite(targetTime)) return;
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
  const target = Math.max(0, Math.min(duration, targetTime));
  const baseRate = Math.max(.0625, Math.min(16, rate || 1));
  const current = video.currentTime || 0;
  const drift = target - current;
  const setRate = value => { try{ video.playbackRate = value; }catch{} };
  const align = () => {
    try{ video.currentTime = target; state.lastSeekMs = nowMs; }catch{}
  };
  if(!playing || targetTime < 0 || targetTime >= duration){
    setRate(baseRate);
    try{ video.pause(); }catch{}
    // A song about to start waits on the video's first frame and catches up once it plays.
    const waitsAtStart = state.starting && drift > 0 && drift <= CATCH_UP_SEC;
    if(!video.seeking && !waitsAtStart && (seek || targetTime >= duration) && Math.abs(drift) > .015) align();
    return;
  }
  state.starting = false;
  if(video.seeking){
    setRate(baseRate);
    // Only a jump whose data has already arrived counts as hung; a slow connection is left alone.
    if(video.readyState >= 2 || !hasData(video, current)) state.hungSinceMs = null;
    else if(state.hungSinceMs == null) state.hungSinceMs = nowMs;
    else if(nowMs - state.hungSinceMs >= HUNG_SEEK_MS && typeof video.load === 'function'){
      state.hungSinceMs = null;
      state.restarted = target <= RESTART_CATCH_UP_SEC;
      try{ video.load(); if(!state.restarted) align(); video.play().catch(() => {}); }catch{}
    }
    return;
  }
  state.hungSinceMs = null;
  const decoded = !Number.isFinite(video.readyState) || video.readyState >= 2;
  const needsRecovery = decoded && Math.abs(drift) > .18
    && nowMs - (state.lastSeekMs ?? -Infinity) >= 1000;
  const catchUpLimit = state.restarted ? RESTART_CATCH_UP_SEC : CATCH_UP_SEC;
  if(drift > .18 && drift <= catchUpLimit){
    setRate(baseRate * (1 + Math.max(.3, Math.min(2, drift * 1.5))));
  } else if((seek && Math.abs(drift) > .015) || needsRecovery){
    state.restarted = false;
    align();
    setRate(baseRate);
  } else {
    const limit = baseRate * .06;
    const correction = Math.abs(drift) > .025 ? Math.max(-limit, Math.min(limit, drift * .5)) : 0;
    setRate(baseRate + correction);
  }
  if(video.paused && !video.ended){
    try{ video.play().catch(() => {}); }catch{}
  }
}
