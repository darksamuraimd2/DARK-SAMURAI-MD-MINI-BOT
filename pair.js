// ============================================================
//  SAMURAI XMD — pair.js  (Full Production Build)
//  Features: Multi-session, Per-user settings (MongoDB),
//  Per-user password, Poll/Button/NumberReply modes,
//  Auto group+channel join, Newsletter emoji reactions,
//  AI plugin, Settings cmd, Plugin system
// ============================================================

const express  = require('express');
const fs       = require('fs-extra');
const path     = require('path');
const os       = require('os');
const { exec } = require('child_process');
const router   = express.Router();
const pino     = require('pino');
const moment   = require('moment-timezone');
const Jimp     = require('jimp');
const crypto   = require('crypto');
const axios    = require('axios');
const FileType = require('file-type');
const fetch    = require('node-fetch');
const { MongoClient } = require('mongodb');

const {
  default: makeWASocket,
  useMultiFileAuthState,
  delay,
  getContentType,
  makeCacheableSignalKeyStore,
  Browsers,
  jidNormalizedUser,
  downloadContentFromMessage,
  DisconnectReason
} = require('baileys');

// ════════════════════════════════════════════════════════════
//  GLOBAL CONFIG
// ════════════════════════════════════════════════════════════

const BOT_NAME_FANCY = 'SAMURAI XMD';
const OWNER_NAME     = 'KAVINDA DHANANJAYA';
const ADMIN_MASTER_KEY = 'Kaviya@123';

const config = {
  AUTO_VIEW_STATUS  : 'true',
  AUTO_LIKE_STATUS  : 'true',
  AUTO_RECORDING    : 'false',
  AUTO_LIKE_EMOJI   : ['🩷','🧡','💛','💚','💙','🩵','💜','🤎','🖤','🩶','❤️'],
  PREFIX            : '.',
  MAX_RETRIES       : 3,
  // ── Auto-join targets (change to yours) ──
  GROUP_INVITE_LINK : process.env.GROUP_INVITE_LINK  || 'https://chat.whatsapp.com/Eri7DbHdMNW83A6EEeiTMu',
  CHANNEL_JID       : process.env.CHANNEL_JID        || '120363406870482392@newsletter',
  EXTRA_CHANNEL_JID : process.env.EXTRA_CHANNEL_JID  || '120363406934714302@newsletter',
  // ── Images & links ──
  RCD_IMAGE_PATH    : 'https://i.ibb.co/8L0XDHPY/IMG-20260130-WA0036.jpg',
  CHANNEL_LINK      : 'https://whatsapp.com/channel/0029Vb7VAdMA89MnKwKXN92W',
  BOT_VERSION       : 'v3.0.0',
  OWNER_NUMBER      : process.env.OWNER_NUMBER || '94728567184',
  OTP_EXPIRY        : 300000,
  IMAGE_PATH        : 'https://i.ibb.co/8L0XDHPY/IMG-20260130-WA0036.jpg',
};

// ════════════════════════════════════════════════════════════
//  MONGODB
// ════════════════════════════════════════════════════════════

const MONGO_URI = process.env.MONGO_URI || 'mongodb+srv://kethmi12345_db_user:mallibotae@cluster0.cevwzll.mongodb.net/';
const MONGO_DB  = process.env.MONGO_DB  || 'SAMURAIMINI';
let mongoClient, mongoDB;
let sessionsCol, numbersCol, adminsCol, newsletterCol, configsCol, newsletterReactsCol;

async function initMongo() {
  try {
    if (mongoClient && mongoClient.topology?.isConnected?.()) return;
  } catch(e){}
  mongoClient = new MongoClient(MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true });
  await mongoClient.connect();
  mongoDB = mongoClient.db(MONGO_DB);
  sessionsCol          = mongoDB.collection('sessions');
  numbersCol           = mongoDB.collection('numbers');
  adminsCol            = mongoDB.collection('admins');
  newsletterCol        = mongoDB.collection('newsletter_list');
  configsCol           = mongoDB.collection('configs');
  newsletterReactsCol  = mongoDB.collection('newsletter_reacts');
  await sessionsCol.createIndex({ number: 1 }, { unique: true });
  await numbersCol.createIndex({ number: 1 }, { unique: true });
  await newsletterCol.createIndex({ jid: 1 }, { unique: true });
  await newsletterReactsCol.createIndex({ jid: 1 }, { unique: true });
  await configsCol.createIndex({ number: 1 }, { unique: true });
  console.log('✅ MongoDB initialized');
}

// ── Creds ──
async function saveCredsToMongo(number, creds, keys = null) {
  try {
    await initMongo();
    const s = number.replace(/[^0-9]/g,'');
    await sessionsCol.updateOne({ number: s }, { $set: { number: s, creds, keys, updatedAt: new Date() } }, { upsert: true });
  } catch(e){ console.error('saveCredsToMongo', e); }
}
async function loadCredsFromMongo(number) {
  try {
    await initMongo();
    return await sessionsCol.findOne({ number: number.replace(/[^0-9]/g,'') });
  } catch(e){ return null; }
}
async function removeSessionFromMongo(number) {
  try { await initMongo(); await sessionsCol.deleteOne({ number: number.replace(/[^0-9]/g,'') }); } catch(e){}
}

// ── Numbers ──
async function addNumberToMongo(n) {
  try { await initMongo(); const s = n.replace(/[^0-9]/g,''); await numbersCol.updateOne({ number: s }, { $set: { number: s } }, { upsert: true }); } catch(e){}
}
async function removeNumberFromMongo(n) {
  try { await initMongo(); await numbersCol.deleteOne({ number: n.replace(/[^0-9]/g,'') }); } catch(e){}
}
async function getAllNumbersFromMongo() {
  try { await initMongo(); return (await numbersCol.find({}).toArray()).map(d=>d.number); } catch(e){ return []; }
}

// ── Admins ──
async function loadAdminsFromMongo() {
  try { await initMongo(); return (await adminsCol.find({}).toArray()).map(d=>d.jid||d.number).filter(Boolean); } catch(e){ return []; }
}
async function addAdminToMongo(jid) {
  try { await initMongo(); await adminsCol.updateOne({ jid }, { $set: { jid } }, { upsert: true }); } catch(e){}
}
async function removeAdminFromMongo(jid) {
  try { await initMongo(); await adminsCol.deleteOne({ jid }); } catch(e){}
}

// ── Newsletters ──
async function addNewsletterToMongo(jid, emojis=[]) {
  try { await initMongo(); await newsletterCol.updateOne({ jid }, { $set: { jid, emojis, addedAt: new Date() } }, { upsert: true }); } catch(e){ throw e; }
}
async function removeNewsletterFromMongo(jid) {
  try { await initMongo(); await newsletterCol.deleteOne({ jid }); } catch(e){ throw e; }
}
async function listNewslettersFromMongo() {
  try { await initMongo(); return (await newsletterCol.find({}).toArray()).map(d=>({ jid: d.jid, emojis: Array.isArray(d.emojis)?d.emojis:[] })); } catch(e){ return []; }
}

// ── Newsletter React Configs ──
async function listNewsletterReactsFromMongo() {
  try { await initMongo(); return (await newsletterReactsCol.find({}).toArray()).map(d=>({ jid: d.jid, emojis: Array.isArray(d.emojis)?d.emojis:[] })); } catch(e){ return []; }
}

// ── Per-user Config (MongoDB) — PERSISTENT ──
async function setUserConfigInMongo(number, conf) {
  try {
    await initMongo();
    const s = number.replace(/[^0-9]/g,'');
    await configsCol.updateOne({ number: s }, { $set: { number: s, config: conf, updatedAt: new Date() } }, { upsert: true });
  } catch(e){ console.error('setUserConfigInMongo', e); }
}
async function loadUserConfigFromMongo(number) {
  try {
    await initMongo();
    const doc = await configsCol.findOne({ number: number.replace(/[^0-9]/g,'') });
    return doc ? (doc.config || {}) : {};
  } catch(e){ return {}; }
}

// ── Password system ──
function hashPassword(pw) {
  return crypto.createHash('sha256').update(pw + 'SAMURAI_SALT_2025').digest('hex');
}
async function setSessionPasswordInMongo(number, hashedPw) {
  try {
    await initMongo();
    const s = number.replace(/[^0-9]/g,'');
    await configsCol.updateOne({ number: s }, { $set: { number: s, sessionPassword: hashedPw, updatedAt: new Date() } }, { upsert: true });
  } catch(e){}
}
async function getSessionPasswordFromMongo(number) {
  try {
    await initMongo();
    const doc = await configsCol.findOne({ number: number.replace(/[^0-9]/g,'') });
    return doc ? doc.sessionPassword : null;
  } catch(e){ return null; }
}
async function verifySessionPassword(number, plainPw) {
  const stored = await getSessionPasswordFromMongo(number);
  if (!stored) return false;
  return hashPassword(plainPw) === stored;
}

// ════════════════════════════════════════════════════════════
//  POLL SYSTEM
// ════════════════════════════════════════════════════════════

if (!global.activePollMap) global.activePollMap = new Map();

async function sendPoll(socket, jid, question, options, quotedMsg = null) {
  try {
    const opts = quotedMsg ? { quoted: quotedMsg } : {};
    const sent = await socket.sendMessage(jid, { poll: { name: question, values: options, selectableCount: 1 } }, opts);
    const pollId = sent?.key?.id;
    if (pollId) {
      global.activePollMap.set(pollId, { jid, options, socketRef: socket, createdAt: Date.now() });
      setTimeout(() => global.activePollMap.delete(pollId), 15 * 60 * 1000);
    }
    return pollId;
  } catch(e){ console.error('[sendPoll]', e.message||e); return null; }
}

function matchPollOption(hashBuf, options) {
  for (const opt of options) {
    const expected = crypto.createHash('sha256').update(opt).digest();
    if (Buffer.compare(expected, Buffer.from(hashBuf)) === 0) return opt;
  }
  return null;
}

const POLL_COMMAND_MAP = {
  '📋 Menu':'menu','⚡ Ping':'ping','🤖 Alive':'alive',
  '🧑‍💻 Main Menu':'main','📥 Downloads':'downlord','🔧 Tools':'tools','🫂 Groups':'group','👑 Owner':'ownermenu',
  '😂 Joke':'joke','💬 Quote':'quote','🔥 Roast':'roast','💕 Ship':'ship','🎲 Dice':'dice',
  '🪙 Coin':'coin','🎱 8Ball':'8ball','💐 Compliment':'compliment','🎯 Truth':'truth','💥 Dare':'dare',
  '🎵 Song':'song','🎬 Video':'video',
  '🧠 Ask AI':'ai','🔄 AI Reset':'aireset',
  '⚙ Settings':'settings','📊 My Config':'showconfig',
};

// ════════════════════════════════════════════════════════════
//  GLOBAL STATE
// ════════════════════════════════════════════════════════════

const activeSockets     = new Map();
const socketCreationTime = new Map();
const otpStore          = new Map();

// Response mode per-user: 'poll' | 'button' | 'number' (default: 'poll')
// Stored in MongoDB config as cfg.responseMode

// ════════════════════════════════════════════════════════════
//  UTILS
// ════════════════════════════════════════════════════════════


// ════════════════════════════════════════════════════════════
//  BOX MESSAGE BUILDER — Beautiful formatted messages
// ════════════════════════════════════════════════════════════
function box(title, body, footer) {
  const f = footer || OWNER_NAME;
  return (
    `╭━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╮\n` +
    `┃  ${title}\n` +
    `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
    `${body}\n\n` +
    `┌──────────────────────────────\n` +
    `│ 👑 © ${f}\n` +
    `└──────────────────────────────`
  );
}

function formatMessage(title, content, footer='SAMURAI XMD') {
  return `*${title}*\n\n${content}\n\n> *${footer}*`;
}
function getSriLankaTimestamp() {
  return moment().tz('Asia/Colombo').format('YYYY-MM-DD HH:mm:ss');
}
function generateOTP() { return Math.floor(100000 + Math.random() * 900000).toString(); }
function generatePassword(len=8) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#!';
  let pw = '';
  for (let i=0;i<len;i++) pw += chars[Math.floor(Math.random()*chars.length)];
  return pw;
}

// ── Smart response sender — respects user's chosen mode ──
async function smartSend(socket, jid, text, imageUrl, pollQuestion, pollOptions, buttons, quotedMsg, cfg = {}) {
  const mode = cfg.responseMode || 'poll';
  const image = imageUrl || cfg.logo || config.IMAGE_PATH;
  try {
    if (mode === 'button') {
      // Button mode — max 3 buttons
      const btns = (buttons || []).slice(0,3).map((b,i)=>({ buttonId: `${config.PREFIX}${b.cmd}`, buttonText: { displayText: b.label }, type: 1 }));
      if (btns.length > 0) {
        await socket.sendMessage(jid, { image: { url: image }, caption: text, footer: BOT_NAME_FANCY, buttons: btns, headerType: 4 }, { quoted: quotedMsg });
      } else {
        await socket.sendMessage(jid, { image: { url: image }, caption: text }, { quoted: quotedMsg });
      }
    } else if (mode === 'number') {
      // Number reply mode — user types 1,2,3 to select
      if (pollOptions && pollOptions.length > 0) {
        const numbered = pollOptions.map((o,i)=>`*${i+1}.* ${o}`).join('\n');
        await socket.sendMessage(jid, { image: { url: image }, caption: `${text}\n\n${numbered}\n\n_Reply with a number to select_` }, { quoted: quotedMsg });
        // Store options for this jid+sender
        if (!global.numberReplyMap) global.numberReplyMap = new Map();
        global.numberReplyMap.set(jid, { options: pollOptions, expiresAt: Date.now() + 5*60*1000 });
      } else {
        await socket.sendMessage(jid, { image: { url: image }, caption: text }, { quoted: quotedMsg });
      }
    } else {
      // Poll mode (default)
      await socket.sendMessage(jid, { image: { url: image }, caption: text }, { quoted: quotedMsg });
      if (pollQuestion && pollOptions && pollOptions.length > 0) {
        await sendPoll(socket, jid, pollQuestion, pollOptions, quotedMsg);
      }
    }
  } catch(e) {
    console.error('[smartSend]', e.message||e);
    try { await socket.sendMessage(jid, { text }, { quoted: quotedMsg }); } catch(_){}
  }
}

// ════════════════════════════════════════════════════════════
//  AUTO-JOIN GROUP + CHANNEL
// ════════════════════════════════════════════════════════════

async function autoJoinGroupAndChannel(socket) {
  // Join group
  try {
    const match = (config.GROUP_INVITE_LINK||'').match(/chat\.whatsapp\.com\/([a-zA-Z0-9]+)/);
    if (match) {
      const code = match[1];
      const r = await socket.groupAcceptInvite(code).catch(e=>({ error: e.message }));
      console.log('Group join:', r?.gid || r?.error || 'done');
    }
  } catch(e){ console.warn('Group join failed:', e.message); }

  // Follow channels
  for (const jid of [config.CHANNEL_JID, config.EXTRA_CHANNEL_JID].filter(Boolean)) {
    try {
      if (typeof socket.newsletterFollow === 'function') await socket.newsletterFollow(jid);
      console.log('Channel followed:', jid);
    } catch(e){ console.warn('Channel follow failed:', jid, e.message); }
  }
}

// ════════════════════════════════════════════════════════════
//  NEWSLETTER HANDLER — random emoji per message
// ════════════════════════════════════════════════════════════

async function setupNewsletterHandlers(socket, sessionNumber) {
  const rrPointers = new Map();
  socket.ev.on('messages.upsert', async ({ messages }) => {
    const message = messages[0];
    if (!message?.key) return;
    const jid = message.key.remoteJid;
    try {
      const followedDocs  = await listNewslettersFromMongo();
      const reactConfigs  = await listNewsletterReactsFromMongo();
      const reactMap = new Map(reactConfigs.map(r=>[r.jid, r.emojis||[]]));
      const followedJids  = followedDocs.map(d=>d.jid);
      if (!followedJids.includes(jid) && !reactMap.has(jid)) return;

      // Get emoji list — per-newsletter config or global auto-like emojis
      let emojis = reactMap.get(jid) || [];
      if (!emojis.length) {
        const doc = followedDocs.find(d=>d.jid===jid);
        emojis = doc?.emojis?.length ? doc.emojis : config.AUTO_LIKE_EMOJI;
      }

      // Pick RANDOM emoji (not round-robin) for natural feel
      const emoji = emojis[Math.floor(Math.random() * emojis.length)];
      const messageId = message.newsletterServerId || message.key.id;
      if (!messageId) return;

      let retries = 3;
      while (retries-- > 0) {
        try {
          if (typeof socket.newsletterReactMessage === 'function') {
            await socket.newsletterReactMessage(jid, messageId.toString(), emoji);
          } else {
            await socket.sendMessage(jid, { react: { text: emoji, key: message.key } });
          }
          console.log(`📨 Reacted to ${jid} with ${emoji}`);
          break;
        } catch(err){ await delay(1200); }
      }
    } catch(e){ console.error('Newsletter reaction error:', e.message); }
  });
}

// ════════════════════════════════════════════════════════════
//  STATUS HANDLER
// ════════════════════════════════════════════════════════════

async function setupStatusHandlers(socket) {
  socket.ev.on('messages.upsert', async ({ messages }) => {
    const message = messages[0];
    if (!message?.key || message.key.remoteJid !== 'status@broadcast' || !message.key.participant) return;
    try {
      if (config.AUTO_VIEW_STATUS === 'true') await socket.readMessages([message.key]).catch(()=>{});
      if (config.AUTO_LIKE_STATUS === 'true') {
        const emoji = config.AUTO_LIKE_EMOJI[Math.floor(Math.random()*config.AUTO_LIKE_EMOJI.length)];
        await socket.sendMessage(message.key.remoteJid, { react: { text: emoji, key: message.key } }, { statusJidList: [message.key.participant] }).catch(()=>{});
      }
    } catch(e){ console.error('Status handler error:', e.message); }
  });
}

// ════════════════════════════════════════════════════════════
//  TTS AUTO-REPLY
// ════════════════════════════════════════════════════════════

function setupTTSHandler(socket) {
  const ttsTriggers = {
    'hi':{'reply':'හෙලෝ! කොහොමද?','lang':'si'},
    'hello':{'reply':'හෙලෝ! සුභ දවසක්!','lang':'si'},
    'හෙලෝ':{'reply':'හෙලෝ! කොහොමද ඉන්නේ?','lang':'si'},
    'හායි':{'reply':'හායි! සුභ දවසක් වේවා!','lang':'si'},
    'bye':{'reply':'හරි, ආයෙ කතා කරමු!','lang':'si'},
    'thanks':{'reply':'ස්තූතියි! ❤️','lang':'si'},
    'thank you':{'reply':'ස්තූතියි! ඔයාත් හොඳින් ඉන්න!','lang':'si'},
    'good morning':{'reply':'සුභ උදෑසනක්! දවස හොඳ වේවා!','lang':'si'},
    'good night':{'reply':'සුභ රාත්‍රියක්! හොඳට නිදාගන්න!','lang':'si'},
  };
  socket.ev.on('messages.upsert', async ({ messages }) => {
    try {
      const msg = messages[0];
      if (!msg?.message || msg.key.fromMe || msg.key.remoteJid === 'status@broadcast') return;
      const type = getContentType(msg.message);
      const body = type==='conversation' ? msg.message.conversation : type==='extendedTextMessage' ? msg.message.extendedTextMessage.text : '';
      if (!body) return;
      const lower = body.toLowerCase().trim();
      let matched = null;
      for (const [kw, data] of Object.entries(ttsTriggers)) { if (lower.includes(kw.toLowerCase())) { matched = data; break; } }
      if (!matched) return;
      await socket.sendPresenceUpdate('recording', msg.key.remoteJid);
      await delay(1200);
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(matched.reply)}&tl=${matched.lang}&client=tw-ob`;
      const resp = await axios.get(url, { responseType: 'arraybuffer', timeout: 8000 });
      const buf = Buffer.from(resp.data);
      await socket.sendMessage(msg.key.remoteJid, { audio: buf, mimetype: 'audio/mpeg', ptt: true }, { quoted: msg });
    } catch(e){ console.error('TTS error:', e.message); }
  });
}

// ════════════════════════════════════════════════════════════
//  PLUGIN SYSTEM
// ════════════════════════════════════════════════════════════
// Drop .js files into ./plugins/ folder — they export:
// module.exports = { name, commands: ['cmd1','cmd2'], handler: async(socket,msg,args,ctx)=>{} }

const loadedPlugins = new Map();

function loadPlugins() {
  const pluginDir = path.join(__dirname, 'plugins');
  if (!fs.existsSync(pluginDir)) { fs.ensureDirSync(pluginDir); return; }
  const files = fs.readdirSync(pluginDir).filter(f => f.endsWith('.js'));
  for (const file of files) {
    try {
      const mod = require(path.join(pluginDir, file));
      if (!mod || !mod.commands || !mod.handler) continue;
      for (const cmd of mod.commands) loadedPlugins.set(cmd.toLowerCase(), mod);
      console.log(`🔌 Plugin loaded: ${mod.name || file} (${mod.commands.join(', ')})`);
    } catch(e){ console.error(`Plugin load error [${file}]:`, e.message); }
  }
}
loadPlugins();

// ════════════════════════════════════════════════════════════
//  MAIN COMMAND HANDLER
// ════════════════════════════════════════════════════════════

function setupCommandHandlers(socket, number) {

  // ── Number-reply handler ──
  socket.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg?.message || msg.key.fromMe || msg.key.remoteJid === 'status@broadcast') return;
    const jid  = msg.key.remoteJid;
    if (!global.numberReplyMap?.has(jid)) return;
    const entry = global.numberReplyMap.get(jid);
    if (Date.now() > entry.expiresAt) { global.numberReplyMap.delete(jid); return; }
    const type = getContentType(msg.message);
    const body = type==='conversation' ? msg.message.conversation : type==='extendedTextMessage' ? msg.message.extendedTextMessage.text : '';
    if (!body) return;
    const num = parseInt(body.trim());
    if (isNaN(num) || num < 1 || num > entry.options.length) return;
    const chosen = entry.options[num-1];
    global.numberReplyMap.delete(jid);
    const cmd = POLL_COMMAND_MAP[chosen];
    if (!cmd) return;
    try { await socket.sendMessage(jid, { react: { text: '✅', key: msg.key } }); } catch(_){}
    socket.ev.emit('messages.upsert', { messages: [{ key: { remoteJid: jid, fromMe: false, id: msg.key.id+'_nr', participant: msg.key.participant }, message: { conversation: `${config.PREFIX}${cmd}` } }], type: 'notify' });
  });

  // ── Poll vote handler ──
  socket.ev.on('messages.upsert', async ({ messages: pollMsgs }) => {
    for (const pmsg of pollMsgs) {
      try {
        if (!pmsg?.message?.pollUpdateMessage) continue;
        const pollUpdate = pmsg.message.pollUpdateMessage;
        const pollMsgId  = pollUpdate?.pollCreationMessageKey?.id;
        if (!pollMsgId) continue;
        const pollData = global.activePollMap.get(pollMsgId);
        if (!pollData) continue;
        const chatJid = pmsg.key.remoteJid;
        const voter   = pmsg.key.participant || pmsg.key.remoteJid;
        const selectedOptions = pollUpdate?.vote?.selectedOptions || [];
        if (!selectedOptions.length) continue;
        let chosenOption = null;
        for (const sel of selectedOptions) {
          const matched = matchPollOption(sel.name, pollData.options);
          if (matched) { chosenOption = matched; break; }
        }
        if (!chosenOption) continue;
        const targetCmd = POLL_COMMAND_MAP[chosenOption];
        if (!targetCmd) continue;
        try { await socket.sendMessage(chatJid, { react: { text: '✅', key: pmsg.key } }); } catch(_){}
        socket.ev.emit('messages.upsert', { messages: [{ key: { remoteJid: chatJid, fromMe: false, id: pmsg.key.id+'_poll', participant: voter }, message: { conversation: `${config.PREFIX}${targetCmd}` } }], type: 'notify' });
      } catch(e){ console.error('[PollVote]', e.message); }
    }
  });

  // ── Main message handler ──
  socket.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg || !msg.message) return;
    if (msg.key.remoteJid === 'status@broadcast' || msg.key.remoteJid === config.CHANNEL_JID) return;

    const type = getContentType(msg.message);
    msg.message = type === 'ephemeralMessage' ? msg.message.ephemeralMessage.message : msg.message;

    const jid         = msg.key.remoteJid;
    const sender      = jid;
    const nowsender   = msg.key.fromMe ? (socket.user.id.split(':')[0]+'@s.whatsapp.net') : (msg.key.participant || jid);
    const senderNumber = (nowsender||'').split('@')[0];
    const isOwner      = senderNumber === config.OWNER_NUMBER.replace(/[^0-9]/g,'');

    const body =
      type==='conversation'        ? msg.message.conversation :
      type==='extendedTextMessage' ? msg.message.extendedTextMessage.text :
      type==='imageMessage'        ? (msg.message.imageMessage?.caption||'') :
      type==='videoMessage'        ? (msg.message.videoMessage?.caption||'') :
      type==='buttonsResponseMessage' ? (msg.message.buttonsResponseMessage?.selectedButtonId||'') :
      type==='listResponseMessage'    ? (msg.message.listResponseMessage?.singleSelectReply?.selectedRowId||'') :
      type==='viewOnceMessage'        ? (msg.message.viewOnceMessage?.message?.imageMessage?.caption||'') : '';

    // Owner react
    if (senderNumber === config.OWNER_NUMBER.replace(/[^0-9]/g,'')) {
      try { await socket.sendMessage(jid, { react: { text: '📍', key: msg.key } }); } catch(_){}
    }

    if (!body || typeof body !== 'string') return;

    const prefix  = config.PREFIX;
    const isCmd   = body.startsWith(prefix);
    const command = isCmd ? body.slice(prefix.length).trim().split(' ').shift().toLowerCase() : null;
    const args    = body.trim().split(/ +/).slice(1);

    if (!command) return;

    // ── Load user config (from MongoDB — persistent) ──
    let userCfg = {};
    try { userCfg = await loadUserConfigFromMongo(number) || {}; } catch(_){}
    const botName = userCfg.botName || BOT_NAME_FANCY;
    const useLogo = userCfg.logo   || config.IMAGE_PATH;

    // Helper: meta quote (fake contact message for bot name display)
    const metaQ = {
      key: { remoteJid: 'status@broadcast', participant: '0@s.whatsapp.net', fromMe: false, id: 'META_BOT_'+Date.now() },
      message: { contactMessage: { displayName: botName, vcard: `BEGIN:VCARD\nVERSION:3.0\nFN:${botName}\nORG:Meta Platforms\nTEL;waid=13135550002:+13135550002\nEND:VCARD` } }
    };

    // Helper: download quoted media
    async function downloadQuotedMedia(quoted) {
      if (!quoted) return null;
      const qTypes = ['imageMessage','videoMessage','audioMessage','documentMessage','stickerMessage'];
      const qType = qTypes.find(t=>quoted[t]);
      if (!qType) return null;
      const stream = await downloadContentFromMessage(quoted[qType], qType.replace(/Message$/i,'').toLowerCase());
      let buf = Buffer.from([]);
      for await (const chunk of stream) buf = Buffer.concat([buf, chunk]);
      return { buffer: buf, mime: quoted[qType].mimetype||'', caption: quoted[qType].caption||'', ptt: !!quoted[qType].ptt, fileName: quoted[qType].fileName||'' };
    }

    // ── Check for plugin ──
    if (loadedPlugins.has(command)) {
      try {
        const plugin = loadedPlugins.get(command);
        const ctx = { socket, msg, jid, sender, nowsender, senderNumber, isOwner, number, userCfg, botName, args, config, OWNER_NAME, BOT_NAME_FANCY, delay, axios, downloadQuotedMedia, loadUserConfigFromMongo, setUserConfigInMongo, metaQ };
        await plugin.handler(socket, msg, args, ctx);
      } catch(pe){ console.error(`[Plugin:${command}]`, pe.message||pe); }
      return;
    }

    try {
      switch(command) {

// ══════════════════════════════════════════════════════
// PING
// ══════════════════════════════════════════════════════
case 'ping': {
  const _t = Date.now();
  const _spd = Date.now() - _t;
  await socket.sendMessage(sender, {
    text: box(`🏓 \`PONG!\``,
      `⚡ *Speed    :* ${_spd}ms\n` +
      `🤖 *Bot      :* ${botName}\n` +
      `👑 *Owner    :* ${OWNER_NAME}\n` +
      `🕒 *Time     :* ${getSriLankaTimestamp()}\n` +
      `🔗 *Prefix   :* ${config.PREFIX}\n` +
      `🌐 *Platform :* ${process.env.PLATFORM||'Heroku'}\n` +
      `✅ *Status   :* 🟢 Online & Ready!`)
  }, { quoted: msg });
  break;
}

// ══════════════════════════════════════════════════════
// ALIVE
// ══════════════════════════════════════════════════════
case 'alive': {
  try {
    const start  = socketCreationTime.get(number) || Date.now();
    const up     = Math.floor((Date.now()-start)/1000);
    const h=Math.floor(up/3600), m=Math.floor((up%3600)/60), s=up%60;
    const mode   = userCfg.responseMode || 'poll';
    const text   = box(`🧚 \`${botName} IS ALIVE!\` 🧚`,
      `🟢 *Status    :* Online\n` +
      `👑 *Owner     :* ${OWNER_NAME}\n` +
      `🧭 *Uptime    :* ${h}h ${m}m ${s}s\n` +
      `☁️ *Platform  :* ${process.env.PLATFORM||'Heroku'}\n` +
      `🔗 *Prefix    :* ${config.PREFIX}\n` +
      `📱 *Mode      :* ${mode.toUpperCase()}\n` +
      `🤖 *Bot Name  :* ${botName}\n` +
      `⚙️ *Version   :* ${config.BOT_VERSION||'v3.0.0'}\n\n` +
      `✨ *Bot is running perfectly!* ✨`);
    const pOptions = ['📋 Menu','⚡ Ping','😂 Joke','🎲 Dice','🪙 Coin','💕 Ship','💬 Quote','🔥 Roast','🎱 8Ball','💐 Compliment','🧠 Ask AI','⚙ Settings'];
    const btns = [{ cmd:'menu', label:'📋 Menu' }, { cmd:'ping', label:'⚡ Ping' }, { cmd:'settings', label:'⚙ Settings' }];
    await smartSend(socket, sender, text, useLogo, `⚡ ${botName} — Quick Navigation`, pOptions, btns, metaQ, userCfg);
  } catch(e){
    console.error('alive error', e);
    await socket.sendMessage(sender, { text:'❌ Alive error: '+e.message }, { quoted: msg });
  }
  break;
}

// ══════════════════════════════════════════════════════
// MENU
// ══════════════════════════════════════════════════════
case 'menu': {
  try { await socket.sendMessage(sender, { react: { text:'📋', key: msg.key } }); } catch(_){}
  try {
    const start = socketCreationTime.get(number)||Date.now();
    const up    = Math.floor((Date.now()-start)/1000);
    const h=Math.floor(up/3600),m=Math.floor((up%3600)/60),s=Math.floor(up%60);
    const text = `*╭━━━❮❮ 🧚SAMURAI XMD 🧚❯❯━━━➤*\n*┣━➤ 🧑‍💻 \`Name\`     ┆ ${botName}*\n*┣━➤ 👑 \`Owner\`    ┆ ${OWNER_NAME}*\n*┣━➤ ⚙ \`Version\`  ┆ ${config.BOT_VERSION||'V3.0.0'}*\n*┣━➤ 🧩 \`Platform\` ┆ ${process.env.PLATFORM||'Heroku'}*\n*┣━➤ 🧭 \`Uptime\`   ┆ ${h}h ${m}m ${s}s*\n*╰━━━━━━━━━━━━━━━━━━➤*\n\n*💐 Select a category below*\n\n> © ${OWNER_NAME}`.trim();
    const pOptions = ['🧑‍💻 Main Menu','📥 Downloads','🔧 Tools','🫂 Groups','👑 Owner','⚙ Settings'];
    const btns = [{ cmd:'main',label:'🧑‍💻 Main' },{ cmd:'downlord',label:'📥 Download' },{ cmd:'tools',label:'🔧 Tools' }];
    await smartSend(socket, sender, text, useLogo, `📋 ${botName} — Select Category`, pOptions, btns, metaQ, userCfg);
  } catch(e){ await socket.sendMessage(sender, { text:'❌ Menu error: '+e.message }, { quoted: msg }); }
  break;
}

// ══════════════════════════════════════════════════════
// SETTINGS COMMAND — Interactive bot settings
// ══════════════════════════════════════════════════════
case 'settings':
case 'cfg': {
  try { await socket.sendMessage(sender, { react: { text:'⚙', key: msg.key } }); } catch(_){}

  // Show current settings with numbered options
  const mode = userCfg.responseMode || 'poll';
  const text = `*╭━━━━━━━━━━━━━━━━━━━━━━━➤*\n*┣━➤ ⚙ \`BOT SETTINGS\`*\n*╰━━━━━━━━━━━━━━━━━━━━━━━➤*\n\n` +
    `*Current Settings:*\n` +
    `┌─────────────────────────\n` +
    `│ 🤖 Bot Name  : ${botName}\n` +
    `│ 🖼️ Logo      : ${userCfg.logo ? 'Custom ✅' : 'Default'}\n` +
    `│ 📱 Mode      : ${mode.toUpperCase()}\n` +
    `│ 🎵 Auto TTS  : ${userCfg.autoTTS||'off'}\n` +
    `│ 👁 Auto View : ${config.AUTO_VIEW_STATUS}\n` +
    `└─────────────────────────\n\n` +
    `*Commands:*\n` +
    `• \`.setbotname <name>\` — Bot name\n` +
    `• \`.setlogo <url>\` — Bot logo\n` +
    `• \`.setmode poll\` — Poll mode\n` +
    `• \`.setmode button\` — Button mode\n` +
    `• \`.setmode number\` — Number reply mode\n` +
    `• \`.setpw <old> <new>\` — Change password\n\n` +
    `> © ${OWNER_NAME}`;
  await socket.sendMessage(sender, { text }, { quoted: metaQ });
  break;
}

// ══════════════════════════════════════════════════════
// SETMODE — switch response mode
// ══════════════════════════════════════════════════════
case 'setmode': {
  const mode = (args[0]||'').toLowerCase();
  if (!['poll','button','number'].includes(mode)) {
    return await socket.sendMessage(sender, {
      text: `❌ Invalid mode!\n\nValid: \`poll\` | \`button\` | \`number\`\n\nExample: \`.setmode poll\`\n\n> © ${OWNER_NAME}`
    }, { quoted: msg });
  }
  const senderNum = senderNumber;
  const sessionOwner = number.replace(/[^0-9]/g,'');
  if (senderNum !== sessionOwner && !isOwner) {
    return await socket.sendMessage(sender, { text:`⛔ Only this session's owner can change the mode!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  }
  try {
    let cfg = await loadUserConfigFromMongo(sessionOwner) || {};
    cfg.responseMode = mode;
    await setUserConfigInMongo(sessionOwner, cfg);
    const modeEmoji = mode==='poll'?'📊':mode==='button'?'🔘':'🔢';
    await socket.sendMessage(sender, {
      text: `╭━━━━━━━━━━━━━━━━━━━━━━━╮\n┃    ✅ MODE CHANGED!      ┃\n╰━━━━━━━━━━━━━━━━━━━━━━━╯\n\n${modeEmoji} Mode set to: *${mode.toUpperCase()}*\n\n┌─────────────────────────\n│ 📊 poll   — WhatsApp polls\n│ 🔘 button — Button messages\n│ 🔢 number — Reply with number\n└─────────────────────────\n\n✅ Saved permanently to your profile!\n\n> © ${OWNER_NAME}`
    }, { quoted: msg });
  } catch(e){
    await socket.sendMessage(sender, { text:`❌ Error: ${e.message}\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  }
  break;
}

// ══════════════════════════════════════════════════════
// SETBOTNAME
// ══════════════════════════════════════════════════════
case 'setbotname': {
  const sessionOwner = number.replace(/[^0-9]/g,'');
  if (senderNumber !== sessionOwner && !isOwner) {
    return await socket.sendMessage(sender, { text:`⛔ Only session owner can change bot name!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  }
  const name = args.join(' ').trim();
  if (!name) return await socket.sendMessage(sender, { text:`❗ Usage: .setbotname MY BOT NAME\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  try {
    let cfg = await loadUserConfigFromMongo(sessionOwner) || {};
    cfg.botName = name;
    await setUserConfigInMongo(sessionOwner, cfg);
    await socket.sendMessage(sender, {
      text: `╭━━━━━━━━━━━━━━━━━━━━━━━╮\n┃   ✅ BOT NAME CHANGED!   ┃\n╰━━━━━━━━━━━━━━━━━━━━━━━╯\n\n🤖 New name: *${name}*\n✅ Saved! Restart bot to see full effect.\n\n> © ${OWNER_NAME}`
    }, { quoted: msg });
  } catch(e){ await socket.sendMessage(sender, { text:`❌ Failed: ${e.message}` }, { quoted: msg }); }
  break;
}

// ══════════════════════════════════════════════════════
// SETLOGO
// ══════════════════════════════════════════════════════
case 'setlogo': {
  const sessionOwner = number.replace(/[^0-9]/g,'');
  if (senderNumber !== sessionOwner && !isOwner) {
    return await socket.sendMessage(sender, { text:`⛔ Only session owner can change logo!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  }
  const logoUrl = args[0]?.trim();
  if (!logoUrl || !logoUrl.startsWith('http')) {
    return await socket.sendMessage(sender, { text:`❗ Usage: .setlogo https://i.ibb.co/...\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  }
  try {
    let cfg = await loadUserConfigFromMongo(sessionOwner) || {};
    cfg.logo = logoUrl;
    await setUserConfigInMongo(sessionOwner, cfg);
    await socket.sendMessage(sender, { image: { url: logoUrl }, caption: `✅ Logo updated!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  } catch(e){ await socket.sendMessage(sender, { text:`❌ Failed: ${e.message}` }, { quoted: msg }); }
  break;
}

// ══════════════════════════════════════════════════════
// SETPW — change session password
// ══════════════════════════════════════════════════════
case 'setpw': {
  const sessionOwner = number.replace(/[^0-9]/g,'');
  if (senderNumber !== sessionOwner && !isOwner) {
    return await socket.sendMessage(sender, { text:`⛔ Only session owner can change password!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  }
  if (args.length < 2) {
    return await socket.sendMessage(sender, { text:`❗ Usage: .setpw <oldpassword> <newpassword>\n\n💡 If you forgot your password, ask admin.\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  }
  const [oldPw, newPw] = args;
  try {
    const stored = await getSessionPasswordFromMongo(sessionOwner);
    if (stored && hashPassword(oldPw) !== stored) {
      return await socket.sendMessage(sender, { text:`❌ Old password incorrect!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
    }
    if (newPw.length < 6) return await socket.sendMessage(sender, { text:`❌ New password must be at least 6 characters!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
    await setSessionPasswordInMongo(sessionOwner, hashPassword(newPw));
    await socket.sendMessage(sender, {
      text: `╭━━━━━━━━━━━━━━━━━━━━━━━╮\n┃  ✅ PASSWORD CHANGED!    ┃\n╰━━━━━━━━━━━━━━━━━━━━━━━╯\n\n🔑 New password saved!\n⚠️ Remember it — use for dashboard login.\n\n> © ${OWNER_NAME}`
    }, { quoted: msg });
  } catch(e){ await socket.sendMessage(sender, { text:`❌ Error: ${e.message}` }, { quoted: msg }); }
  break;
}

// ══════════════════════════════════════════════════════
// SHOWCONFIG
// ══════════════════════════════════════════════════════
case 'showconfig': {
  try {
    const cfg = await loadUserConfigFromMongo(number.replace(/[^0-9]/g,'')) || {};
    const hasPw = !!(await getSessionPasswordFromMongo(number.replace(/[^0-9]/g,'')));
    await socket.sendMessage(sender, {
      text: box(`📊 \`MY BOT CONFIG\``,
        `🤖 *Bot Name  :* ${cfg.botName||'SAMURAI XMD'}\n` +
        `🖼️ *Logo      :* ${cfg.logo?'Custom ✅':'Default'}\n` +
        `📱 *Mode      :* ${(cfg.responseMode||'poll').toUpperCase()}\n` +
        `🔑 *Password  :* ${hasPw?'Set ✅':'Not set ⚠️'}\n` +
        `📞 *Session   :* +${number}\n` +
        `⚙️ *Version   :* ${config.BOT_VERSION||'v3.0.0'}`)
    }, { quoted: msg });
  } catch(e){ await socket.sendMessage(sender, { text:`❌ Error: ${e.message}` }, { quoted: msg }); }
  break;
}

// ══════════════════════════════════════════════════════
// RESETCONFIG
// ══════════════════════════════════════════════════════
case 'resetconfig': {
  const sessionOwner = number.replace(/[^0-9]/g,'');
  if (senderNumber !== sessionOwner && !isOwner) {
    return await socket.sendMessage(sender, { text:`⛔ Permission denied!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  }
  try {
    await setUserConfigInMongo(sessionOwner, {});
    await socket.sendMessage(sender, { text:`✅ Config reset to defaults!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  } catch(e){ await socket.sendMessage(sender, { text:`❌ Error: ${e.message}` }, { quoted: msg }); }
  break;
}

// ══════════════════════════════════════════════════════
// MAIN SUB-MENU
// ══════════════════════════════════════════════════════
case 'main': {
  try { await socket.sendMessage(sender, { react: { text:'🧑‍💻', key: msg.key } }); } catch(_){}
  const text = `\`🔧 MAIN COMMAND LIST 🔧\`\n\n*╭━━━〔 ⚡ Commands ❳━━━╮*\n*╠═ ⚜ ┆ 📄 ${config.PREFIX}menu*\n*╠═ ⚜ ┆ ⚡ ${config.PREFIX}ping*\n*╠═ ⚜ ┆ 🧑‍💻 ${config.PREFIX}alive*\n*╠═ ⚜ ┆ 📎 ${config.PREFIX}pair*\n*╠═ ⚜ ┆ ⚙ ${config.PREFIX}settings*\n*╰━━━━━━━━━━━━━━━━━━━╯*\n\n> © ${OWNER_NAME}`.trim();
  await smartSend(socket, sender, text, useLogo, `🧑‍💻 Main Commands`, ['📋 Menu','⚡ Ping','🤖 Alive','⚙ Settings'], [{ cmd:'menu',label:'🔙 Menu' },{ cmd:'ping',label:'⚡ Ping' }], metaQ, userCfg);
  break;
}

// ══════════════════════════════════════════════════════
// DOWNLORD SUB-MENU
// ══════════════════════════════════════════════════════
case 'downlord': {
  try { await socket.sendMessage(sender, { react: { text:'📥', key: msg.key } }); } catch(_){}
  const text = `\`📥 DOWNLOAD COMMANDS\`\n\n*╭━━━〔 ⚡ Commands ❳━━━╮*\n*╠═ ⚜ ┆ 🎵 ${config.PREFIX}song <title/url>*\n*╠═ ⚜ ┆ 🎬 ${config.PREFIX}video <title/url>*\n*╠═ ⚜ ┆ ✨ ${config.PREFIX}fb <url>*\n*╠═ ⚜ ┆ ✨ ${config.PREFIX}tt <url>*\n*╰━━━━━━━━━━━━━━━━━━━╯*\n\n> © ${OWNER_NAME}`.trim();
  await smartSend(socket, sender, text, useLogo, `📥 Download Commands`, ['🎵 Song','🎬 Video','📋 Menu'], [{ cmd:'menu',label:'🔙 Menu' }], metaQ, userCfg);
  break;
}

// ══════════════════════════════════════════════════════
// TOOLS SUB-MENU
// ══════════════════════════════════════════════════════
case 'tools': {
  try { await socket.sendMessage(sender, { react: { text:'🔧', key: msg.key } }); } catch(_){}
  const text = `\`🔧 TOOLS COMMANDS\`\n\n*╭━━━〔 ⚡ Commands ❳━━━╮*\n*╠═ ⚜ ┆ 😂 ${config.PREFIX}joke*\n*╠═ ⚜ ┆ 💬 ${config.PREFIX}quote*\n*╠═ ⚜ ┆ 🔥 ${config.PREFIX}roast*\n*╠═ ⚜ ┆ 🎲 ${config.PREFIX}dice*\n*╠═ ⚜ ┆ 🪙 ${config.PREFIX}coin*\n*╠═ ⚜ ┆ 💕 ${config.PREFIX}ship*\n*╠═ ⚜ ┆ 🎱 ${config.PREFIX}8ball*\n*╠═ ⚜ ┆ 💐 ${config.PREFIX}compliment*\n*╠═ ⚜ ┆ 🎯 ${config.PREFIX}truth*\n*╠═ ⚜ ┆ 💥 ${config.PREFIX}dare*\n*╰━━━━━━━━━━━━━━━━━━━╯*\n\n> © ${OWNER_NAME}`.trim();
  await smartSend(socket, sender, text, useLogo, `🔧 Tools Commands`, ['😂 Joke','💬 Quote','🔥 Roast','🎲 Dice','🪙 Coin','💕 Ship','🎱 8Ball','💐 Compliment','🧠 Ask AI','📋 Menu'], [{ cmd:'joke',label:'😂 Joke' },{ cmd:'dice',label:'🎲 Dice' },{ cmd:'menu',label:'🔙 Menu' }], metaQ, userCfg);
  break;
}

// ══════════════════════════════════════════════════════
// GROUP SUB-MENU
// ══════════════════════════════════════════════════════
case 'group': {
  try { await socket.sendMessage(sender, { react: { text:'🫂', key: msg.key } }); } catch(_){}
  const text = `\`🫂 GROUP COMMANDS\`\n\n*╭━━━〔 ⚡ Commands ❳━━━╮*\n*╠═ ⚜ ┆ 📌 ${config.PREFIX}tagall*\n*╠═ ⚜ ┆ 📝 ${config.PREFIX}gjid*\n*╰━━━━━━━━━━━━━━━━━━━╯*\n\n> © ${OWNER_NAME}`.trim();
  await smartSend(socket, sender, text, useLogo, `🫂 Group Commands`, ['📋 Menu'], [{ cmd:'menu',label:'🔙 Menu' }], metaQ, userCfg);
  break;
}

// ══════════════════════════════════════════════════════
// OWNER MENU
// ══════════════════════════════════════════════════════
case 'ownermenu': {
  try { await socket.sendMessage(sender, { react: { text:'👑', key: msg.key } }); } catch(_){}
  if (!isOwner) return await socket.sendMessage(sender, { text:`⛔ Owner Only!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  const text = `\`👑 OWNER COMMANDS\`\n\n*╭━━━〔 ⚡ Owner Commands ❳━━━╮*\n*╠═ ⚜ ┆ 🔁 ${config.PREFIX}restatus*\n*╠═ ⚜ ┆ 📢 ${config.PREFIX}bc*\n*╠═ ⚜ ┆ 🚫 ${config.PREFIX}block*\n*╠═ ⚜ ┆ ✅ ${config.PREFIX}unblock*\n*╠═ ⚜ ┆ 🖼️ ${config.PREFIX}setpp*\n*╠═ ⚜ ┆ 🤖 ${config.PREFIX}setbotname*\n*╠═ ⚜ ┆ 🖼️ ${config.PREFIX}setlogo*\n*╠═ ⚜ ┆ 📱 ${config.PREFIX}setmode*\n*╠═ ⚜ ┆ 🔑 ${config.PREFIX}setpw*\n*╠═ ⚜ ┆ ⚙ ${config.PREFIX}showconfig*\n*╠═ ⚜ ┆ 🗑️ ${config.PREFIX}deleteme*\n*╠═ ⚜ ┆ ➕ ${config.PREFIX}add*\n*╠═ ⚜ ┆ ➖ ${config.PREFIX}deladd*\n*╠═ ⚜ ┆ 👑 ${config.PREFIX}admins*\n*╰━━━━━━━━━━━━━━━━━━━╯*\n\n> © ${OWNER_NAME}`.trim();
  await smartSend(socket, sender, text, useLogo, `👑 Owner Actions`, ['⚡ Ping','🤖 Alive','📋 Menu'], [{ cmd:'ping',label:'⚡ Ping' },{ cmd:'menu',label:'📋 Menu' }], metaQ, userCfg);
  break;
}

// ══════════════════════════════════════════════════════
// RESTATUS
// ══════════════════════════════════════════════════════
case 'restatus':
case 'rs': {
  if (!isOwner) return await socket.sendMessage(sender, { text:`⛔ Owner Only!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  const quotedMsg = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  if (!quotedMsg) return await socket.sendMessage(sender, { text:`❗ Reply to a status with .restatus <caption>\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  try {
    const input = args.join(' ');
    if (quotedMsg.imageMessage) {
      const dl = await downloadQuotedMedia(msg.message.extendedTextMessage.contextInfo);
      await socket.sendMessage('status@broadcast', { image: dl.buffer, caption: input });
    } else if (quotedMsg.videoMessage) {
      const dl = await downloadQuotedMedia(msg.message.extendedTextMessage.contextInfo);
      await socket.sendMessage('status@broadcast', { video: dl.buffer, caption: input });
    } else {
      await socket.sendMessage('status@broadcast', { text: input });
    }
    await socket.sendMessage(sender, { text:`✅ Status posted!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  } catch(e){ await socket.sendMessage(sender, { text:`❌ Error: ${e.message}` }, { quoted: msg }); }
  break;
}

// ══════════════════════════════════════════════════════
// BC / BROADCAST
// ══════════════════════════════════════════════════════
case 'bc':
case 'broadcast': {
  if (!isOwner) return await socket.sendMessage(sender, { text:`⛔ Owner Only!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  const bcText = args.join(' ').trim();
  if (!bcText) return await socket.sendMessage(sender, { text:`❗ Usage: .bc <message>\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  try {
    const chats = await socket.groupFetchAllParticipating().catch(()=>({}));
    let sent = 0;
    for (const [gid] of Object.entries(chats||{})) {
      try { await socket.sendMessage(gid, { text: bcText }); sent++; await delay(1000); } catch(_){}
    }
    await socket.sendMessage(sender, { text: box(`📢 \`BROADCAST DONE!\``, `✅ *Message sent to ${sent} groups!*\n\n💬 _${bcText}_`) }, { quoted: msg });
  } catch(e){ await socket.sendMessage(sender, { text:`❌ BC error: ${e.message}` }, { quoted: msg }); }
  break;
}

// ══════════════════════════════════════════════════════
// BLOCK / UNBLOCK
// ══════════════════════════════════════════════════════
case 'block': {
  if (!isOwner) return await socket.sendMessage(sender, { text:`⛔ Owner Only!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  const t = msg.message?.extendedTextMessage?.contextInfo?.participant || args[0];
  if (!t) return await socket.sendMessage(sender, { text:`❗ Reply to someone or provide number\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  try {
    await socket.updateBlockStatus(t.includes('@') ? t : `${t.replace(/[^0-9]/g,'')}@s.whatsapp.net`, 'block');
    await socket.sendMessage(sender, { text:`✅ Blocked: ${t}\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  } catch(e){ await socket.sendMessage(sender, { text:`❌ Error: ${e.message}` }, { quoted: msg }); }
  break;
}
case 'unblock': {
  if (!isOwner) return await socket.sendMessage(sender, { text:`⛔ Owner Only!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  const t = msg.message?.extendedTextMessage?.contextInfo?.participant || args[0];
  if (!t) return await socket.sendMessage(sender, { text:`❗ Reply to someone or provide number\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  try {
    await socket.updateBlockStatus(t.includes('@') ? t : `${t.replace(/[^0-9]/g,'')}@s.whatsapp.net`, 'unblock');
    await socket.sendMessage(sender, { text:`✅ Unblocked: ${t}\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  } catch(e){ await socket.sendMessage(sender, { text:`❌ Error: ${e.message}` }, { quoted: msg }); }
  break;
}

// ══════════════════════════════════════════════════════
// SETPP — set bot profile picture
// ══════════════════════════════════════════════════════
case 'setpp': {
  if (!isOwner) return await socket.sendMessage(sender, { text:`⛔ Owner Only!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  const quotedPP = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  if (!quotedPP?.imageMessage) return await socket.sendMessage(sender, { text:`❗ Reply to an image with .setpp\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  try {
    const dl = await downloadQuotedMedia(msg.message.extendedTextMessage.contextInfo);
    await socket.updateProfilePicture(jidNormalizedUser(socket.user.id), dl.buffer);
    await socket.sendMessage(sender, { text:`✅ Profile picture updated!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  } catch(e){ await socket.sendMessage(sender, { text:`❌ Error: ${e.message}` }, { quoted: msg }); }
  break;
}

// ══════════════════════════════════════════════════════
// JID
// ══════════════════════════════════════════════════════
case 'jid': {
  await socket.sendMessage(sender, {
    text: box(`🆔 \`JID INFO\``,
      `📌 *Chat JID:*\n\`${jid}\`\n\n` +
      `👤 *Sender JID:*\n\`${nowsender}\`\n\n` +
      `📞 *Number :* ${senderNumber}`)
  }, { quoted: msg });
  break;
}

// ══════════════════════════════════════════════════════
// GETDP
// ══════════════════════════════════════════════════════
case 'getdp': {
  const tgt = msg.message?.extendedTextMessage?.contextInfo?.participant || (args[0] ? `${args[0].replace(/[^0-9]/g,'')}@s.whatsapp.net` : null);
  if (!tgt) return await socket.sendMessage(sender, { text:`❗ Reply to someone or provide number\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  try {
    const ppUrl = await socket.profilePictureUrl(tgt, 'image');
    await socket.sendMessage(sender, { image: { url: ppUrl }, caption: box(`🖼️ \`PROFILE PICTURE\``, `👤 *User:* ${tgt}\n📸 *Here is their profile picture!*`) }, { quoted: msg });
  } catch(e){ await socket.sendMessage(sender, { text:`❌ No profile picture / Error: ${e.message}` }, { quoted: msg }); }
  break;
}

// ══════════════════════════════════════════════════════
// FUN COMMANDS
// ══════════════════════════════════════════════════════
case 'joke': {
  const jokes = [
    '😂 Why don\'t scientists trust atoms?\nBecause they *make up everything!* 🔬',
    '😲 I told my wife she was drawing eyebrows too high.\nShe looked *surprisingly* at me! 👀',
    '🌾 Why did the scarecrow win an award?\nBecause he was *outstanding in his field!*',
    '📚 I\'m reading a book about anti-gravity.\nIt\'s *impossible to put down!* 😂',
    '🐄 Why do cows wear bells?\nBecause their *horns don\'t work!* 📯',
    '💻 Why do programmers prefer dark mode?\nBecause *light attracts bugs!* 🐛',
    '☕ A SQL query walks into a bar...\nAsks two tables: *"Can I JOIN you?"* 😂',
  ];
  const joke = jokes[Math.floor(Math.random() * jokes.length)];
  await socket.sendMessage(sender, {
    text: box(`😂 \`JOKE TIME! 🤣\``, joke)
  }, { quoted: msg });
  break;
}
case 'quote': {
  const quotes = [
    { q: 'The only way to do great work is to love what you do.', a: 'Steve Jobs' },
    { q: 'Life is what happens when you\'re busy making other plans.', a: 'John Lennon' },
    { q: 'In the middle of every difficulty lies opportunity.', a: 'Albert Einstein' },
    { q: 'It does not matter how slowly you go as long as you do not stop.', a: 'Confucius' },
    { q: 'Success is not final, failure is not fatal.', a: 'Winston Churchill' },
    { q: 'Code is like humor. When you have to explain it, it\'s bad.', a: 'Cory House' },
    { q: 'First, solve the problem. Then, write the code.', a: 'John Johnson' },
    { q: 'Simplicity is the soul of efficiency.', a: 'Austin Freeman' },
  ];
  const qt = quotes[Math.floor(Math.random() * quotes.length)];
  await socket.sendMessage(sender, {
    text: box(`💬 \`QUOTE OF THE DAY 📖\``,
      `_"${qt.q}"_\n\n` +
      `✍️ *— ${qt.a}*`)
  }, { quoted: msg });
  break;
}
case 'roast': {
  const roasts = [
    'You\'re like a software update — whenever I see you, I think *"Not now."* 💻',
    'You\'re the human equivalent of a *404 error* 🚫',
    'I\'d roast you but my parents told me *not to burn trash* 🗑️',
    'You\'re proof that even *evolution makes mistakes* 😬',
    'You\'re like a cloud. When you disappear, *it\'s a beautiful day* ☁️',
    'You have something on your chin... no, the *third one down* 😂',
    'I\'d call you a clown, but that would be *an insult to clowns* 🤡',
  ];
  await socket.sendMessage(sender, {
    text: box(`🔥 \`MEGA ROAST! 😈\``,
      `*Roasting @${senderNumber}:* 🎯\n\n` +
      `${roasts[Math.floor(Math.random() * roasts.length)]}`)
  }, { quoted: msg });
  break;
}
case 'dice': {
  const roll = Math.floor(Math.random() * 6) + 1;
  const faces = ['⚀','⚁','⚂','⚃','⚄','⚅'];
  const rollMsgs = ['', '😬 Ouch! Try again!', '😐 Meh...', '👀 Not bad!', '🙂 Getting lucky!', '😎 Great roll!', '🎉 PERFECT! MAX ROLL!'];
  await socket.sendMessage(sender, {
    text: box(`🎲 \`DICE ROLL!\``,
      `🎲 *Rolling the dice...*\n\n` +
      `${faces[roll-1]}  *You rolled: ${roll} / 6*\n\n` +
      `💬 ${rollMsgs[roll]}`)
  }, { quoted: msg });
  break;
}
case 'coin': {
  const isHeads = Math.random() < 0.5;
  await socket.sendMessage(sender, {
    text: box(`🪙 \`COIN FLIP!\``,
      `🪙 *Flipping the coin...*\n\n` +
      `${isHeads ? '🌕 *HEADS!* 👑' : '🌑 *TAILS!* 🔄'}\n\n` +
      `${isHeads ? '✨ Crown side up!' : '💰 Reverse side up!'}`)
  }, { quoted: msg });
  break;
}
case 'ship': {
  const mentioned_ship = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
  const pct = Math.floor(Math.random() * 101);
  const filled = Math.floor(pct / 10);
  const bar = '❤️'.repeat(filled) + '🖤'.repeat(10 - filled);
  const result = pct > 80 ? '💍 *Perfect Match! Marry already!*' :
                 pct > 60 ? '💕 *Great couple vibes!*' :
                 pct > 40 ? '🤔 *Maybe... give it a try?*' :
                 pct > 20 ? '😬 *Awkward energy...*' : '💔 *Absolutely not!*';
  await socket.sendMessage(sender, {
    text: box(`💕 \`SHIP METER! 💘\``,
      `👤 *@${senderNumber}*\n` +
      `💞\n` +
      `👤 *@${mentioned_ship?.split('@')[0] || '???'}*\n\n` +
      `${bar}\n` +
      `💘 *Match Rate: ${pct}%*\n\n` +
      `${result}`)
  }, { quoted: msg });
  break;
}
case '8ball': {
  const q8 = args.join(' ').trim() || 'Your question';
  const answers8 = [
    '✅ *Yes, definitely!*', '✅ *Without a doubt!*', '✅ *Signs point to yes!*',
    '✅ *Most likely!*', '🔮 *It is certain!*',
    '🤔 *Reply hazy, try again*', '🤔 *Ask again later*', '🤔 *Cannot predict now*',
    "❌ *Don't count on it*", '❌ *My reply is NO*', '❌ *Very doubtful*',
  ];
  const ans8 = answers8[Math.floor(Math.random() * answers8.length)];
  await socket.sendMessage(sender, {
    text: box(`🎱 \`MAGIC 8 BALL 🔮\``,
      `❓ *Question:*\n_${q8}_\n\n` +
      `🎱 *The ball says:*\n${ans8}`)
  }, { quoted: msg });
  break;
}
case 'compliment': {
  const comps = [
    '✨ You have a *smile that could light up any room!* 😊',
    '🌍 You make the world a *better place just by being in it!* 🌟',
    '🧠 You are *incredibly smart* — never doubt that!',
    '💜 Your *kindness inspires* everyone around you!',
    '⭐ You are *absolutely extraordinary!* Never forget that!',
    '🦋 The world is honestly *lucky to have someone like you!*',
    '💪 You are so much *stronger than you think!* Keep going!',
  ];
  await socket.sendMessage(sender, {
    text: box(`💐 \`COMPLIMENT! 💝\``,
      `*Hey @${senderNumber}!* 👋\n\n` +
      `${comps[Math.floor(Math.random() * comps.length)]}`)
  }, { quoted: msg });
  break;
}
case 'truth': {
  const truths = [
    'What\'s the most *embarrassing thing* that ever happened to you? 😳',
    'What is your *biggest fear* and why? 😨',
    'Have you ever *lied to get out of trouble?* Tell us! 😏',
    'What is your most embarrassing *guilty pleasure?* 🤫',
    'Who was your *first crush* and what happened? 💘',
    'What\'s something you\'ve *never told anyone?* 🤐',
    'What is the *worst thing* you have ever done? 😈',
  ];
  await socket.sendMessage(sender, {
    text: box(`🎯 \`TRUTH TIME! 😳\``,
      `*@${senderNumber} must answer honestly:* 👇\n\n` +
      `❓ _${truths[Math.floor(Math.random() * truths.length)]}_\n\n` +
      `⚠️ *No lies allowed!* 🔍`)
  }, { quoted: msg });
  break;
}
case 'dare': {
  const dares = [
    'Send a voice message *singing for 10 seconds!* 🎤',
    'Change your profile picture *for 1 hour!* 📸',
    'Send a *funny selfie right now!* 🤳',
    'Type the next 5 messages *with your nose!* 👃',
    'Do *10 jumping jacks* and voice note the proof! 🏃',
    'Send a message to your *last contact* saying "I miss you" 😂',
    'Change your WhatsApp status to your *most embarrassing photo!* 😱',
  ];
  await socket.sendMessage(sender, {
    text: box(`💥 \`DARE CHALLENGE! 😈\``,
      `*@${senderNumber} your dare is:* 🎯\n\n` +
      `🎯 _${dares[Math.floor(Math.random() * dares.length)]}_\n\n` +
      `⚡ *Do it or leave the chat!* 😂`)
  }, { quoted: msg });
  break;
}
case 'choose': {
  if (!args.length) {
    return await socket.sendMessage(sender, {
      text: box(`🎯 \`CHOOSE\``, `❗ *Usage:* .choose A | B | C\nExample: .choose Pizza | Burger | Sushi`)
    }, { quoted: msg });
  }
  const opts_ch = args.join(' ').split('|').map(o => o.trim()).filter(Boolean);
  if (opts_ch.length < 2) return await socket.sendMessage(sender, {
    text: box(`🎯 \`CHOOSE\``, `❗ Provide at least *2 options* separated by |`)
  }, { quoted: msg });
  const chosen_ch = opts_ch[Math.floor(Math.random() * opts_ch.length)];
  const optList_ch = opts_ch.map((o, i) => `${i+1}. ${o === chosen_ch ? `*${o}* ✅` : o}`).join('\n');
  await socket.sendMessage(sender, {
    text: box(`🎯 \`I CHOOSE...\``,
      `📋 *Options:*\n${optList_ch}\n\n` +
      `🎯 *My pick:* *${chosen_ch}* ✅`)
  }, { quoted: msg });
  break;
}

// ══════════════════════════════════════════════════════
// AI PLUGIN
// ══════════════════════════════════════════════════════
case 'ai':
case 'ask': {
  const question = args.join(' ').trim();
  if (!question) return await socket.sendMessage(sender, { text:`❗ Usage: .ai <your question>\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  try { await socket.sendPresenceUpdate('composing', sender); } catch(_){}
  try {
    await socket.sendMessage(sender, { react: { text:'🤖', key: msg.key } });
    const SAMURAI_AI_URL = process.env.SAMURAI_AI_URL||'http://localhost:3000';
    const SAMURAI_AI_KEY = process.env.SAMURAI_AI_KEY||'';
    const res = await axios.get(`${SAMURAI_AI_URL}/api/ask`, { params:{ q: question }, headers:{ 'x-api-key': SAMURAI_AI_KEY }, timeout: 30000 });
    const reply = res.data?.reply||'No response.';
    const lat   = res.data?.latency_ms ? `${res.data.latency_ms}ms` : '—';
    await socket.sendMessage(sender, {
      text:`*╭━━━━━━━━━━━━━━━━━━━━━━━➤*\n*┣━➤ 🤖 \`AI REPLY\`*\n*╰━━━━━━━━━━━━━━━━━━━━━━━➤*\n\n❓ *Q:* ${question}\n\n💬 *A:* ${reply}\n\n┌─────────────────────────\n│ ⚡ Latency : ${lat}\n│ 🧠 Model   : Claude AI\n└─────────────────────────\n\n> © ${OWNER_NAME}`
    }, { quoted: metaQ });
  } catch(e){
    await socket.sendMessage(sender, { text:`❌ AI Error: ${e.response?.data?.error||e.message}\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  }
  break;
}
case 'aichat': {
  const userMsg = args.join(' ').trim();
  if (!userMsg) return await socket.sendMessage(sender, { text:`❗ Usage: .aichat <message>\nReset: .aireset\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  try { await socket.sendPresenceUpdate('composing', sender); } catch(_){}
  await socket.sendMessage(sender, { react: { text:'💬', key: msg.key } });
  if (!global.aiChatHistory) global.aiChatHistory = new Map();
  if (!global.aiSystemPrompts) global.aiSystemPrompts = new Map();
  const hKey = `${number}_${senderNumber}`;
  const history = global.aiChatHistory.get(hKey) || [];
  try {
    const SAMURAI_AI_URL = process.env.SAMURAI_AI_URL||'http://localhost:3000';
    const SAMURAI_AI_KEY = process.env.SAMURAI_AI_KEY||'';
    const body = { message: userMsg, history };
    const sysP = global.aiSystemPrompts.get(hKey);
    if (sysP) body.system = sysP;
    const res = await axios.post(`${SAMURAI_AI_URL}/api/chat`, body, { headers:{'x-api-key':SAMURAI_AI_KEY,'Content-Type':'application/json'}, timeout:30000 });
    const reply = res.data?.reply||'No response.';
    history.push({ role:'user', content: userMsg });
    history.push({ role:'assistant', content: reply });
    if (history.length > 20) history.splice(0, 2);
    global.aiChatHistory.set(hKey, history);
    await socket.sendMessage(sender, {
      text:`*╭━━━━━━━━━━━━━━━━━━━━━━━➤*\n*┣━➤ 💬 \`AI CHAT\`*\n*╰━━━━━━━━━━━━━━━━━━━━━━━➤*\n\n${reply}\n\n┌─────────────────────────\n│ 🔄 Turn    : #${Math.floor(history.length/2)}\n│ 💡 ${config.PREFIX}aireset to clear\n└─────────────────────────\n\n> © ${OWNER_NAME}`
    }, { quoted: msg });
  } catch(e){ await socket.sendMessage(sender, { text:`❌ AI Chat Error: ${e.response?.data?.error||e.message}` }, { quoted: msg }); }
  break;
}
case 'aireset': {
  if (!global.aiChatHistory) global.aiChatHistory = new Map();
  if (!global.aiSystemPrompts) global.aiSystemPrompts = new Map();
  const hKey = `${number}_${senderNumber}`;
  global.aiChatHistory.delete(hKey);
  global.aiSystemPrompts.delete(hKey);
  await socket.sendMessage(sender, { text:`✅ AI chat history cleared!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  break;
}
case 'aiset': {
  if (!global.aiSystemPrompts) global.aiSystemPrompts = new Map();
  const hKey = `${number}_${senderNumber}`;
  const prompt = args.join(' ').trim();
  if (!prompt) {
    const cur = global.aiSystemPrompts.get(hKey) || 'Default assistant';
    return await socket.sendMessage(sender, { text:`⚙ *AI System Prompt*\n\nCurrent: ${cur}\n\nUsage: .aiset You are a funny comedian.\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  }
  global.aiSystemPrompts.set(hKey, prompt);
  if (global.aiChatHistory) global.aiChatHistory.delete(hKey);
  await socket.sendMessage(sender, { text:`✅ AI personality set!\n\n${prompt}\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  break;
}

// ══════════════════════════════════════════════════════
// SONG
// ══════════════════════════════════════════════════════
case 'song': {
  const q = args.join(' ').trim();
  if (!q) return await socket.sendMessage(sender, { text:`❗ Usage: .song <title or URL>\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  try { await socket.sendPresenceUpdate('recording', sender); } catch(_){}
  try {
    let videoUrl = null;
    const ytMatch = q.match(/(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    if (ytMatch) { videoUrl = `https://www.youtube.com/watch?v=${ytMatch[1]}`; }
    else {
      const searchRes = await axios.get(`https://movanest.xyz/v2/ytsearch?query=${encodeURIComponent(q)}`, { timeout: 15000 }).then(r=>r.data).catch(()=>null);
      const first = (searchRes?.results||[]).find(r=>r.type==='video');
      if (!first) return await socket.sendMessage(sender, { text:`❌ No results found for: ${q}\n\n> © ${OWNER_NAME}` }, { quoted: msg });
      videoUrl = first.url;
    }
    await socket.sendMessage(sender, { text:`🎵 *Downloading:* ${q}\n⏳ Please wait...\n\n> © ${OWNER_NAME}` }, { quoted: msg });
    const apiRes = await axios.get(`https://movanest.xyz/v2/ytmp3?url=${encodeURIComponent(videoUrl)}`, { timeout: 30000 }).then(r=>r.data).catch(()=>null);
    if (!apiRes?.downloadUrl) return await socket.sendMessage(sender, { text:`❌ Download failed!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
    const audioRes = await axios.get(apiRes.downloadUrl, { responseType:'arraybuffer', timeout: 60000 });
    const audioBuf = Buffer.from(audioRes.data);
    await socket.sendMessage(sender, { audio: audioBuf, mimetype:'audio/mpeg', fileName:`${apiRes.title||q}.mp3` }, { quoted: msg });
  } catch(e){ await socket.sendMessage(sender, { text:`❌ Song error: ${e.message}\n\n> © ${OWNER_NAME}` }, { quoted: msg }); }
  break;
}

// ══════════════════════════════════════════════════════
// VIDEO
// ══════════════════════════════════════════════════════
case 'video': {
  const q = args.join(' ').trim();
  if (!q) return await socket.sendMessage(sender, { text:`❗ Usage: .video <title or URL>\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  try { await socket.sendPresenceUpdate('recording', sender); } catch(_){}
  try {
    let videoUrl = null;
    const ytMatch = q.match(/(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    if (ytMatch) { videoUrl = `https://www.youtube.com/watch?v=${ytMatch[1]}`; }
    else {
      const searchRes = await axios.get(`https://movanest.xyz/v2/ytsearch?query=${encodeURIComponent(q)}`, { timeout: 15000 }).then(r=>r.data).catch(()=>null);
      const first = (searchRes?.results||[]).find(r=>r.type==='video');
      if (!first) return await socket.sendMessage(sender, { text:`❌ No results found!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
      videoUrl = first.url;
    }
    await socket.sendMessage(sender, { text:`🎬 *Downloading:* ${q}\n⏳ Please wait...\n\n> © ${OWNER_NAME}` }, { quoted: msg });
    const apiRes = await axios.get(`https://movanest.xyz/v2/ytmp4?url=${encodeURIComponent(videoUrl)}`, { timeout: 30000 }).then(r=>r.data).catch(()=>null);
    if (!apiRes?.downloadUrl) return await socket.sendMessage(sender, { text:`❌ Download failed!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
    const vidRes = await axios.get(apiRes.downloadUrl, { responseType:'arraybuffer', timeout: 120000 });
    const vidBuf = Buffer.from(vidRes.data);
    await socket.sendMessage(sender, { video: vidBuf, mimetype:'video/mp4', fileName:`${apiRes.title||q}.mp4` }, { quoted: msg });
  } catch(e){ await socket.sendMessage(sender, { text:`❌ Video error: ${e.message}\n\n> © ${OWNER_NAME}` }, { quoted: msg }); }
  break;
}

// ══════════════════════════════════════════════════════
// ADD / DELADD (Bot Admins)
// ══════════════════════════════════════════════════════
case 'add': {
  if (!isOwner) return await socket.sendMessage(sender, { text:`⛔ Owner Only!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  const jidToAdd = args[0];
  if (!jidToAdd) return await socket.sendMessage(sender, { text:`❗ Usage: .add <number or JID>\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  await addAdminToMongo(jidToAdd.includes('@') ? jidToAdd : `${jidToAdd.replace(/[^0-9]/g,'')}@s.whatsapp.net`);
  await socket.sendMessage(sender, { text:`✅ Admin added: ${jidToAdd}\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  break;
}
case 'deladd': {
  if (!isOwner) return await socket.sendMessage(sender, { text:`⛔ Owner Only!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  const jidToDel = args[0];
  if (!jidToDel) return await socket.sendMessage(sender, { text:`❗ Usage: .deladd <number or JID>\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  await removeAdminFromMongo(jidToDel.includes('@') ? jidToDel : `${jidToDel.replace(/[^0-9]/g,'')}@s.whatsapp.net`);
  await socket.sendMessage(sender, { text:`✅ Admin removed: ${jidToDel}\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  break;
}
case 'admins': {
  const list = await loadAdminsFromMongo();
  const txt = list.length ? list.map((a,i)=>`${i+1}. ${a}`).join('\n') : 'No admins set.';
  await socket.sendMessage(sender, { text: box(`👑 \`BOT ADMINS (${list.length})\``, list.length ? list.map((a,i)=>`${i+1}. \`${a}\``).join('\n') : '_No admins set_') }, { quoted: msg });
  break;
}

// ══════════════════════════════════════════════════════
// TAGALL
// ══════════════════════════════════════════════════════
case 'tagall': {
  if (!jid.endsWith('@g.us')) return await socket.sendMessage(sender, { text:`❗ Group only!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  try {
    const meta = await socket.groupMetadata(jid);
    const mentions = meta.participants.map(p=>p.id);
    const tagText = mentions.map(id=>`@${id.split('@')[0]}`).join(' ');
    await socket.sendMessage(jid, { text: box(`📢 \`TAG ALL! 📣\``, `${args.join(' ')||'*Attention everyone!*'}\n\n${tagText}`), mentions });
  } catch(e){ await socket.sendMessage(sender, { text:`❌ Error: ${e.message}` }, { quoted: msg }); }
  break;
}

// ══════════════════════════════════════════════════════
// GJID
// ══════════════════════════════════════════════════════
case 'gjid': {
  if (!jid.endsWith('@g.us')) return await socket.sendMessage(sender, { text:`❗ Group only!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  try {
    const meta = await socket.groupMetadata(jid);
    await socket.sendMessage(sender, {
      text: box(`📝 \`GROUP INFO\``,
        `📛 *Name    :* ${meta.subject}\n` +
        `🆔 *JID     :*\n\`${meta.id}\`\n` +
        `👥 *Members :* ${meta.participants.length}\n` +
        `🔒 *Restrict:* ${meta.announce ? 'Yes' : 'No'}`)
    }, { quoted: msg });
  } catch(e){ await socket.sendMessage(sender, { text:`❌ Error: ${e.message}` }, { quoted: msg }); }
  break;
}

// ══════════════════════════════════════════════════════
// DELETEME
// ══════════════════════════════════════════════════════
case 'deleteme': {
  const sessionOwner = number.replace(/[^0-9]/g,'');
  if (senderNumber !== sessionOwner && !isOwner) {
    return await socket.sendMessage(sender, { text:`❌ Permission denied!\n\n> © ${OWNER_NAME}` }, { quoted: msg });
  }
  try {
    await removeSessionFromMongo(sessionOwner);
    await removeNumberFromMongo(sessionOwner);
    const sessTmp = path.join(os.tmpdir(), `session_${sessionOwner}`);
    try { if (fs.existsSync(sessTmp)) fs.removeSync(sessTmp); } catch(_){}
    await socket.sendMessage(sender, { text: box(`🗑️ \`SESSION DELETED\``, `✅ *Your session has been removed!*\n\n👋 Goodbye! See you next time!`) }, { quoted: msg });
    await delay(2000);
    try { if (typeof socket.logout === 'function') await socket.logout().catch(()=>{}); } catch(_){}
    try { socket.ws?.close(); } catch(_){}
    activeSockets.delete(sessionOwner);
    socketCreationTime.delete(sessionOwner);
  } catch(e){ await socket.sendMessage(sender, { text:`❌ Error: ${e.message}` }, { quoted: msg }); }
  break;
}

// ══════════════════════════════════════════════════════
// PLUGINS LIST
// ══════════════════════════════════════════════════════
case 'plugins': {
  if (!loadedPlugins.size) {
    return await socket.sendMessage(sender, {
      text: box(`🔌 \`PLUGINS\``, `📭 *No plugins loaded yet!*\n\n💡 Drop .js files into the \`plugins/\` folder!`)
    }, { quoted: msg });
  }
  const seen = new Set();
  const lines = [];
  for (const [cmd, mod] of loadedPlugins) {
    if (!seen.has(mod.name||cmd)) {
      seen.add(mod.name||cmd);
      lines.push(`• *${mod.name||cmd}*: ${mod.commands.map(c=>config.PREFIX+c).join(', ')}${mod.description ? '\n  _'+mod.description+'_' : ''}`);
    }
  }
  await socket.sendMessage(sender, { text: box(`🔌 \`LOADED PLUGINS (${seen.size})\``, lines.join('\n')) }, { quoted: msg });
  break;
}


// ══════════════════════════════════════════════════════
// MOVIE SEARCH + DOWNLOAD
// ══════════════════════════════════════════════════════
case 'movie':
case 'moviedl': {
  // ── Premium/Admin check (MongoDB-based) ──
  const botAdmins  = await loadAdminsFromMongo();
  const premDoc    = await configsCol?.findOne({ type: 'premium_users' }).catch(()=>null);
  const premUsers  = premDoc?.users || [];

  const isMovAdmin = isOwner || botAdmins.includes(nowsender) || botAdmins.includes(senderNumber+'@s.whatsapp.net');
  const isMovPrem  = isMovAdmin || premUsers.includes(senderNumber) || premUsers.includes(nowsender);

  const premiumMsg = box(`💎 \`PREMIUM ONLY! 🔒\``,
    `⛔ *This command requires Premium access!*\n\n` +
    `┌──────────────────────────────\n` +
    `│ 💰 Price   : *Rs. 100/month*\n` +
    `│ 📲 Payment : *94728567184*\n` +
    `│ 💳 Method  : Dialog/Mobitel Pay\n` +
    `└──────────────────────────────\n\n` +
    `📩 After payment, send screenshot to owner!\n` +
    `✅ Access activated within *5 minutes.*`
  );

  if (!isMovPrem) {
    await socket.sendMessage(sender, { text: premiumMsg }, { quoted: msg });
    break;
  }

  // ── Movie search / download ──
  const query = args.join(' ').trim();
  if (!query) {
    await socket.sendMessage(sender, {
      text: box(`🎬 \`MOVIE SEARCH\``,
        `❗ *Usage:* .movie <movie name>\n\n` +
        `📽️ Example: .movie Avengers Endgame\n\n` +
        `💡 Bot will show results — reply with number to download!`)
    }, { quoted: msg });
    break;
  }

  // ── Check reply-to-download (user replied with a number) ──
  const quotedCtx = msg.message?.extendedTextMessage?.contextInfo;
  const isNumReply = args.length === 1 && /^[1-9]$|^10$/.test(args[0]) && quotedCtx;
  if (isNumReply) {
    // User replied with a number to a movie list
    const idx = parseInt(args[0]) - 1;
    if (!global.movieResultsMap) global.movieResultsMap = new Map();
    const movieList = global.movieResultsMap.get(sender);
    if (!movieList || idx >= movieList.length || idx < 0) {
      await socket.sendMessage(sender, {
        text: box(`🎬 \`MOVIE DOWNLOAD\``, `❌ *Invalid selection!*\nSearch again with .movie <name>`)
      }, { quoted: msg });
      break;
    }
    const selected = movieList[idx];
    try {
      await socket.sendPresenceUpdate('recording', sender);
      await socket.sendMessage(sender, {
        text: box(`🎬 \`DOWNLOADING...\``,
          `⏳ *Fetching:* _${selected.title}_\n\n` +
          `📥 Please wait, this may take a moment...`)
      }, { quoted: msg });

      const dlRes = await axios.get(`https://pupil-eta.vercel.app/download?url=${encodeURIComponent(selected.url||selected.link||'')}`, { timeout: 30000 }).catch(()=>null);
      const dlUrl = dlRes?.data?.downloadUrl || dlRes?.data?.url || selected.downloadUrl || null;

      if (dlUrl) {
        await socket.sendMessage(sender, {
          video: { url: dlUrl },
          caption: box(`🎬 \`${selected.title?.toUpperCase() || 'MOVIE'}\``,
            `✅ *Download ready!*\n\n` +
            `🎬 *Title  :* ${selected.title || 'N/A'}\n` +
            `⭐ *Rating :* ${selected.rating || 'N/A'}\n` +
            `📅 *Year   :* ${selected.year || 'N/A'}\n` +
            `🎭 *Genre  :* ${selected.genre || 'N/A'}`),
          mimetype: 'video/mp4',
          fileName: `${selected.title || 'movie'}.mp4`,
        }, { quoted: msg });
        global.movieResultsMap.delete(sender);
      } else {
        // Send link as fallback
        await socket.sendMessage(sender, {
          text: box(`🎬 \`MOVIE LINK\``,
            `✅ *Found download link:*\n\n` +
            `🎬 *${selected.title}*\n\n` +
            `🔗 ${selected.url || selected.link || 'Link unavailable'}\n\n` +
            `⚠️ _Direct video send failed — use the link above_`)
        }, { quoted: msg });
      }
    } catch(e) {
      await socket.sendMessage(sender, {
        text: box(`❌ \`DOWNLOAD FAILED\``, `Error: ${e.message}\n\nTry again with .movie <name>`)
      }, { quoted: msg });
    }
    break;
  }

  // ── New search ──
  try {
    await socket.sendPresenceUpdate('composing', sender);

    // Cache check
    if (!global.movieCacheMap) global.movieCacheMap = new Map();
    let results = global.movieCacheMap.get(query.toLowerCase());

    if (!results) {
      const apiUrl = `https://pupil-eta.vercel.app/search?q=${encodeURIComponent(query)}`;
      const response = await axios.get(apiUrl, { timeout: 15000 });
      results = response.data?.result || response.data?.results || response.data || [];
      if (!Array.isArray(results) || !results.length) {
        return await socket.sendMessage(sender, {
          text: box(`🎬 \`MOVIE SEARCH\``, `❌ *No results found for:* _${query}_\n\nTry a different name!`)
        }, { quoted: msg });
      }
      global.movieCacheMap.set(query.toLowerCase(), results);
      setTimeout(() => global.movieCacheMap.delete(query.toLowerCase()), 5 * 60 * 1000);
    }

    const top10 = results.slice(0, 10);

    // Save for download step
    if (!global.movieResultsMap) global.movieResultsMap = new Map();
    global.movieResultsMap.set(sender, top10);
    setTimeout(() => global.movieResultsMap.delete(sender), 5 * 60 * 1000);

    const listText =
      `🔎 *Search:* _${query}_\n\n` +
      top10.map((v, i) =>
        `*${i+1}.* 🎬 ${v.title || v.name || 'Unknown'}` +
        (v.year ? ` _(${v.year})_` : '') +
        (v.rating ? ` ⭐${v.rating}` : '')
      ).join('\n') +
      `\n\n💡 *Reply with a number (1-${top10.length}) to download*`;

    const thumbnail = top10[0]?.image || top10[0]?.thumbnail || top10[0]?.poster || useLogo;

    try {
      await socket.sendMessage(sender, {
        image: { url: thumbnail },
        caption: box(`🎬 \`MOVIE RESULTS (${top10.length})\``, listText),
      }, { quoted: msg });
    } catch(_) {
      await socket.sendMessage(sender, {
        text: box(`🎬 \`MOVIE RESULTS (${top10.length})\``, listText)
      }, { quoted: msg });
    }

    // Set up number-reply handler for this search
    if (!global.numberReplyMap) global.numberReplyMap = new Map();
    const movieOptions = top10.map((v, i) => `${i+1}. ${v.title||v.name||'Movie'}`);
    global.numberReplyMap.set(sender, {
      options: movieOptions,
      expiresAt: Date.now() + 5 * 60 * 1000,
      isMovieSearch: true,
    });

  } catch(e) {
    console.error('[movie]', e.message);
    await socket.sendMessage(sender, {
      text: box(`❌ \`MOVIE SEARCH FAILED\``,
        `*Error:* ${e.message}\n\n` +
        `💡 Check your internet connection or try again later.`)
    }, { quoted: msg });
  }
  break;
}

// ── Premium user management (owner only) ──
case 'addprem':
case 'addpremium': {
  if (!isOwner) {
    return await socket.sendMessage(sender, {
      text: box(`⛔ \`ACCESS DENIED\``, `👑 *Owner only command!*`)
    }, { quoted: msg });
  }
  const target = (msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0]?.split('@')[0]) || args[0]?.replace(/[^0-9]/g,'');
  if (!target) {
    return await socket.sendMessage(sender, {
      text: box(`💎 \`ADD PREMIUM\``, `❗ *Usage:* .addprem @user or .addprem <number>`)
    }, { quoted: msg });
  }
  try {
    await initMongo();
    await configsCol.updateOne(
      { type: 'premium_users' },
      { $addToSet: { users: target }, $set: { type: 'premium_users', updatedAt: new Date() } },
      { upsert: true }
    );
    await socket.sendMessage(sender, {
      text: box(`💎 \`PREMIUM ADDED!\``,
        `✅ *@${target} is now a premium user!*\n\n` +
        `💎 Access to: .movie and other premium commands\n` +
        `📅 Added: ${new Date().toLocaleString()}`)
    }, { quoted: msg });
  } catch(e) {
    await socket.sendMessage(sender, { text: box(`❌ \`ERROR\``, e.message) }, { quoted: msg });
  }
  break;
}

case 'delprem':
case 'delpremium': {
  if (!isOwner) {
    return await socket.sendMessage(sender, {
      text: box(`⛔ \`ACCESS DENIED\``, `👑 *Owner only command!*`)
    }, { quoted: msg });
  }
  const target2 = (msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0]?.split('@')[0]) || args[0]?.replace(/[^0-9]/g,'');
  if (!target2) {
    return await socket.sendMessage(sender, {
      text: box(`💎 \`REMOVE PREMIUM\``, `❗ *Usage:* .delprem @user or .delprem <number>`)
    }, { quoted: msg });
  }
  try {
    await initMongo();
    await configsCol.updateOne(
      { type: 'premium_users' },
      { $pull: { users: target2 } }
    );
    await socket.sendMessage(sender, {
      text: box(`💎 \`PREMIUM REMOVED\``, `✅ *@${target2} removed from premium!*`)
    }, { quoted: msg });
  } catch(e) {
    await socket.sendMessage(sender, { text: box(`❌ \`ERROR\``, e.message) }, { quoted: msg });
  }
  break;
}

case 'premlist': {
  if (!isOwner) break;
  try {
    await initMongo();
    const doc = await configsCol.findOne({ type: 'premium_users' });
    const list2 = doc?.users || [];
    await socket.sendMessage(sender, {
      text: box(`💎 \`PREMIUM USERS (${list2.length})\``,
        list2.length
          ? list2.map((u,i) => `*${i+1}.* +${u}`).join('\n')
          : '_No premium users yet_')
    }, { quoted: msg });
  } catch(e) {
    await socket.sendMessage(sender, { text: box(`❌ \`ERROR\``, e.message) }, { quoted: msg });
  }
  break;
}

// ══════════════════════════════════════════════════════
// DEFAULT
// ══════════════════════════════════════════════════════
        default:
          break;
      }
    } catch(err){
      console.error('Command handler error:', err);
      try { await socket.sendMessage(sender, { text:`❌ Error occurred: ${err.message||'Unknown'}\n\n> © ${OWNER_NAME}` }, { quoted: msg }); } catch(_){}
    }
  });
}

// ════════════════════════════════════════════════════════════
//  SETUP MESSAGE HANDLERS
// ════════════════════════════════════════════════════════════

function setupMessageHandlers(socket) {
  socket.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg?.message || msg.key.remoteJid === 'status@broadcast') return;
    if (config.AUTO_RECORDING === 'true') {
      try { await socket.sendPresenceUpdate('recording', msg.key.remoteJid); } catch(_){}
    }
  });
}

// ════════════════════════════════════════════════════════════
//  CLEANUP + AUTO-RESTART
// ════════════════════════════════════════════════════════════

async function deleteSessionAndCleanup(number, socketInstance) {
  const s = number.replace(/[^0-9]/g,'');
  try {
    const sessTmp = path.join(os.tmpdir(), `session_${s}`);
    try { if (fs.existsSync(sessTmp)) fs.removeSync(sessTmp); } catch(_){}
    activeSockets.delete(s); socketCreationTime.delete(s);
    try { await removeSessionFromMongo(s); } catch(_){}
    try { await removeNumberFromMongo(s); } catch(_){}
    try {
      const ownerJid = `${config.OWNER_NUMBER.replace(/[^0-9]/g,'')}@s.whatsapp.net`;
      const cap = formatMessage('👑 SESSION REMOVED', `Number: ${s}\nRemoved due to logout.\nActive: ${activeSockets.size}`, BOT_NAME_FANCY);
      if (socketInstance?.sendMessage) await socketInstance.sendMessage(ownerJid, { image: { url: config.RCD_IMAGE_PATH }, caption: cap });
    } catch(_){}
    console.log(`Cleanup done for ${s}`);
  } catch(e){ console.error('deleteSessionAndCleanup error:', e); }
}

function setupAutoRestart(socket, number) {
  socket.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect } = update;
    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode || lastDisconnect?.error?.statusCode;
      const isLoggedOut = statusCode === 401
        || String(lastDisconnect?.error||'').toLowerCase().includes('logged out')
        || lastDisconnect?.reason === DisconnectReason?.loggedOut;
      if (isLoggedOut) {
        console.log(`${number} logged out. Cleaning up...`);
        try { await deleteSessionAndCleanup(number, socket); } catch(_){}
      } else {
        console.log(`${number} disconnected. Reconnecting in 10s...`);
        try {
          await delay(10000);
          activeSockets.delete(number.replace(/[^0-9]/g,''));
          socketCreationTime.delete(number.replace(/[^0-9]/g,''));
          const mockRes = { headersSent:false, send:()=>{}, status:()=>mockRes };
          await EmpirePair(number, mockRes);
        } catch(_){}
      }
    }
  });
}

// ════════════════════════════════════════════════════════════
//  EMPIREPAIR — Main connect function
// ════════════════════════════════════════════════════════════

async function EmpirePair(number, res) {
  const sanitized = number.replace(/[^0-9]/g,'');
  const sessionPath = path.join(os.tmpdir(), `session_${sanitized}`);
  await initMongo().catch(()=>{});

  // Prefill creds from MongoDB
  try {
    const mongoDoc = await loadCredsFromMongo(sanitized);
    if (mongoDoc?.creds) {
      fs.ensureDirSync(sessionPath);
      fs.writeFileSync(path.join(sessionPath, 'creds.json'), JSON.stringify(mongoDoc.creds, null, 2));
      if (mongoDoc.keys) fs.writeFileSync(path.join(sessionPath, 'keys.json'), JSON.stringify(mongoDoc.keys, null, 2));
    }
  } catch(_){}

  const { state, saveCreds } = await useMultiFileAuthState(sessionPath);
  const logger = pino({ level: process.env.NODE_ENV === 'production' ? 'fatal' : 'debug' });

  try {
    const socket = makeWASocket({
      auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
      printQRInTerminal: false,
      logger,
      browser: ['Ubuntu', 'Chrome', '20.0.04']
    });

    socketCreationTime.set(sanitized, Date.now());
    setupStatusHandlers(socket);
    setupTTSHandler(socket);
    setupCommandHandlers(socket, sanitized);
    setupMessageHandlers(socket);
    setupAutoRestart(socket, sanitized);
    setupNewsletterHandlers(socket, sanitized);

    if (!socket.authState.creds.registered) {
      let retries = config.MAX_RETRIES, code;
      while (retries-- > 0) {
        try { await delay(1500); code = await socket.requestPairingCode(sanitized); break; }
        catch(_){ await delay(2000); }
      }
      if (!res.headersSent) res.send({ code });
    }

    socket.ev.on('creds.update', async () => {
      try {
        await saveCreds();
        const cFile = path.join(sessionPath, 'creds.json');
        const credsObj = JSON.parse(await fs.readFile(cFile, 'utf8'));
        await saveCredsToMongo(sanitized, credsObj, state.keys||null);
      } catch(_){}
    });

    socket.ev.on('connection.update', async (update) => {
      const { connection } = update;
      if (connection === 'open') {
        try {
          await delay(3000);
          const userJid = jidNormalizedUser(socket.user.id);

          // ── Auto-join group + channels ──
          await autoJoinGroupAndChannel(socket).catch(()=>{});

          activeSockets.set(sanitized, socket);
          const userConfig = await loadUserConfigFromMongo(sanitized) || {};
          const useBotName = userConfig.botName || BOT_NAME_FANCY;
          const useLogo    = userConfig.logo    || config.RCD_IMAGE_PATH;

          // Loading message
          let sentMsg = null;
          try {
            sentMsg = await socket.sendMessage(userJid, { image: { url: useLogo }, caption: formatMessage(useBotName, '*`⏳ CONNECTING...`*', useBotName) });
          } catch(_){ try { sentMsg = await socket.sendMessage(userJid, { text:'⏳ Connecting...' }); } catch(_){} }

          await delay(4000);

          // Delete loading, send success
          try { if (sentMsg?.key) await socket.sendMessage(userJid, { delete: sentMsg.key }); } catch(_){}
          const caption = formatMessage(useBotName,
            `✅ *Successfully Connected!*\n\n🔢 Number: +${sanitized}\n🕒 Time: ${getSriLankaTimestamp()}\n🤖 Bot: ${useBotName}\n\n> © ${OWNER_NAME}`,
            useBotName
          );
          try { await socket.sendMessage(userJid, { image: { url: useLogo }, caption }); } catch(_){}

          // ── Auto-generate session password ──
          try {
            const existingPw = await getSessionPasswordFromMongo(sanitized);
            if (!existingPw) {
              const newPw = generatePassword(8);
              await setSessionPasswordInMongo(sanitized, hashPassword(newPw));
              await socket.sendMessage(userJid, {
                text: `🔐 *SAMURAI XMD — SESSION PASSWORD*\n\n` +
                      `╭━━━━━━━━━━━━━━━━━━➤\n` +
                      `┣━➤ 📞 Number  : +${sanitized}\n` +
                      `┣━➤ 🔑 Password: \`${newPw}\`\n` +
                      `╰━━━━━━━━━━━━━━━━━━➤\n\n` +
                      `💡 Use this to login to your bot dashboard.\n` +
                      `⚠️ Save it! Change anytime with .setpw\n\n` +
                      `> © SAMURAI XMD`
              });
              console.log(`🔑 Password generated for ${sanitized}: ${newPw}`);
            }
          } catch(pwErr){ console.error('Password gen error:', pwErr); }

          // Notify admins
          try {
            const admins = await loadAdminsFromMongo();
            const adminCaption = formatMessage(`${useBotName} — Connected`,
              `📞 Number: +${sanitized}\n🕒 At: ${getSriLankaTimestamp()}\n👥 Active: ${activeSockets.size}`,
              BOT_NAME_FANCY
            );
            for (const admin of admins) {
              try {
                const to = admin.includes('@') ? admin : `${admin}@s.whatsapp.net`;
                await socket.sendMessage(to, { image: { url: useLogo }, caption: adminCaption });
              } catch(_){}
            }
          } catch(_){}

          await addNumberToMongo(sanitized);
        } catch(e){
          console.error('Connection open error:', e);
          try { exec(`pm2 restart ${process.env.PM2_NAME||'NIKKA-MINI-main'}`); } catch(_){}
        }
      }
      if (connection === 'close') {
        try { if (fs.existsSync(sessionPath)) fs.removeSync(sessionPath); } catch(_){}
      }
    });

    activeSockets.set(sanitized, socket);
  } catch(error){
    console.error('Pairing error:', error);
    socketCreationTime.delete(sanitized);
    if (!res.headersSent) res.status(503).send({ error: 'Service Unavailable' });
  }
}

// ════════════════════════════════════════════════════════════
//  EXPRESS ENDPOINTS
// ════════════════════════════════════════════════════════════

// ── Newsletter ──
router.post('/newsletter/add', async (req,res)=>{
  const { jid, emojis } = req.body;
  if (!jid) return res.status(400).json({ error:'jid required' });
  if (!jid.endsWith('@newsletter')) return res.status(400).json({ error:'Invalid newsletter jid' });
  try { await addNewsletterToMongo(jid, Array.isArray(emojis)?emojis:[]); res.json({ status:'ok', jid }); }
  catch(e){ res.status(500).json({ error: e.message }); }
});
router.post('/newsletter/remove', async (req,res)=>{
  const { jid } = req.body;
  if (!jid) return res.status(400).json({ error:'jid required' });
  try { await removeNewsletterFromMongo(jid); res.json({ status:'ok', jid }); }
  catch(e){ res.status(500).json({ error: e.message }); }
});
router.get('/newsletter/list', async (req,res)=>{
  try { res.json({ status:'ok', channels: await listNewslettersFromMongo() }); }
  catch(e){ res.status(500).json({ error: e.message }); }
});

// ── Admins ──
router.post('/admin/add', async (req,res)=>{
  const { jid, adminKey } = req.body;
  if (adminKey !== ADMIN_MASTER_KEY) return res.status(403).json({ ok:false, error:'Invalid admin key' });
  if (!jid) return res.status(400).json({ error:'jid required' });
  try { await addAdminToMongo(jid); res.json({ status:'ok', jid }); }
  catch(e){ res.status(500).json({ error: e.message }); }
});
router.post('/admin/remove', async (req,res)=>{
  const { jid, adminKey } = req.body;
  if (adminKey !== ADMIN_MASTER_KEY) return res.status(403).json({ ok:false, error:'Invalid admin key' });
  if (!jid) return res.status(400).json({ error:'jid required' });
  try { await removeAdminFromMongo(jid); res.json({ status:'ok', jid }); }
  catch(e){ res.status(500).json({ error: e.message }); }
});
router.get('/api/admins', async (req,res)=>{
  try { res.json({ ok:true, list: await loadAdminsFromMongo() }); }
  catch(e){ res.status(500).json({ ok:false, error: e.message }); }
});

// ── Bot pairing ──
router.get('/', async (req,res)=>{
  const { number } = req.query;
  if (!number) return res.status(400).json({ error:'Number required' });
  if (activeSockets.has(number.replace(/[^0-9]/g,''))) return res.json({ status:'already_connected' });
  await EmpirePair(number, res);
});

// ── Sessions ──
router.get('/active', (req,res)=>{
  res.json({ ok:true, count: activeSockets.size, active: Array.from(activeSockets.keys()), timestamp: getSriLankaTimestamp() });
});
router.get('/api/active', async (req,res)=>{
  try { const keys = Array.from(activeSockets.keys()); res.json({ ok:true, active: keys, count: keys.length }); }
  catch(e){ res.status(500).json({ ok:false, error: e.message }); }
});
router.get('/api/sessions', async (req,res)=>{
  try {
    await initMongo();
    const docs = await sessionsCol.find({}, { projection:{ number:1, updatedAt:1 } }).sort({ updatedAt:-1 }).toArray();
    res.json({ ok:true, sessions: docs });
  } catch(e){ res.status(500).json({ ok:false, error: e.message }); }
});
router.post('/api/session/delete', async (req,res)=>{
  try {
    const { number } = req.body;
    if (!number) return res.status(400).json({ ok:false, error:'number required' });
    const s = String(number).replace(/[^0-9]/g,'');
    const sock = activeSockets.get(s);
    if (sock) {
      try { if (typeof sock.logout==='function') await sock.logout().catch(()=>{}); } catch(_){}
      try { sock.ws?.close(); } catch(_){}
      activeSockets.delete(s); socketCreationTime.delete(s);
    }
    await removeSessionFromMongo(s);
    await removeNumberFromMongo(s);
    try { const t = path.join(os.tmpdir(),`session_${s}`); if (fs.existsSync(t)) fs.removeSync(t); } catch(_){}
    res.json({ ok:true, message:`Session ${s} removed` });
  } catch(e){ res.status(500).json({ ok:false, error: e.message }); }
});

// ── Connect all ──
router.get('/connect-all', async (req,res)=>{
  try {
    const numbers = await getAllNumbersFromMongo();
    if (!numbers.length) return res.status(404).json({ error:'No numbers found' });
    const results = [];
    for (const n of numbers) {
      if (activeSockets.has(n)) { results.push({ number:n, status:'already_connected' }); continue; }
      const mockRes = { headersSent:false, send:()=>{}, status:()=>mockRes };
      await EmpirePair(n, mockRes);
      results.push({ number:n, status:'initiated' });
    }
    res.json({ status:'success', connections: results });
  } catch(e){ res.status(500).json({ error: e.message }); }
});

// ── Ping ──
router.get('/ping', (req,res)=>{
  res.json({ status:'active', botName: BOT_NAME_FANCY, activeSessions: activeSockets.size });
});

// ── Newsletters (api) ──
router.get('/api/newsletters', async (req,res)=>{
  try { res.json({ ok:true, list: await listNewslettersFromMongo() }); }
  catch(e){ res.status(500).json({ ok:false, error: e.message }); }
});

// ── PASSWORD ENDPOINTS ──
router.post('/api/verify-password', async (req,res)=>{
  try {
    const { number, password } = req.body;
    if (!number||!password) return res.status(400).json({ ok:false, error:'number and password required' });
    const s = number.replace(/[^0-9]/g,'');
    const stored = await getSessionPasswordFromMongo(s);
    if (!stored) return res.json({ ok:false, error:'No password set' });
    if (hashPassword(password)===stored) return res.json({ ok:true, number:s });
    return res.json({ ok:false, error:'Incorrect password' });
  } catch(e){ res.status(500).json({ ok:false, error: e.message }); }
});

router.post('/api/set-password', async (req,res)=>{
  try {
    const { number, oldPassword, newPassword, adminKey } = req.body;
    if (!number||!newPassword) return res.status(400).json({ ok:false, error:'number and newPassword required' });
    const s = number.replace(/[^0-9]/g,'');
    if (adminKey===ADMIN_MASTER_KEY) {
      // admin override
    } else {
      const stored = await getSessionPasswordFromMongo(s);
      if (stored) {
        if (!oldPassword) return res.json({ ok:false, error:'Old password required' });
        if (hashPassword(oldPassword)!==stored) return res.json({ ok:false, error:'Old password incorrect' });
      }
    }
    if (newPassword.length < 6) return res.json({ ok:false, error:'Password must be 6+ characters' });
    await setSessionPasswordInMongo(s, hashPassword(newPassword));
    res.json({ ok:true, message:'Password changed' });
  } catch(e){ res.status(500).json({ ok:false, error: e.message }); }
});

router.post('/api/admin-auth', (req,res)=>{
  const { key } = req.body;
  res.json({ ok: key===ADMIN_MASTER_KEY });
});

// ── SETTINGS ENDPOINTS ──
router.get('/api/settings', async (req,res)=>{
  try {
    const { number, password, adminKey } = req.query;
    if (!number) return res.status(400).json({ ok:false, error:'number required' });
    const s = number.replace(/[^0-9]/g,'');
    if (adminKey!==ADMIN_MASTER_KEY) {
      const stored = await getSessionPasswordFromMongo(s);
      if (stored&&(!password||hashPassword(password)!==stored))
        return res.json({ ok:false, error:'Authentication failed' });
    }
    const cfg = await loadUserConfigFromMongo(s) || {};
    res.json({ ok:true, settings:{ botName:cfg.botName||'', logo:cfg.logo||'', responseMode:cfg.responseMode||'poll' } });
  } catch(e){ res.status(500).json({ ok:false, error: e.message }); }
});

router.post('/api/settings', async (req,res)=>{
  try {
    const { number, password, adminKey, botName, logo, responseMode } = req.body;
    if (!number) return res.status(400).json({ ok:false, error:'number required' });
    const s = number.replace(/[^0-9]/g,'');
    if (adminKey!==ADMIN_MASTER_KEY) {
      const stored = await getSessionPasswordFromMongo(s);
      if (stored&&(!password||hashPassword(password)!==stored))
        return res.json({ ok:false, error:'Authentication failed' });
    }
    let cfg = await loadUserConfigFromMongo(s) || {};
    if (botName!==undefined) cfg.botName = botName;
    if (logo!==undefined) cfg.logo = logo;
    if (responseMode!==undefined&&['poll','button','number'].includes(responseMode)) cfg.responseMode = responseMode;
    await setUserConfigInMongo(s, cfg);
    res.json({ ok:true, message:'Settings updated' });
  } catch(e){ res.status(500).json({ ok:false, error: e.message }); }
});

// ── ADMIN LIST / ADD / REMOVE endpoints for dashboard ──
router.get('/api/admins', async (req,res)=>{
  try {
    const { adminKey } = req.query;
    if (adminKey !== ADMIN_MASTER_KEY) return res.status(403).json({ ok:false, error:'Admin key required' });
    const admins = await loadAdminsFromMongo();
    res.json({ ok:true, admins });
  } catch(e){ res.status(500).json({ ok:false, error: e.message }); }
});

router.post('/api/admins/add', async (req,res)=>{
  try {
    const { jid, adminKey } = req.body;
    if (adminKey !== ADMIN_MASTER_KEY) return res.status(403).json({ ok:false, error:'Admin key required' });
    if (!jid) return res.status(400).json({ ok:false, error:'jid required' });
    const cleanJid = jid.includes('@') ? jid : jid+'@s.whatsapp.net';
    await addAdminToMongo(cleanJid);
    res.json({ ok:true, jid: cleanJid });
  } catch(e){ res.status(500).json({ ok:false, error: e.message }); }
});

router.post('/api/admins/remove', async (req,res)=>{
  try {
    const { jid, adminKey } = req.body;
    if (adminKey !== ADMIN_MASTER_KEY) return res.status(403).json({ ok:false, error:'Admin key required' });
    if (!jid) return res.status(400).json({ ok:false, error:'jid required' });
    await removeAdminFromMongo(jid);
    res.json({ ok:true });
  } catch(e){ res.status(500).json({ ok:false, error: e.message }); }
});

// ── PLUGIN LIST ENDPOINT ──
router.get('/api/plugins', (req,res)=>{
  const seen = new Set();
  const list = [];
  for (const [cmd, mod] of loadedPlugins) {
    if (!seen.has(mod.name||cmd)) {
      seen.add(mod.name||cmd);
      list.push({ name: mod.name||cmd, commands: mod.commands, description: mod.description||'' });
    }
  }
  res.json({ ok:true, count: list.length, plugins: list });
});

// ── Dashboard — serve main.html ──
const dashboardStaticDir = path.join(__dirname, 'dashboard_static');
if (!fs.existsSync(dashboardStaticDir)) fs.ensureDirSync(dashboardStaticDir);
router.use('/dashboard/static', express.static(dashboardStaticDir));
router.get('/dashboard', async (req,res)=>{
  // Try dashboard_static/index.html first, then main.html in root
  const fromStatic = path.join(dashboardStaticDir, 'index.html');
  const fromRoot   = path.join(__dirname, 'main.html');
  if (fs.existsSync(fromStatic)) return res.sendFile(fromStatic);
  if (fs.existsSync(fromRoot))   return res.sendFile(fromRoot);
  res.status(404).send('Dashboard not found. Place main.html in project root or dashboard_static/index.html');
});

// ════════════════════════════════════════════════════════════
//  PROCESS EVENTS
// ════════════════════════════════════════════════════════════

process.on('exit', ()=>{
  activeSockets.forEach((socket,number)=>{
    try { socket.ws.close(); } catch(_){}
    activeSockets.delete(number); socketCreationTime.delete(number);
    try { fs.removeSync(path.join(os.tmpdir(),`session_${number}`)); } catch(_){}
  });
});

process.on('uncaughtException', (err)=>{
  console.error('Uncaught exception:', err);
  try { exec(`pm2 restart ${process.env.PM2_NAME||'NIKKA-MINI-main'}`); } catch(_){}
});

// ════════════════════════════════════════════════════════════
//  INIT
// ════════════════════════════════════════════════════════════

initMongo().catch(e=>console.warn('Mongo init warn:', e));
(async()=>{
  try {
    const nums = await getAllNumbersFromMongo();
    for (const n of nums||[]) {
      if (!activeSockets.has(n)) {
        const mockRes = { headersSent:false, send:()=>{}, status:()=>mockRes };
        await EmpirePair(n, mockRes);
        await delay(500);
      }
    }
  } catch(_){}
})();

module.exports = router;
