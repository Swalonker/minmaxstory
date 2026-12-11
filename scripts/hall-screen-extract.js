// Runs inside the MapleIdle.gg pages (in a headless browser) and reads what the guild screen needs.
// Kept separate so it can be tried by hand in a browser console.
window.HS_EXTRACT = {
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
