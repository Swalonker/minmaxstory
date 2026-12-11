// Runs inside the MapleIdle.gg pages (in a headless browser) and reads what the guild screen needs.
// Kept separate so it can be tried by hand in a browser console.
window.HS_EXTRACT = {
  // /coupons: each coupon is a code line, then amount + item pairs, then "N days left" or "No announced expiry"
  coupons() {
    const L = document.querySelector('main').innerText.split('\n').map(s => s.trim()).filter(Boolean);
    const out = [];
    for (let i = 0; i < L.length; i++) {
      if (!/^[A-Z0-9]{5,}$/.test(L[i]) || /^\d+$/.test(L[i])) continue;
      const c = { code: L[i], items: [], days: null };
      let j = i + 1;
      for (; j < L.length && L[j] !== 'Copy'; j++) {
        const m = L[j].match(/^(\d+) days? left$/i);
        if (m) c.days = +m[1];
        else if (/^last day|today/i.test(L[j])) c.days = 0;
        else if (/^[\d,]+$/.test(L[j]) && j + 1 < L.length) { c.items.push([L[j], L[j + 1]]); j++; }
      }
      if (c.items.length) out.push(c);
      i = j;
    }
    return out;
  },
  // home page: the "Nexon Announcements" list links to the Nexon forum; each link reads tag, title, date
  news() {
    return [...document.querySelectorAll('a[href*="forum.nexon.com/maplestoryidle/board_view"], a[href*="board_view"]')].map(a => {
      const t = a.innerText.split('\n').map(s => s.trim()).filter(Boolean);
      return { tag: t[0], title: t[1], date: t[2], url: a.href };
    }).filter(n => n.title && n.date);
  },
  // /guild?server=luna-1: the ranking table
  guilds() {
    return [...document.querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.innerText.trim().replace(/\s+/g, ' ')))
      .filter(c => c.length >= 6 && /^\d+$/.test(c[0])).map(c => ({ rank: +c[0], name: c[1], server: c[2], cp: c[5] }));
  }
};
