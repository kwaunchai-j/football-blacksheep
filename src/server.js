require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');

const db = require('./db');
const registerSocketHandlers = require('./socketHandlers');

const corsOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const app = express();
if (corsOrigins.length > 0) {
  app.use(cors({ origin: corsOrigins }));
}
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/api/leaderboard', async (req, res) => {
  try {
    const leaderboard = await db.getLeaderboard();
    res.json({ leaderboard });
  } catch (err) {
    console.error('Failed to load leaderboard:', err.message);
    res.status(500).json({ error: 'ไม่สามารถโหลดตารางคะแนนได้' });
  }
});

function requireAdmin(req, res, next) {
  const adminKey = process.env.ADMIN_KEY;
  if (!adminKey) {
    return res.status(500).json({ error: 'เซิร์ฟเวอร์ยังไม่ได้กำหนด ADMIN_KEY' });
  }
  if (req.get('x-admin-key') !== adminKey) {
    return res.status(401).json({ error: 'ไม่มีสิทธิ์เข้าถึงส่วนนี้' });
  }
  next();
}

const ENTITY_TYPES = ['player', 'club', 'national_team', 'tournament', 'stadium', 'coach', 'position', 'rule'];
const DIFFICULTIES = ['ง่าย', 'กลาง', 'ยาก'];

app.get('/api/entities', requireAdmin, async (req, res) => {
  try {
    const entities = await db.getAllEntities();
    res.json({ entities });
  } catch (err) {
    console.error('Failed to load entities:', err.message);
    res.status(500).json({ error: 'ไม่สามารถโหลดรายการได้' });
  }
});

app.post('/api/entities', requireAdmin, async (req, res) => {
  try {
    const entityType = String(req.body.entityType || '').trim();
    const nameEn = String(req.body.nameEn || '').trim();
    const nameTh = String(req.body.nameTh || '').trim();
    const category = String(req.body.category || '').trim();
    const difficulty = String(req.body.difficulty || 'กลาง').trim();
    if (!ENTITY_TYPES.includes(entityType)) {
      return res.status(400).json({ error: 'entityType ไม่ถูกต้อง' });
    }
    if (!nameEn || !nameTh) {
      return res.status(400).json({ error: 'กรุณากรอกชื่อ EN และ TH ให้ครบ' });
    }
    if (!DIFFICULTIES.includes(difficulty)) {
      return res.status(400).json({ error: 'difficulty ไม่ถูกต้อง' });
    }
    const entity = await db.insertEntity({ entityType, nameEn, nameTh, category: category || null, difficulty });
    res.status(201).json({ entity });
  } catch (err) {
    console.error('Failed to insert entity:', err.message);
    res.status(500).json({ error: 'เพิ่มรายการไม่สำเร็จ' });
  }
});

app.delete('/api/entities/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'id ไม่ถูกต้อง' });
    }
    await db.deleteEntity(id);
    res.status(204).end();
  } catch (err) {
    console.error('Failed to delete entity:', err.message);
    res.status(500).json({ error: 'ลบรายการไม่สำเร็จ (อาจถูกใช้อยู่ในคู่)' });
  }
});

app.get('/api/entity-pairs', requireAdmin, async (req, res) => {
  try {
    const entityPairs = await db.getAllEntityPairs();
    res.json({ entityPairs });
  } catch (err) {
    console.error('Failed to load entity pairs:', err.message);
    res.status(500).json({ error: 'ไม่สามารถโหลดรายการคู่ได้' });
  }
});

app.post('/api/entity-pairs', requireAdmin, async (req, res) => {
  try {
    const entityAId = Number(req.body.entityAId);
    const entityBId = Number(req.body.entityBId);
    if (!Number.isInteger(entityAId) || !Number.isInteger(entityBId) || entityAId === entityBId) {
      return res.status(400).json({ error: 'กรุณาเลือก entity สองตัวที่ไม่ซ้ำกัน' });
    }
    const entityPair = await db.insertEntityPair({ entityAId, entityBId });
    res.status(201).json({ entityPair });
  } catch (err) {
    console.error('Failed to insert entity pair:', err.message);
    if (err.code === '23505') {
      return res.status(409).json({ error: 'คู่นี้มีอยู่แล้ว' });
    }
    res.status(500).json({ error: 'จับคู่ไม่สำเร็จ' });
  }
});

app.delete('/api/entity-pairs/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'id ไม่ถูกต้อง' });
    }
    await db.deleteEntityPair(id);
    res.status(204).end();
  } catch (err) {
    console.error('Failed to delete entity pair:', err.message);
    res.status(500).json({ error: 'ลบคู่ไม่สำเร็จ' });
  }
});

const server = http.createServer(app);
const io = new Server(server, corsOrigins.length > 0 ? { cors: { origin: corsOrigins } } : {});

registerSocketHandlers(io);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`เกมแกะดำฟุตบอล กำลังทำงานที่ http://localhost:${PORT}`);
});
