const blacksheepMode = require('./blacksheepMode');
const quizMode = require('./quizMode');
const whoamiMode = require('./whoamiMode');

// ทะเบียนโหมดเกม — เพิ่มโหมดใหม่ = สร้างไฟล์ใน modes/ แล้วมาลงทะเบียนที่นี่
// ทุกโหมดต้องมี: REVEAL_STATUS, startRound(room), handlePlayerRemoved(room, pid)
const modes = {
  blacksheep: blacksheepMode,
  quiz: quizMode,
  whoami: whoamiMode,
};

function getMode(name) {
  return modes[name] || modes.blacksheep;
}

module.exports = { modes, getMode, blacksheepMode, quizMode, whoamiMode };
