// Preserve the authored meter poses and give its last closing segment time
// to settle. Time stays continuous when the user reverses the flip.
export function createMeterMotion(duration, closedKeyTime) {
    const tailStart = Math.min(duration, closedKeyTime + .32);
    const tailLength = tailStart - closedKeyTime;
    let time = 0;
    let opening = false;

    return {
        get time() { return time; },
        select(mode, instant = false) {
            opening = mode === 'audio';
            if(instant) time = opening ? duration : 0;
        },
        advance(delta, speed) {
            let elapsed = delta * speed;
            if(opening) {
                time = Math.min(duration, time + elapsed);
            } else if(time > closedKeyTime) {
                const linear = Math.min(elapsed, Math.max(0, time - tailStart));
                time -= linear;
                elapsed -= linear;
                if(elapsed > 0) {
                    const remaining = Math.sqrt((time - closedKeyTime) / tailLength) - elapsed / (2 * tailLength);
                    time = remaining > 0 ? closedKeyTime + tailLength * remaining * remaining : 0;
                }
            }
        }
    };
}
