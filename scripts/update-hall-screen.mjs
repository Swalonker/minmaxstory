// Weekly refresh of hall-screen.json (the guild screen in the hall) from MapleIdle.gg.
// Run by .github/workflows/hall-screen.yml every Sunday; can also be run by hand: node scripts/update-hall-screen.mjs
// Keeps the Discord link and anything it can't read; only writes the file when every part was read.
import { chromium } from 'playwright';
import fs from 'node:fs';

const FILE = new URL('../hall-screen.json', import.meta.url);
const EXTRACT = fs.readFileSync(new URL('./hall-screen-extract.js', import.meta.url), 'utf8');
const GUILD = 'ChromeHearts', SERVER = 'luna-1';
const old = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const today = new Date(); const iso = d => d.toISOString().slice(0, 10);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 2000 } });
async function read(url, wait, fn) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector(wait, { timeout: 45000 });
  await page.waitForTimeout(1500);
  await page.addScriptTag({ content: EXTRACT });
  return page.evaluate(f => window.HS_EXTRACT[f](), fn);
}
const coupons = await read('https://mapleidle.gg/coupons', 'main', 'coupons');
const news = await read('https://mapleidle.gg/', 'a[href*="board_view"]', 'news');
const guilds = await read('https://mapleidle.gg/guild?server=' + SERVER, 'tbody tr td', 'guilds');
await browser.close();
console.log(coupons.length, 'coupons,', news.length, 'news,', guilds.length, 'guilds');
if (!coupons.length || !news.length || !guilds.length) { console.error('Something could not be read; leaving the file as it is.'); process.exit(1); }

// ---- coupons: short gift text, and an end date from "N days left"
const short = (n, name) => {
  const v = +n.replace(/,/g, '');
  const num = v >= 1e6 ? (v / 1e6).toFixed(v % 1e6 ? 1 : 0) + 'M' : v >= 1e4 ? (v / 1e3) + 'K' : n;
  const nm = { 'Regular Potential Cube': 'cubes', 'Meso': 'meso', 'Star Force Enhancement Scroll': 'star force scrolls', 'Monster Park Extreme Entry Ticket': 'Monster Park tickets', '1000% Special Power Hour Booster Ticket': 'power hour boosters' }[name] || name;
  return num + ' ' + nm;
};
const timed = coupons.filter(c => c.days !== null).sort((a, b) => a.days - b.days);
const gift = c => c.items.filter(([, nm]) => !/Pocket Watch/.test(nm)).slice(0, 2).map(([n, nm]) => short(n, nm)).join(', ');

// ---- news: newest first, skip maintenance and app-update notices, merge the raid Burning Time posts
const MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const pdate = s => { const m = s.match(/([A-Z][a-z]{2}) (\d+), (\d{4})/); return m ? iso(new Date(Date.UTC(+m[3], MON[m[1]], +m[2]))) : null; };
const items = []; const burn = {};
for (const n of news) {
  if (/maintenance|app update/i.test(n.title)) continue;
  const date = pdate(n.date); if (!date) continue;
  let title = n.title.replace(/!/g, '').replace(/\s+/g, ' ').trim();
  const b = title.match(/^(.+?) Boss Raid Burning Time \(Until (.+)\)$/i);
  if (b) { (burn[b[2]] = burn[b[2]] || { date, url: n.url, who: [] }).who.push(b[1]); continue; }
  title = title.replace(/\(Until (.+)\)/i, 'until $1');
  items.push({ date, tag: n.tag[0] + n.tag.slice(1).toLowerCase(), title, url: n.url });
}
for (const [until, b] of Object.entries(burn)) {
  const who = b.who.length > 1 ? b.who.slice(0, -1).join(', ') + ' and ' + b.who.at(-1) : b.who[0];
  items.push({ date: b.date, tag: 'Event', title: who + ' raid Burning Time until ' + until.replace(/^(\w{3})\w* /, '$1 '), url: b.url });
}
items.sort((a, b) => b.date.localeCompare(a.date));

// ---- guild rank on our server, and the gap to the guild above and below
const UNITS = ['', 'K', 'M', 'B', 'T', 'AA', 'AB', 'AC', 'AD', 'AE', 'AF'];
const val = s => s.split(' ').reduce((t, p) => { const m = p.match(/^([\d.]+)([A-Z]*)$/); return m ? t + parseFloat(m[1]) * 1000 ** UNITS.indexOf(m[2]) : t; }, 0);
const fmt = v => { let i = UNITS.length - 1; while (i > 0 && v < 1000 ** i) i--; const a = Math.floor(v / 1000 ** i), r = Math.round((v - a * 1000 ** i) / 1000 ** (i - 1)); return a + UNITS[i] + (i > 0 && r ? ' ' + r + UNITS[i - 1] : ''); };
const me = guilds.find(g => g.name === GUILD);
if (!me) { console.error(GUILD + ' not found on ' + SERVER + '; leaving the file as it is.'); process.exit(1); }
const near = g => g && { name: g.name, rank: g.rank, cp: g.cp, gap: fmt(Math.abs(val(g.cp) - val(me.cp))) };

const D = {
  ...old,
  updated: iso(today),
  guild: { server: me.server, rank: me.rank, cp: me.cp, above: near(guilds.find(g => g.rank === me.rank - 1)), below: near(guilds.find(g => g.rank === me.rank + 1)), source: 'https://mapleidle.gg/guild?server=' + SERVER },
  news: items.slice(0, 4),
  coupons: timed.map(c => { const was = (old.coupons || []).find(o => o.code === c.code) || {}; return { code: c.code, gift: was.gift || gift(c), until: iso(new Date(today.getTime() + c.days * 864e5)), ...(was.tip ? { tip: was.tip } : {}) }; }),
  levelCoupons: coupons.filter(c => c.days === null).map(c => c.code)
};
if (!D.guild.above) delete D.guild.above; if (!D.guild.below) delete D.guild.below;
fs.writeFileSync(FILE, JSON.stringify(D, null, 2) + '\n');
console.log(JSON.stringify(D, null, 2));
