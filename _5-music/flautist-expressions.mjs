// Transcribed from Flautist.ixp. Each pair is [MIDI pitch, score onset in ms],
// including the project tempo map and clip offsets, before player calibration.
const expressions = {
  trill: {
    flute: [
      [74, 32871.603], [68, 36521.739], [78, 39130.435], [75, 45391.304],
      [67, 53219.429], [83, 76695.652], [79, 89219.429], [73, 97045.516],
      [81, 111590.772], [70, 114471.778], [70, 120732.648], [64, 136384.822]
    ],
    oboe: [[62, 36002.038], [58, 53219.429], [69, 92349.864], [76, 136384.822]],
    bassoon: [[58, 106508.04], [57, 108127.55], [45, 136384.822]]
  },
  vibrato: {
    flute: [
      [68, 29741.168], [72, 48264.436], [72, 49829.654], [72, 50621.943],
      [74, 50881.284], [75, 51139.606], [72, 51394.871], [74, 51654.212],
      [72, 52446.501], [70, 52704.823], [69, 52960.088], [81, 81393.342],
      [79, 82958.56], [79, 86088.995], [75, 90784.647], [69, 95480.299], [76, 100175.951]
    ],
    oboe: [[72, 84523.777], [74, 101741.168], [76, 128558.735]],
    horn: [[55, 72002.038], [55, 73307.914], [57, 76695.652], [60, 90782.609], [67, 103306.386]],
    'tenor-sax': [
      [60, 46956.522], [55, 65741.168], [55, 67047.045], [55, 68612.262],
      [57, 70436.821], [57, 75913.043], [56, 76173.913], [55, 76434.783],
      [54, 76695.652], [65, 104871.696], [61, 136384.822]
    ],
    bassoon: [[34, 76695.652], [55, 109734.693]]
  }
};

export function markFlautistExpressions(spans) {
  // Allow sub-millisecond quantization differences between the project and MIDI.
  for (const [expression, parts] of Object.entries(expressions)) {
    for (const [part, notes] of Object.entries(parts)) {
      for (const [pitch, onsetMs] of notes) {
        const matches = spans.filter(span =>
          span.part === part && span.note === pitch && Math.abs(span.startMs - onsetMs) < 1
        );
        if (matches.length === 1) matches[0].expression = expression;
      }
    }
  }
}
