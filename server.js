require('dotenv').config();
const path = require('path');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { MongoClient } = require('mongodb');

const {
  MONGODB_URI,
  DB_NAME = 'christmas',
  PORT = 3000,
  REQUIRE_APPROVAL = 'false',
} = process.env;

const MAX_MESSAGE = 300;
const MAX_NAME = 30;
const needsApproval = REQUIRE_APPROVAL.toLowerCase() === 'true';

// Starter messages so the very first visitors still receive something.
const SEEDS = [
  { name: 'An elf', message: 'May your cocoa be warm and your holidays be gentle.' },
  { name: 'A neighbor', message: 'Merry Christmas! I hope someone makes you smile today.' },
  { name: 'A snowman', message: 'You made it through another year. Be proud of yourself!' },
  { name: 'A friend', message: 'Wishing you good food, good company and a good long nap.' },
  { name: 'A reindeer', message: 'Maligayang Pasko! May your home be full of joy.' },
];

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

function createApp(getMessages) {
  const app = express();
  app.set('trust proxy', 1); // needed behind a hosting proxy so rate limits are per visitor
  app.use(express.json({ limit: '5kb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  const limiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Santa needs a breather. Please try again in a minute.' },
  });

  app.post('/api/messages', limiter, async (req, res) => {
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

      // Pick the gift BEFORE saving, so you can never receive the message you just sent.
      const filter = { approved: true };
      if (senderId) filter.senderId = { $ne: senderId };
      const [gift] = await messages
        .aggregate([{ $match: filter }, { $sample: { size: 1 } }])
        .toArray();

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
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Something went wrong. Please try again.' });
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

  if ((await messages.countDocuments()) === 0) {
    await messages.insertMany(
      SEEDS.map((s) => ({ ...s, senderId: 'seed', approved: true, createdAt: new Date() }))
    );
  }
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