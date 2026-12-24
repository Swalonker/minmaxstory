/* Guild password gate for minmaxstory.com.
   Covers the page until the guild password is entered, then remembers it on that device.
   Only a salted PBKDF2 hash of the password is stored here, never the password itself.
   Leave HASH empty to switch the gate off. Set it with: node scripts/set-password.mjs "the password"
   Note: this keeps casual visitors out. It does not hide the page source, which is public in the repo. */
(function () {
  var SALT = '';
  var HASH = '';
  var ITER = 200000;
  var KEY = 'mms-guild-key';
  if (!HASH) return;
  try { if (localStorage.getItem(KEY) === HASH) return; } catch (e) {}

  var root = document.documentElement;
  root.classList.add('mms-locked');
  var css = document.createElement('style');
  css.textContent =
    'html.mms-locked body>*:not(#mms-gate){display:none!important}' +
    'html.mms-locked,html.mms-locked body{background:#11151d!important;overflow:hidden}' +
    '#mms-gate{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#11151d;color:#e9e6dc;font:15px system-ui,-apple-system,"Segoe UI",sans-serif;z-index:2147483647}' +
    '#mms-gate form{background:#181d28;border:1px solid #2c3344;border-radius:12px;padding:28px 26px;width:min(340px,88vw);box-sizing:border-box}' +
    '#mms-gate h1{margin:0 0 4px;font-size:20px;color:#e9a23b!important;background:none!important;-webkit-text-fill-color:#e9a23b}#mms-gate p{margin:0 0 16px;color:#8e97aa}' +
    '#mms-gate input{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:8px;border:1px solid #2c3344;background:#202634;color:#e9e6dc;font:inherit}' +
    '#mms-gate button{margin-top:12px;box-shadow:none!important;outline:0;width:100%;padding:10px;border:0;border-radius:8px;background:#e9a23b;color:#1a1304;font:inherit;font-weight:700;cursor:pointer}' +
    '#mms-gate .err{color:#d9706a;margin:10px 0 0;min-height:1.2em}';
  document.head.appendChild(css);

  function hex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function derive(pw) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']).then(function (k) {
      return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(SALT), iterations: ITER, hash: 'SHA-256' }, k, 256);
    }).then(hex);
  }
  function show() {
    var g = document.createElement('div');
    g.id = 'mms-gate';
    g.innerHTML = '<form autocomplete="on"><h1>minmaxstory</h1><p>ChromeHearts guild only. Enter the guild password.</p>' +
      '<input type="password" name="password" autocomplete="current-password" placeholder="Guild password" required autofocus>' +
      '<button type="submit">Enter</button><p class="err" aria-live="polite"></p></form>';
    document.body.appendChild(g);
    var f = g.querySelector('form'), inp = g.querySelector('input'), err = g.querySelector('.err');
    inp.focus();
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      err.textContent = 'Checking...';
      derive(inp.value).then(function (h) {
        if (h !== HASH) { err.textContent = 'Wrong password.'; inp.select(); return; }
        try { localStorage.setItem(KEY, HASH); } catch (e) {}
        g.remove();
        root.classList.remove('mms-locked');
        window.dispatchEvent(new Event('resize'));
      }, function () { err.textContent = 'This browser cannot check the password here.'; });
    });
  }
  if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
})();
