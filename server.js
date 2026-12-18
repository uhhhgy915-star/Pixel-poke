// เซิร์ฟเวอร์เล็กๆ: เสิร์ฟหน้าเกม + ส่งต่อข้อความระหว่างผู้เล่น + เก็บอันดับ
const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || '';          // ตั้งค่าเพื่อเปิดคำสั่งแอดมินออนไลน์ (เว้นว่าง = ปิด)
const LB_FILE = path.join(__dirname, 'lb.json');
const MAX_PLAYERS = 40;

let lb = {};
try { lb = JSON.parse(fs.readFileSync(LB_FILE, 'utf8')); } catch (e) {}
let lbDirty = false;
setInterval(() => { if (lbDirty) { lbDirty = false; try { fs.writeFileSync(LB_FILE, JSON.stringify(lb)); } catch (e) {} } }, 10000);

const html = fs.readFileSync(path.join(__dirname, 'index.html'));
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
});

const wss = new WebSocketServer({ server, maxPayload: 8192 });
const clean = v => String(v).replace(/[<>&"'`\\]/g, '').slice(0, 24);
const sendLb = ws => ws.readyState === 1 && ws.send(JSON.stringify({ type: 'lbs', data: lb }));

wss.on('connection', ws => {
  if (wss.clients.size > MAX_PLAYERS) return ws.close();
  ws.pid = null; ws.isAdmin = false; ws.tokens = 60;
  sendLb(ws);
  ws.on('message', raw => {
    // จำกัดความถี่ ~40 ข้อความ/วินาทีต่อคน
    if (ws.tokens < 1) return; ws.tokens--;
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m !== 'object' || !/^[a-z0-9]{1,8}$/.test(m.id || '')) return;
    if (!ws.pid) ws.pid = m.id; else if (ws.pid !== m.id) return;   // กันปลอมเป็นคนอื่น
    if (m.type === 'hello') { ws.isAdmin = !!ADMIN_KEY && m.key === ADMIN_KEY; return; }
    if (m.type === 'lb') {
      const n = clean(m.name || ''), w = m.wins | 0;
      if (n && w >= 0 && w > (lb[n] || 0) - 0) { lb[n] = w; lbDirty = true; wss.clients.forEach(sendLb); }
      return;
    }
    if (m.type === 'adm' && !ws.isAdmin) return;
    const out = JSON.stringify(m);
    wss.clients.forEach(c => {
      if (c === ws || c.readyState !== 1) return;
      if (m.to && c.pid !== m.to) return;
      c.send(out);
    });
  });
});
setInterval(() => wss.clients.forEach(c => { c.tokens = 60; }), 1000);

server.listen(PORT, () => console.log('Pixel World on port ' + PORT));
