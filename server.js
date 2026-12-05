require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { MongoClient, ObjectId } = require('mongodb');

const {
  MONGODB_URI,
  DB_NAME = 'christmas',
  PORT = 3000,
  REQUIRE_APPROVAL = 'false',
  ADMIN_CODE = '',
} = process.env;

const MAX_MESSAGE = 300;
const MAX_NAME = 30;
const needsApproval = REQUIRE_APPROVAL.toLowerCase() === 'true';

// The first 11 entries only send. From the 12th entry on, senders also receive.
const SEND_ONLY_COUNT = 11;

// Add words you want to reject, in lowercase.
const BLOCKED_WORDS = ['fuck', 'shit', 'bitch', 'putangina', 'gago'];

function clean(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
}

function rejectionReason(text) {
  const lower = text.toLowerCase();
  if (BLOCKED_WORDS.some((w) => lower.includes(w))) return 'Please keep it kind and family friendly.';
  if (/https?:\/\/|www\./i.test(text)) return 'Links are not allowed.';
  if (/\S+@\S+\.\S+/.test(text) || /(\d[\s-]?){9,}/.test(text)) {
    return 'Please leave out email addresses and phone numbers.';
  }
  return null;
}

// Pick a random message nobody has received yet, and tag it so it is never given again.
async function claimGift(messages, senderId) {
  const filter = {
    approved: true,
    receivedAt: null, // matches entries that have no tag yet
    senderId: { $nin: ['seed', senderId].filter(Boolean) },
  };
  for (;;) {
    const [pick] = await messages.aggregate([{ $match: filter }, { $sample: { size: 1 } }]).toArray();
    if (!pick) return undefined;
    // Only succeeds if still untagged, in case someone else took it a split second ago.
    const { modifiedCount } = await messages.updateOne(
      { _id: pick._id, receivedAt: null },
      { $set: { receivedAt: new Date() } }
    );
    if (modifiedCount === 1) return pick;
  }
}

function createApp(getMessages) {
  const app = express();
  app.set('trust proxy', 1); // needed behind a hosting proxy so rate limits are per visitor
  app.use(express.json({ limit: '5kb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  app.post('/api/messages', async (req, res) => {
    try {
      const message = clean(req.body?.message);
      const name = clean(req.body?.name) || 'A secret Santa';
      const senderId = clean(req.body?.senderId).slice(0, 64);

      if (!message) return res.status(400).json({ error: 'Please write a message first.' });
      if (message.length > MAX_MESSAGE) return res.status(400).json({ error: `Keep it under ${MAX_MESSAGE} characters.` });
      if (name.length > MAX_NAME) return res.status(400).json({ error: `Keep your name under ${MAX_NAME} characters.` });
      const reason = rejectionReason(`${name} ${message}`);
      if (reason) return res.status(400).json({ error: reason });

      const messages = await getMessages();

      // Count and pick BEFORE saving, so you can never receive the message you just sent.
      // 'seed' skips the old starter messages that may still be in your database.
      const earlier = await messages.countDocuments({ senderId: { $ne: 'seed' } });
      const sendOnly = earlier < SEND_ONLY_COUNT;

      let gift;
      if (!sendOnly) gift = await claimGift(messages, senderId);

      await messages.insertOne({
        name,
        message,
        senderId,
        approved: !needsApproval,
        createdAt: new Date(),
      });

      res.status(201).json({
        received: gift ? { name: gift.name, message: gift.message } : null,
        pending: needsApproval,
        sendOnly,
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Something went wrong. Please try again.' });
    }
  });

  // ---- Admin: the secret code is checked here, on the server, for every request ----
  const adminLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true, // only wrong guesses count
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many wrong codes. Try again later.' },
  });

  const hash = (text) => crypto.createHash('sha256').update(text.toLowerCase()).digest();

  function requireAdmin(req, res, next) {
    // Admin stays switched off unless a code of at least 8 characters is set.
    const ok = ADMIN_CODE.length >= 8
      && crypto.timingSafeEqual(hash(req.get('x-admin-code') || ''), hash(ADMIN_CODE));
    if (!ok) return res.status(401).json({ error: 'Not allowed.' });
    next();
  }

  app.get('/api/admin/messages', adminLimiter, requireAdmin, async (req, res) => {
    try {
      const messages = await getMessages();
      const list = await messages
        .find({}, { projection: { senderId: 0 } })
        .sort({ createdAt: -1 })
        .limit(1000)
        .toArray();
      res.set('Cache-Control', 'no-store').json(list);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Could not load entries.' });
    }
  });

  app.patch('/api/admin/messages/:id/approve', adminLimiter, requireAdmin, async (req, res) => {
    try {
      if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Bad ID.' });
      const messages = await getMessages();
      const { matchedCount } = await messages.updateOne(
        { _id: new ObjectId(req.params.id) },
        { $set: { approved: true } }
      );
      if (!matchedCount) return res.status(404).json({ error: 'Entry not found.' });
      res.json({ approved: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Could not approve.' });
    }
  });

  app.delete('/api/admin/messages/:id', adminLimiter, requireAdmin, async (req, res) => {
    try {
      if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Bad ID.' });
      const messages = await getMessages();
      const { deletedCount } = await messages.deleteOne({ _id: new ObjectId(req.params.id) });
      if (!deletedCount) return res.status(404).json({ error: 'Entry not found.' });
      res.json({ deleted: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Could not delete.' });
    }
  });

  return app;
}

// Connect on first use and reuse the connection. Vercel never calls a "main" function.
let connection;

async function connect() {
  if (!MONGODB_URI) throw new Error('Missing the MONGODB_URI environment variable.');
  const client = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  const messages = client.db(DB_NAME).collection('messages');
  await messages.createIndex({ approved: 1 });

  return messages;
}

function getMessages() {
  if (!connection) {
    connection = connect().catch((err) => {
      connection = undefined; // try again on the next request
      throw err;
    });
  }
  return connection;
}

const app = createApp(getMessages);

// On your computer (or Render), start a server. On Vercel, the exported app is used instead.
if (require.main === module) {
  app.listen(PORT, () => console.log(`Ho ho ho! Running at http://localhost:${PORT}`));
  getMessages()
    .then(() => console.log('Connected to MongoDB.'))
    .catch((err) => console.error('Database problem:', err.message));
}

module.exports = app;
module.exports.createApp = createApp;