/* Shared voice preference: only recognisable, on-device masculine UK voices. */
(function (root) {
  'use strict';
  const british = /^en[-_]GB$/i;
  const male = /\b(?:male|daniel|oliver|arthur|george|ryan|thomas|james|harry|alfie|ethan|noah|adrian|reginald|albert)\b/i;
  const quality = /premium|enhanced|neural|natural/i;
  function list(synthesis) {
    return Array.from(synthesis?.getVoices?.() || [])
      .filter(voice => british.test(voice.lang) && voice.localService === true && male.test(voice.name))
      .sort((a, b) => Number(quality.test(b.name)) - Number(quality.test(a.name)));
  }
  root.MonseAshVoice = Object.freeze({list});
})(globalThis);
