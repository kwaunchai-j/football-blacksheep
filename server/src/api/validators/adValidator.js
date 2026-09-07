const { ValidationError } = require('../../shared/errors');
const { MAX_PID_LENGTH } = require('../../game/constants');
const { asTrimmedString } = require('./common');

// ตั๋วเป็น hex ที่ server ออกให้เอง (generateSecretToken) — ปฏิเสธรูปแบบอื่นตั้งแต่ประตูแรก
// จะได้ไม่เอาค่าที่ผู้ใช้แต่งเองไปยิงฐานข้อมูล/ค้นใน Map โดยไม่จำเป็น
const TICKET_PATTERN = /^[a-f0-9]{16,128}$/;

function parseTicket(body = {}) {
  const ticket = asTrimmedString(body.ticket);
  if (!TICKET_PATTERN.test(ticket)) throw new ValidationError('ตั๋วรับรางวัลไม่ถูกต้อง');
  return ticket;
}

function parsePass(body = {}) {
  const pass = asTrimmedString(body.pass);
  if (!TICKET_PATTERN.test(pass)) throw new ValidationError('สิทธิ์สร้างห้องไม่ถูกต้อง');
  return pass;
}

// pid คือ session id ที่ client สุ่มเก็บใน localStorage เอง (ดู client/src/socket.js)
// ใช้กติกาความยาวเดียวกับฝั่ง realtime เพื่อไม่ให้สองทางเข้ารับค่าไม่เท่ากัน
function parsePid(body = {}) {
  const pid = asTrimmedString(body.pid);
  if (!pid || pid.length > MAX_PID_LENGTH) throw new ValidationError('เซสชันไม่ถูกต้อง กรุณารีเฟรชหน้า');
  return pid;
}

module.exports = { parseTicket, parsePass, parsePid };
