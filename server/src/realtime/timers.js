// ชนิดของตัวจับเวลาฝั่ง server (หนึ่งตัวต่อหนึ่งห้อง ยกเว้น DISCONNECT ที่เป็นหนึ่งตัวต่อผู้เล่น)
const TIMER = {
  CLUE: 'clue', // โหมดแกะดำ: หมดเวลาต่อตาให้คำใบ้
  READY: 'ready', // ทุกโหมด: หมดเวลารอทุกคนกดพร้อมเล่นรอบถัดไป
  QUIZ_QUESTION: 'quizQuestion', // โหมดทายคำถาม: หมดเวลาต่อข้อ
  QUIZ_REVEAL: 'quizReveal', // โหมดทายคำถาม: โชว์เฉลยแล้วไปข้อถัดไปอัตโนมัติ
  WHOAMI_TURN: 'whoamiTurn', // โหมดใครคือใคร: หมดเวลาต่อตา (ไม่ถาม/ไม่ทาย/ไม่ตอบ)
  DISCONNECT: 'disconnect', // ทุกโหมด: grace period ก่อนตัดคนที่เน็ตหลุดออกจากห้องจริง
};

// ตัวจับเวลาที่ผูกกับ "รอบที่กำลังเล่น" — ต้องเคลียร์พร้อมกันทุกครั้งที่รอบจบ/ถูกยกเลิก
const ROUND_TIMERS = [TIMER.CLUE, TIMER.READY, TIMER.QUIZ_QUESTION, TIMER.QUIZ_REVEAL, TIMER.WHOAMI_TURN];

// เก็บ setTimeout ทั้งหมดไว้ที่เดียว กัน timer ค้างซ้อนกันจนเกมเดินเองสองครั้ง
// ทุก schedule จะเคลียร์ตัวเดิมของ key เดียวกันให้อัตโนมัติ
class TimerRegistry {
  constructor() {
    this.timers = new Map(); // key -> Timeout
  }

  static key(type, code, pid) {
    return pid ? `${type}:${code}:${pid}` : `${type}:${code}`;
  }

  schedule(type, code, delayMs, callback, pid) {
    const key = TimerRegistry.key(type, code, pid);
    this.clear(type, code, pid);
    const timer = setTimeout(() => {
      this.timers.delete(key);
      callback();
    }, delayMs);
    this.timers.set(key, timer);
  }

  clear(type, code, pid) {
    const key = TimerRegistry.key(type, code, pid);
    const timer = this.timers.get(key);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(key);
    }
  }

  clearRoundTimers(code) {
    for (const type of ROUND_TIMERS) {
      this.clear(type, code);
    }
  }
}

module.exports = { TIMER, TimerRegistry };
