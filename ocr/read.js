/*
 * minmaxstory screenshot reader: turns MapleStory Idle screenshots into numbers.
 * Runs on the visitor's own device with Tesseract.js (Apache-2.0, files in this folder); nothing is uploaded anywhere.
 *
 * Two kinds of screenshot are understood:
 *   - the character Stats screen (any part of it: label on the left, value on the right)
 *   - Enhance Equipment Slot -> Potential Options (item name, potential and bonus potential: rank, cube counter, three lines)
 *
 * read(img, W, H, rec) -> { kind: 'stats' | 'item' | 'journey' | 'scroll' | 'info' | 'unknown', stats, item, journey, scroll, info }
 *   rec(img, rect?) must resolve to Tesseract's result.data (lines with text, confidence and bbox).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MMOCR = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- the stat screen, top to bottom ----------
  // f: big = 815M 323K, pct = 208.1%, int = 68,682, sec = 1sec. max: anything above is a misread.
  const STATS = [
    { k: 'cp', n: ['CP', 'Combat Power'], f: 'big' },
    { k: 'attack', n: ['Attack'], f: 'big' },
    { k: 'defense', n: ['Defense'], f: 'int' },
    { k: 'hp', n: ['Max HP'], f: 'big' },
    { k: 'mp', n: ['Max MP'], f: 'int' },
    { k: 'critRate', n: ['Critical Rate'], f: 'pct', max: 1000 },
    { k: 'critDamage', n: ['Critical Damage'], f: 'pct', max: 5000 },
    { k: 'attackSpeed', n: ['Attack Speed'], f: 'pct', max: 400 },
    { k: 'str', n: ['STR'], f: 'int' },
    { k: 'dex', n: ['DEX'], f: 'int' },
    { k: 'int', n: ['INT'], f: 'int' },
    { k: 'luk', n: ['LUK'], f: 'int' },
    { k: 'statProp', n: ['Stat Prop. Damage', 'Stat Prop Damage'], f: 'pct' },
    { k: 'mpRec', n: ['MP Recovery Per Sec'], f: 'int', max: 1e6 },
    { k: 'dmgTaken', n: ['Damage Taken Decrease'], f: 'pct', max: 100 },
    { k: 'damage', n: ['Damage'], f: 'pct', max: 50000 },
    { k: 'damageAmp', n: ['Damage Amplification'], f: 'pct', max: 5000 },
    { k: 'basicDmg', n: ['Basic Attack Damage'], f: 'pct', max: 50000 },
    { k: 'skillDmg', n: ['Skill Damage'], f: 'pct', max: 50000 },
    { k: 'defPen', n: ['Defense Penetration'], f: 'pct', max: 100 },
    { k: 'bossDmg', n: ['Boss Monster Damage'], f: 'pct', max: 50000 },
    { k: 'normalDmg', n: ['Normal Monster Damage'], f: 'pct', max: 50000 },
    { k: 'sed', n: ['Status Effect Damage'], f: 'pct', max: 50000 },
    { k: 'accuracy', n: ['Accuracy'], f: 'int', max: 1e6 },
    { k: 'evasion', n: ['Evasion'], f: 'int', max: 1e6 },
    { k: 'minMult', n: ['Min Damage Multiplier'], f: 'pct', max: 5000 },
    { k: 'maxMult', n: ['Max Damage Multiplier'], f: 'pct', max: 5000 },
    { k: 'exp', n: ['EXP Gain'], f: 'pct', max: 50000 },
    { k: 'meso', n: ['Meso Drop'], f: 'pct', max: 50000 },
    { k: 'finalDamage', n: ['Final Damage'], f: 'pct', max: 5000 },
    { k: 'debuff', n: ['Debuff Tolerance'], f: 'int', max: 1e5 },
    { k: 'targets', n: ['Basic Attack Target Increase'], f: 'int', max: 50 },
    { k: 'cdPct', n: ['Skill Cooldown Decrease'], f: 'pct', max: 100 },
    { k: 'cdSec', n: ['Skill Cooldown Decrease'], f: 'sec', max: 100 },
    { k: 'msLv', n: ['Main Stat Per 1 Level'], f: 'int', max: 1e5 },
    { k: 'msPct4', n: ['Main Stat % Per 4 Levels'], f: 'pct', max: 100 },
    { k: 'job3', n: ['3rd Job Skill Lv.'], f: 'int', max: 500 },
    { k: 'job4', n: ['4th Job Skill Lv.'], f: 'int', max: 500 },
    { k: 'allSkill', n: ['All Skill Levels'], f: 'int', max: 500 },
  ];
  const RANKS = ['normal', 'rare', 'epic', 'unique', 'legendary', 'mystic'];
  const U = ['', 'K', 'M', 'B', 'T', 'AA', 'AB', 'AC', 'AD'];

  // ---------- text helpers ----------
  const norm = s => String(s).toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
  function lev(a, b) {
    if (a === b) return 0; const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    let p = new Array(n + 1), c = new Array(n + 1); for (let j = 0; j <= n; j++) p[j] = j;
    for (let i = 1; i <= m; i++) { c[0] = i; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); [p, c] = [c, p]; }
    return p[n];
  }
  const sim = (a, b) => { a = norm(a); b = norm(b); const L = Math.max(a.length, b.length); return L ? 1 - lev(a, b) / L : 0; };
  // OCR mixes up digits and letters inside numbers: 0sec -> Osec, 1 -> l or I
  const fixNum = s => s.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/S(?=\d)/g, '5');
  const NUMTOK = /^[0-9OoIl|][0-9OoIl|,.]*(K|M|B|T|AA|AB|AC|AD)?(%|sec)?$/i;
  const UNITTOK = /^(K|M|B|T|AA|AB|AC|AD|%|sec)$/i;

  // split "Critical Rate (i 208.1%" into its label and its value
  function splitLine(text) {
    const toks = String(text).trim().split(/\s+/).filter(Boolean);
    let i = toks.length; const val = [];
    while (i > 0 && (NUMTOK.test(toks[i - 1]) || (val.length && UNITTOK.test(toks[i - 1])))) { val.unshift(toks[--i]); if (val.length >= 3) break; }
    // a label can end in a digit ("Main Stat Per 1 Level") but never in a lone value; keep at most what makes one value
    const label = toks.slice(0, i).filter(t => !isJunk(t));
    return { label: label.join(' '), val: val.join(' ') };
  }
  // what the little (i) info icon and stray marks turn into
  const isJunk = t => /^[^A-Za-z0-9%]+$/.test(t) || /^(\(?i\)?|\(?1\)?|gi|g|g\)|©|@|®|o|a|e|c|ci|oi|fi|\(i|i\))$/i.test(t) || (t.length <= 2 && /[(){}\[\]©@®:;|]/.test(t));

  function parseValue(s) {
    let t = fixNum(String(s).replace(/\s+/g, ' ').trim().toUpperCase().replace(/SEC$/, 'sec'));
    const unit = /%$/.test(t) ? 'pct' : /sec$/i.test(t) ? 'sec' : null;
    t = t.replace(/%|sec/gi, '');
    let tot = 0, any = false, big = false; const re = /([0-9][0-9,]*\.?[0-9]*)\s*(AD|AC|AB|AA|T|B|M|K)?/g; let m;
    while ((m = re.exec(t))) { if (!m[1]) continue; const n = parseFloat(m[1].replace(/,/g, '')); if (!isFinite(n)) continue; any = true; if (m[2]) big = true; tot += n * Math.pow(1000, U.indexOf(m[2] || '')); }
    return any ? { v: tot, unit, big } : null;
  }
  const fits = (d, pv) => d.f === 'pct' ? pv.unit === 'pct' : d.f === 'sec' ? pv.unit === 'sec' : pv.unit == null;

  // ---------- stat screen ----------
  function readStats(lines) {
    const L = lines.map(l => Object.assign(splitLine(l.text), { conf: (l.confidence || 0) / 100, bbox: l.bbox, text: l.text.trim() }));
    const out = {};
    const best = (label, pv) => {
      let top = null;
      for (const d of STATS) { if (pv && !fits(d, pv)) continue; for (const n of d.n) { const s = sim(label, n); if (!top || s > top.s) top = { d, s }; } }
      return top;
    };
    for (let i = 0; i < L.length; i++) {
      const l = L[i]; if (!l.val) continue;
      const pv = parseValue(l.val); if (!pv) continue;
      // combat power sits on a dark bar, so its "CP" often goes unread: a lone number in the AA range can only be it
      if (!norm(l.label) && pv.big && /A[A-D]/i.test(l.val) && !out.cp) { out.cp = { v: pv.v, conf: Math.min(0.75, l.conf), raw: l.text, bbox: l.bbox }; continue; }
      // the label may be wrapped over two lines: "Min Damage" / "Multiplier 260.3%", or "Basic Attack Target 4" / "Increase"
      const tries = [l.label];
      if (i > 0 && !L[i - 1].val) tries.push(L[i - 1].label + ' ' + l.label);
      if (i + 1 < L.length && !L[i + 1].val) tries.push(l.label + ' ' + L[i + 1].label);
      let top = null; for (const t of tries) { if (!norm(t)) continue; const b = best(t, pv); if (b && (!top || b.s > top.s)) top = b; }
      if (!top || top.s < 0.72) continue;
      const d = top.d; let v = pv.v;
      let conf = Math.min(1, top.s + 0.05) * Math.max(0.3, l.conf);
      if (d.max != null && v > d.max) conf = Math.min(conf, 0.3);
      if (d.f === 'pct' && /\./.test(l.val) === false && v >= 1000) conf = Math.min(conf, 0.6);   // a dropped decimal point
      const prev = out[d.k];
      if (prev && Math.abs(prev.v - v) > 1e-9) { if (prev.conf >= conf) { prev.conf = Math.min(prev.conf, 0.5); continue; } conf = Math.min(conf, 0.5); }
      out[d.k] = { v, conf, raw: l.text, bbox: l.bbox };
    }
    return out;
  }

  // ---------- item potential screen ----------
  // equipment slot from the item's name
  const SLOT_WORDS = [
    ['Hat', /\b(hat|helmet|helm|cap|hood|crown|bandana|beret|circlet)\b/i],
    ['Top', /\b(top|suit|overall|robe|armor|armour|shirt|coat|jacket)\b/i],
    ['Bottom', /\b(bottom|pants|trousers|skirt|shorts|leggings)\b/i],
    ['Gloves', /\b(gloves?|gauntlets?|mittens?)\b/i],
    ['Shoes', /\b(shoes|boots|sandals|sneakers)\b/i],
    ['Cape', /\b(cape|cloak|mantle)\b/i],
    ['Shoulder', /\b(shoulder|pauldrons?|epaulettes?)\b/i],
    ['Belt', /\b(belt|sash)\b/i],
    ['Earrings', /\b(earrings?)\b/i],
    ['Necklace', /\b(necklace|pendant|choker|amulet)\b/i],
    ['Ring', /\b(ring)\b/i],
    ['Eye Accessory', /\b(eye|glasses|goggles|monocle|eyepatch|letter)\b/i],
    ['Face Accessory', /\b(face|mask|beard|tattoo)\b/i],
    ['Pocket', /\b(pocket|cup|book|crystal|charm|badge|emblem)\b/i],
  ];
  const slotOf = name => { for (const [s, re] of SLOT_WORDS) if (re.test(name)) return s; return null; };

  function rankWord(text) {
    for (const w of String(text).split(/\s+/)) { const t = norm(w); if (t.length < 4) continue; for (const r of RANKS) if (r.length >= 4 && sim(t, r) >= 0.8) return r; }
    return null;
  }
  function potLines(lines) {
    const out = [];
    for (const l of lines) {
      const s = splitLine(l.text); if (!s.val || !norm(s.label)) continue;
      const pv = parseValue(s.val); if (!pv) continue;
      if (/\//.test(l.text)) continue;   // the cube counter
      if (rankWord(l.text) && !/\d%/.test(l.text)) continue;
      out.push({ label: s.label.replace(/^[^A-Za-z0-9]+/, ''), unit: pv.unit, value: pv.v, raw: l.text.trim(), conf: (l.confidence || 0) / 100 });
      if (out.length === 3) break;
    }
    return out;
  }


  // the item's own On-Equip lines (Attack, Max HP, Accuracy, then its own lines such as "4th Job Skill Lv."): a label line, then its number
  function baseLines(lines) {
    const out = []; let label = null;
    for (const l of lines) {
      const t = String(l.text || '').replace(/[|\[\]{}]/g, ' ').replace(/^[^A-Za-z0-9]+/, '').replace(/\s+/g, ' ').trim(); if (!t) continue;
      if (/^(current|next|sub|sus|on-?equip effect)\b/i.test(t)) { label = null; continue; }
      const words = (t.match(/[A-Za-z]{2,}/g) || []).length;
      // "Attack 27,845" on one line (the item info window)
      const inl = /^(.*[A-Za-z.])\s+([\dOoIl][\d,OoIl]*(?:\.[\dOoIl]+)?)\s*(%?)(?:\s+[-+]?\d[\d,.]*%?)?$/.exec(t);
      if (inl && words >= 1 && /^[A-Za-z0-9]/.test(inl[1])) { out.push({ label: inl[1].trim(), value: twin(fixNum(inl[2])), unit: inl[3] || '' }); label = null; continue; }
      if (words >= 1 && !/^\d[\d,.]*%?(\s|\(|$)/.test(t)) { label = t.replace(/[^A-Za-z0-9 .'+-]+$/, '').trim(); continue; }
      const num = /^(\d[\d,]*(?:\.\d+)?)\s*(%?)/.exec(fixNum(t));
      if (label && num) { out.push({ label, value: +num[1].replace(/,/g, ''), unit: num[2] || '' }); label = null; }
    }
    return out.filter(x => isFinite(x.value) && x.label.length >= 2);
    // a new line on a compared item shows its number twice ("8,131 8,131"), and OCR can glue the two together
    function twin(v) { const d = v.replace(/,/g, ''); if (/,/.test(v) && d.length % 2 === 0 && d.length >= 6 && d.slice(0, d.length / 2) === d.slice(d.length / 2)) return +d.slice(0, d.length / 2); return +d; }
  }
  async function readItem(data, W, H, img, rec) {
    const lines = data.lines || [];
    // the rank words that head a potential box: "Unique 25/333", "Epic 8/150"
    const cands = [];
    for (const l of lines) {
      const ws = (l.words || []).length ? l.words : [{ text: l.text, bbox: l.bbox }];
      for (let i = 0; i < ws.length; i++) {
        const r = rankWord(ws[i].text); if (!r) continue;
        const after = ws.slice(i + 1).map(w => w.text).join(' ');
        const pity = /(\d[\d,]*)\s*\/\s*(\d[\d,]*)/.exec(fixNum(after));
        cands.push({ rank: r, bbox: ws[i].bbox, pity: pity ? +pity[1].replace(/,/g, '') : null, pityMax: pity ? +pity[2].replace(/,/g, '') : null, wordsAfter: pity ? ws.slice(i + 1) : [] });
        break;
      }
    }
    // the boxes stand in one column under each other; a counter ("25/333") marks it. Mystic has no counter, so it joins by its place.
    const head = cands.find(c => c.pity != null) || cands[0];
    const anchors = head ? cands.filter(c => Math.abs(c.bbox.x0 - head.bbox.x0) < W * 0.06) : [];
    anchors.sort((a, b) => a.bbox.y0 - b.bbox.y0);
    const col = anchors.slice(0, 2);
    // the boxes are labelled on their left: "Potential Options" and "Bonus Potential Options"
    const words = [].concat(...lines.map(l => l.words || []));
    const bonusW = words.find(w => sim(w.text, 'bonus') >= 0.8 && (!col.length || w.bbox.x1 < col[0].bbox.x0));
    const regW = bonusW ? words.filter(w => sim(w.text, 'potential') >= 0.8 && Math.abs(w.bbox.x0 - bonusW.bbox.x0) < (bonusW.bbox.y1 - bonusW.bbox.y0) * 4 && w.bbox.y1 < bonusW.bbox.y0).sort((a, b) => b.bbox.y0 - a.bbox.y0)[0] : null;
    // the bonus box is always the lower one, so with two boxes and the word "Bonus" unread, the second is the bonus
    const kindOf = a => bonusW ? (a.bbox.y0 > bonusW.bbox.y0 - (bonusW.bbox.y1 - bonusW.bbox.y0) * 4 ? 'bonus' : 'regular') : (col.length === 2 && a === col[1] ? 'bonus' : 'regular');
    const pots = [];
    const pityEndOf = a => { const ref = a.wordsAfter && a.wordsAfter.length ? a : col.find(c => c.wordsAfter.length); return ref ? Math.max(...ref.wordsAfter.map(w => w.bbox.x1)) : a.bbox.x1 + W * 0.3; };
    async function box(left, top, right, bottom, h) {
      left = Math.max(0, Math.round(left)); right = Math.min(W, Math.round(right)); top = Math.max(0, Math.round(top)); bottom = Math.min(H, Math.round(bottom));
      let got = [], sub = null;
      if (bottom - top > h * 2 && right - left > h * 4) { sub = await rec(img, { left, top, width: right - left, height: bottom - top }); got = potLines(sub.lines || []); }
      if (got.length < 3) {   // fall back to the words of the first pass inside the box
        const inBox = lines.filter(l => l.bbox.y0 >= top - h * 0.3 && l.bbox.y1 <= bottom + h * 0.3).map(l => {
          const ws = (l.words || []).filter(w => w.bbox.x0 >= left - h && w.bbox.x1 <= right + h);
          return { text: ws.map(w => w.text).join(' '), confidence: ws.length ? Math.min(...ws.map(w => w.confidence)) : 0 };
        });
        const fb = potLines(inBox); if (fb.length > got.length) got = fb;
      }
      return { got, sub };
    }
    for (let i = 0; i < col.length; i++) {
      const a = col[i], h = Math.max(10, a.bbox.y1 - a.bbox.y0);
      const bottom = i + 1 < col.length ? col[i + 1].bbox.y0 - h * 0.6 : a.bbox.y1 + h * 9.5;
      const { got } = await box(a.bbox.x0 - h * 1.5, a.bbox.y1 + h * 0.3, pityEndOf(a) + h * 1.2, bottom, h);
      pots.push({ kind: kindOf(a), rank: a.rank, pity: a.pity, pityMax: a.pityMax, lines: got });
    }
    // a box whose rank word went unread (Mystic's pink text often does, and Mystic has no counter): read the box from its label
    if (regW && !pots.some(p => p.kind === 'regular')) {
      const h = Math.max(10, regW.bbox.y1 - regW.bbox.y0), b = col.find(a => kindOf(a) === 'bonus');
      const left = regW.bbox.x1 + h * 0.8, right = b ? pityEndOf(b) + h * 1.2 : W * 0.95;
      const top = regW.bbox.y0 - h * 3.2, bottom = b ? b.bbox.y0 - h * 1.2 : regW.bbox.y1 + h * 4;
      const { got, sub } = await box(left, top, right, bottom, h);
      const rl = (sub && sub.lines || []).find(l => rankWord(l.text));
      const rank = rl ? rankWord(rl.text) : 'mystic', pity = rl ? /(\d[\d,]*)\s*\/\s*(\d[\d,]*)/.exec(fixNum(rl.text)) : null;
      if (got.length) pots.unshift({ kind: 'regular', rank, pity: pity ? +pity[1].replace(/,/g, '') : null, pityMax: pity ? +pity[2].replace(/,/g, '') : null, lines: got, rankGuess: !rl });
    }
    // the item name: the line with a slot word, nearest the top of the item panel
    let name = null, slot = null, nameBox = null;
    for (const l of lines.slice().sort((a, b) => a.bbox.y0 - b.bbox.y0)) {
      const t = l.text.replace(/[^A-Za-z' +-]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (/enhance|equipment slot|potential|option|scroll|star force|reconfigure|current|select/i.test(t)) continue;
      const s = slotOf(t); if (s) { const ws = t.split(' '); while (ws.length > 2 && (ws[0].length <= 2 || /^[a-z]/.test(ws[0]))) ws.shift(); name = ws.join(' '); slot = s;
        // where the name starts: the item's picture sits just left of it, with its star force (★18) in the picture's corner
        // the name's own words share one height and baseline; the picture's junk in front of them does not
        const wd = (l.words || []).filter(w => /[A-Za-z]{2,}/.test(w.text)), tail = wd.slice(-2);
        if (tail.length) {
          const hh = tail.map(w => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b)[0], cy = (tail[0].bbox.y0 + tail[0].bbox.y1) / 2;
          let i = wd.length - 1; while (i > 0) { const w = wd[i - 1], h2 = w.bbox.y1 - w.bbox.y0, c2 = (w.bbox.y0 + w.bbox.y1) / 2; if (Math.abs(h2 - hh) > hh * 0.4 || Math.abs(c2 - cy) > hh * 0.4) break; i--; }
          nameBox = { x0: wd[i].bbox.x0, y0: cy - hh / 2, y1: cy + hh / 2, h: hh };
        }
        break; }
    }
    // the On-Equip lines stand in the panel left of the potential boxes, under the "Option / Scroll" tabs
    let base = [];
    if (col.length) {
      const a = col[0], D = col.length === 2 ? col[1].bbox.y0 - a.bbox.y0 : (a.bbox.y1 - a.bbox.y0) * 12.6;
      const left = Math.max(0, Math.round(a.bbox.x0 - 3.3 * D)), right = Math.max(0, Math.round(a.bbox.x0 - 0.9 * D)), top = Math.max(0, Math.round(a.bbox.y0 + 0.33 * D));
      if (right - left > 40 && H - top > 40) { try { const sub = await rec(img, { left, top, width: right - left, height: H - top }); base = baseLines(sub.lines || []); } catch (e) { base = []; } }
    }
    return { name, slot, pots, nameBox, base };
  }

  // Hero's Journey: the node picked on the right ("Chapter 33") and the numbers of its three Inventory Effect lines, top to bottom
  // (Attack, Max HP, then the chapter's own line). The page works out each line's rank from its number, so the coloured rank
  // pills (often unreadable) are not needed.
  async function readJourney(data, W, H, img, rec) {
    const words = (data.words || []).filter(w => w.text);
    const inv = words.find((w, i) => /^inventory$/i.test(w.text.replace(/[^A-Za-z]/g, '')) && words[i + 1] && /^effect/i.test(words[i + 1].text.replace(/[^A-Za-z]/g, '')));
    if (!inv) return null;
    const h = Math.max(10, inv.bbox.y1 - inv.bbox.y0), px = inv.bbox.x0 - 0.03 * W;
    let chapter = null;
    for (let i = 0; i < words.length; i++) { const w = words[i]; if (w.bbox.x0 < px || w.bbox.y1 > inv.bbox.y0 || !/^chapter$/i.test(w.text.replace(/[^A-Za-z]/g, ''))) continue; const n = words.slice(i + 1, i + 3).map(x => /^(\d{1,3})$/.exec(fixNum(x.text).replace(/[^\d]/g, ''))).find(Boolean); if (n) { chapter = +n[1]; break; } }
    const sp = words.find(w => w.bbox.x0 >= px && w.bbox.y0 > inv.bbox.y1 && /^special$/i.test(w.text.replace(/[^A-Za-z]/g, '')));
    const top = inv.bbox.y1 + h * 0.3, bottom = sp ? sp.bbox.y0 - h * 0.3 : inv.bbox.y1 + h * 7;
    const vx = inv.bbox.x0 + 0.17 * W, rect = { left: Math.round(vx), top: Math.round(top), width: Math.round(Math.min(W * 0.99, inv.bbox.x0 + 0.33 * W) - vx), height: Math.round(bottom - top) };   // the numbers' column only
    const sub = await rec(img, rect), out = [];
    for (const l of (sub.lines || [])) {
      const t = fixNum(l.text).replace(/[^\w\s.,%]+/g, ' ').trim(), m = /(\d[\d,]*\.?\d*)\s*(%?)/.exec(t); if (!m) continue;
      const label = t.slice(0, m.index).replace(/[^A-Za-z' ]/g, ' ').replace(/\s+/g, ' ').trim();
      out.push({ value: +m[1].replace(/,/g, ''), pct: !!m[2], label, rank: rankWord(t), conf: (l.confidence || 0) / 100 });
      if (out.length === 3) break;
    }
    return chapter && out.length === 3 ? { chapter, lines: out } : null;
  }

  // the item info window ("On-Equip Effect"), alone or two side by side when the game compares an item with the worn one
  async function readInfo(data, W, H, img, rec) {
    const words = [].concat(...(data.lines || []).map(l => l.words || []));
    const heads = words.filter(w => /^on-?equip/i.test(w.text.replace(/[^A-Za-z-]/g, ''))).sort((a, b) => a.bbox.x0 - b.bbox.x0);
    const items = [];
    for (let i = 0; i < heads.length; i++) {
      const hd = heads[i], h = Math.max(8, hd.bbox.y1 - hd.bbox.y0);
      const left = Math.max(0, Math.round(hd.bbox.x0 - h)), right = i + 1 < heads.length ? Math.round(heads[i + 1].bbox.x0 - h) : W;
      if (right - left < h * 6) continue;
      const sub = await rec(img, { left, top: 0, width: right - left, height: H }); const ls = sub.lines || [];
      const ix = ls.findIndex(l => /on-?equip/i.test(l.text)); if (ix < 0) continue;
      const top = ls.slice(0, ix), it = { name: null, slot: null, rarity: null, tier: null, level: null, equipped: false, base: [] };
      for (const l of top) {
        const t = l.text.replace(/\s+/g, ' ').trim();
        const rr = /(legendary\s*\+|legendary|mythic|epic|unique|rare|normal)\s*\+?\s+([A-Za-z ]+)/i.exec(t);
        if (rr && slotOf(rr[2])) { { const rw = (l.words || []).find(w => /legendary|mythic|epic|unique|rare|normal/i.test(w.text)) || l; it.box = { x0: rw.bbox.x0, y0: rw.bbox.y0, y1: rw.bbox.y1, h: rw.bbox.y1 - rw.bbox.y0 }; } it.rarity = rr[1].replace(/\s+/g, '').toLowerCase() + (/\+/.test(t.slice(rr.index, rr.index + rr[1].length + 3)) && !/\+/.test(rr[1]) ? '+' : ''); if (!it.slot) it.slot = slotOf(rr[2]); if (/equipped/i.test(t)) it.equipped = true; continue; }
        if (/equipped/i.test(t)) it.equipped = true;
        const tm = /(?:^|[^A-Za-z])T\s?([1-4])(?![\d.])/.exec(t); if (tm && it.tier == null) it.tier = +tm[1];
        const lv = /Lv\.?\s*(\d{2,3})/i.exec(fixNum(t)); if (lv) { it.level = +lv[1]; const lw = (l.words || []).filter(w => /lv/i.test(w.text)).pop(); if (lw) it.lvBox = { x0: lw.bbox.x0, y0: lw.bbox.y0, y1: lw.bbox.y1, h: lw.bbox.y1 - lw.bbox.y0 }; }
        const s = slotOf(t); if (s && !it.name && !/legendary|epic|unique|rare|mythic/i.test(t)) { const ws = t.replace(/[^A-Za-z' +-]+/g, ' ').replace(/\s+/g, ' ').trim().split(' '); while (ws.length > 2 && (ws[0].length <= 2 || /^[a-z]/.test(ws[0]))) ws.shift(); it.name = ws.join(' '); it.slot = s; }
      }
      const rest = []; for (const l of ls.slice(ix + 1)) { if (/dismantle|^equip$|cp change/i.test(l.text.trim())) break; rest.push(l); }
      if (!it.box && it.lvBox) it.box = it.lvBox; delete it.lvBox;
      it.base = baseLines(rest);
      if (it.slot && it.base.length) items.push(it);
    }
    return items.length ? { items } : null;
  }

  // the Scroll Record window: five scrolls a page (01-05, then 06-10), each with its stats, its chance and Success or Fail
  async function readScroll(data, W, H, img, rec) {
    const words = [].concat(...(data.lines || []).map(l => l.words || []));
    const amp = words.filter(w => sim(w.text.replace(/[^A-Za-z]/g, ''), 'amplification') >= 0.75).sort((a, b) => a.bbox.y0 - b.bbox.y0);
    if (amp.length < 2) return null;
    const dmg = amp.map(a => words.filter(w => /^damage$/i.test(w.text.replace(/[^A-Za-z]/g, '')) && Math.abs(w.bbox.y0 - a.bbox.y0) < (a.bbox.y1 - a.bbox.y0) && w.bbox.x1 < a.bbox.x0).sort((x, y) => y.bbox.x0 - x.bbox.x0)[0]).filter(Boolean);
    const xs = (dmg.length ? dmg : amp).map(w => w.bbox.x0).sort((a, b) => a - b), lx = xs[Math.floor(xs.length / 2)];
    const ys = amp.map(a => a.bbox.y1), gaps = []; for (let i = 1; i < ys.length; i++) gaps.push(ys[i] - ys[i - 1]);
    const pitch = Math.min(...gaps.map(g => g / Math.max(1, Math.round(g / Math.min(...gaps)))));
    if (!(pitch > 20)) return null;
    const bottoms = []; for (let i = 0; i < ys.length; i++) { if (i) { const n = Math.round((ys[i] - ys[i - 1]) / pitch); for (let k = 1; k < n; k++) bottoms.push(ys[i - 1] + k * pitch); } bottoms.push(ys[i]); }
    const rows = [];
    for (const b of bottoms.slice(0, 5)) {
      const top = Math.max(0, Math.round(b - 0.88 * pitch)), hh = Math.min(H - top, Math.round(0.88 * pitch + 6));
      const sl = Math.max(0, Math.round(lx - 8)), sr = Math.min(W, Math.round(lx + 2.95 * pitch)), rl = sr, rr = Math.min(W, Math.round(lx + 4.6 * pitch));
      const a = await rec(img, { left: sl, top, width: sr - sl, height: hh });
      const r = rr - rl > 20 ? await rec(img, { left: rl, top, width: rr - rl, height: hh }) : { text: '' };
      const rt = fixNum(String(r.text || '')), pc = /(\d{1,3})\s*%/.exec(rt);
      rows.push({ stats: baseLines(a.lines || []), chance: pc ? +pc[1] : null, ok: /succ/i.test(r.text || '') ? true : /fail/i.test(r.text || '') ? false : null });
    }
    return rows.length ? { rows, pitch, lx } : null;
  }

  async function read(img, W, H, rec) {
    const data = await rec(img);
    const lines = data.lines || [];
    const all = lines.map(l => l.text).join('\n');
    // a rank with its cube counter ("Unique 25/333"), or, for Mystic (no counter), the screen's own titles
    const isItem = /potential/i.test(all) && lines.some(l => rankWord(l.text) && /\d+\s*\/\s*\d+/.test(fixNum(l.text)) || rankWord(l.text) === 'mystic' && /enhance equipment|potential options|reconfigure/i.test(all));
    if (isItem) { const item = await readItem(data, W, H, img, rec); if (item.pots.length) return { kind: 'item', item, stats: {} }; }
    if (/scroll\s*record/i.test(all) || /amplification/i.test(all) && !/potential/i.test(all) && !/on-?equip/i.test(all)) { const sc = await readScroll(data, W, H, img, rec); if (sc) return { kind: 'scroll', scroll: sc, stats: {} }; }
    if (/on-?equip/i.test(all)) { const info = await readInfo(data, W, H, img, rec); if (info) return { kind: 'info', info, stats: {} }; }
    if (/journey/i.test(all) && /inventory effect/i.test(all)) { const jn = await readJourney(data, W, H, img, rec); if (jn) return { kind: 'journey', journey: jn, stats: {} }; }
    const stats = readStats(lines);
    if (Object.keys(stats).length >= 2) return { kind: 'stats', stats };
    return { kind: 'unknown', stats };
  }

  return { read, readStats, splitLine, parseValue, sim, STATS, slotOf, rankWord };
});
