import express from 'express';
import Database from 'better-sqlite3';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const port = Number(process.env.PORT || 3000);
const dataDir = process.env.DATA_DIR || './data';
const homeserver = process.env.MATRIX_HOMESERVER;
if (!homeserver) throw new Error('MATRIX_HOMESERVER is required');
mkdirSync(path.join(dataDir, 'images'), { recursive: true });
const db = new Database(path.join(dataDir, 'nft.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`CREATE TABLE IF NOT EXISTS collections (id TEXT PRIMARY KEY, name TEXT NOT NULL, creator TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tokens (id TEXT PRIMARY KEY, collection_id TEXT NOT NULL REFERENCES collections(id), name TEXT NOT NULL, description TEXT NOT NULL, image TEXT, owner TEXT NOT NULL, creator TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS transfers (id TEXT PRIMARY KEY, token_id TEXT NOT NULL REFERENCES tokens(id), sender TEXT NOT NULL, recipient TEXT NOT NULL, created_at TEXT NOT NULL);`);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));
app.get('/health', (_req, res) => res.json({ ok: true }));
app.use(async (req, res, next) => {
  const token = /^Bearer (.+)$/.exec(req.header('authorization') || '')?.[1];
  if (!token) { res.status(401).json({ error: 'Matrix access token required' }); return; }
  try {
    const response = await fetch(new URL('/_matrix/client/v3/account/whoami', homeserver), { headers: { authorization: `Bearer ${token}` } });
    if (!response.ok) throw new Error('Invalid Matrix token');
    const body = await response.json() as { user_id?: string };
    if (!body.user_id?.startsWith('@')) throw new Error('Invalid Matrix user');
    res.locals.userId = body.user_id;
    next();
  } catch { res.status(401).json({ error: 'Matrix authentication failed' }); }
});
const valid = (value: unknown, max = 120): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const matrixId = (value: unknown): value is string => valid(value, 255) && /^@[^:\s]+:[^\s]+$/.test(value);
app.post('/collections', (req, res) => {
  if (!valid(req.body.name)) { res.status(400).json({ error: 'name required' }); return; }
  const row = { id: randomUUID(), name: req.body.name.trim(), creator: res.locals.userId, created_at: new Date().toISOString() };
  db.prepare('INSERT INTO collections VALUES (@id,@name,@creator,@created_at)').run(row);
  res.status(201).json(row);
});
app.get('/collections', (_req, res) => res.json(db.prepare('SELECT * FROM collections ORDER BY created_at DESC').all()));
app.post('/collections/:id/tokens', (req, res) => {
  const collection = db.prepare('SELECT * FROM collections WHERE id = ?').get(req.params.id) as { creator: string } | undefined;
  if (!collection) { res.status(404).json({ error: 'Collection not found' }); return; }
  if (collection.creator !== res.locals.userId) { res.status(403).json({ error: 'Only creator may mint' }); return; }
  if (!valid(req.body.name) || (req.body.description !== undefined && typeof req.body.description !== 'string')) { res.status(400).json({ error: 'Invalid metadata' }); return; }
  const row = { id: randomUUID(), collection_id: req.params.id, name: req.body.name.trim(), description: String(req.body.description || '').slice(0, 4000), image: null, owner: res.locals.userId, creator: res.locals.userId, created_at: new Date().toISOString() };
  db.prepare('INSERT INTO tokens VALUES (@id,@collection_id,@name,@description,@image,@owner,@creator,@created_at)').run(row);
  res.status(201).json(row);
});
app.get('/tokens/mine', (_req, res) => res.json(db.prepare('SELECT * FROM tokens WHERE owner = ? ORDER BY created_at DESC').all(res.locals.userId)));
app.get('/tokens/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM tokens WHERE id = ?').get(req.params.id);
  if (!row) { res.status(404).json({ error: 'Token not found' }); return; }
  res.json(row);
});
const upload = multer({ dest: path.join(dataDir, 'images'), limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (_req, file, cb) => cb(null, ['image/png','image/jpeg','image/webp'].includes(file.mimetype)) });
app.post('/tokens/:id/image', upload.single('image'), (req, res) => {
  const token = db.prepare('SELECT owner FROM tokens WHERE id = ?').get(req.params.id) as { owner: string } | undefined;
  if (!token) { res.status(404).json({ error: 'Token not found' }); return; }
  if (token.owner !== res.locals.userId) { res.status(403).json({ error: 'Not owner' }); return; }
  if (!req.file) { res.status(400).json({ error: 'PNG, JPEG or WebP image required' }); return; }
  const image = `/images/${req.file.filename}`;
  db.prepare('UPDATE tokens SET image = ? WHERE id = ?').run(image, req.params.id);
  res.json({ image });
});
app.use('/images', express.static(path.join(dataDir, 'images'), { immutable: true, maxAge: '1y' }));
app.post('/tokens/:id/transfer', (req, res) => {
  if (!matrixId(req.body.recipient)) { res.status(400).json({ error: 'Valid Matrix recipient required' }); return; }
  const token = db.prepare('SELECT owner FROM tokens WHERE id = ?').get(req.params.id) as { owner: string } | undefined;
  if (!token) { res.status(404).json({ error: 'Token not found' }); return; }
  if (token.owner !== res.locals.userId) { res.status(403).json({ error: 'Not owner' }); return; }
  const transfer = { id: randomUUID(), token_id: req.params.id, sender: res.locals.userId, recipient: req.body.recipient, created_at: new Date().toISOString() };
  db.transaction(() => { db.prepare('UPDATE tokens SET owner = ? WHERE id = ?').run(transfer.recipient, transfer.token_id); db.prepare('INSERT INTO transfers VALUES (@id,@token_id,@sender,@recipient,@created_at)').run(transfer); })();
  res.json(transfer);
});
app.listen(port, '0.0.0.0', () => console.log(`NFT service listening on ${port}`));
