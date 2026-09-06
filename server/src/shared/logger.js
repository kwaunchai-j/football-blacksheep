function format(level, args) {
  return [`[${new Date().toISOString()}] [${level}]`, ...args];
}

// wrapper บางๆ ครอบ console เพื่อให้โค้ดส่วนอื่นไม่ต้องเรียก console ตรงๆ
// (เปลี่ยนไปใช้ pino/winston ทีหลังได้โดยแก้ไฟล์เดียว)
const logger = {
  info: (...args) => console.log(...format('INFO', args)),
  warn: (...args) => console.warn(...format('WARN', args)),
  error: (...args) => console.error(...format('ERROR', args)),
};

module.exports = logger;
