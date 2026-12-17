'use strict';
// Keep this stage characterization separately discoverable by CI. It is not
// the full official Shaosong campaign, or a pass for resuming the old choice.
process.argv.push('--song-history-stage-only');
require('./smoke-referee-first-play-composite');
