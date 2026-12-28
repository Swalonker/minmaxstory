# minmaxstory

MapleStory Idle min-max dashboard for the ChromeHearts guild, live at **https://minmaxstory.com**.

The whole dashboard is one self-contained page, `index.html`, served by GitHub Pages.

## Updating the site

Replace `index.html` with the new version and push to `main`. GitHub Pages redeploys within a minute or two.

## Domain

`CNAME` tells GitHub Pages to serve this repo at `minmaxstory.com`. DNS for the domain points at GitHub Pages (four A records and four AAAA records on the apex, plus a `www` CNAME to `swalonker.github.io`).

## Guild password

`gate.js` covers the site with a password screen until the guild password is entered, then remembers it on that device. Only a salted hash of the password is in the repo. To set or change it run `node scripts/set-password.mjs "new password"`, commit `gate.js` and push to `main` (changing it logs everyone out). Run it with `""` to switch the gate off.

This keeps casual visitors and search engines out. It does not make the dashboard secret: this repo is public, so anyone who finds it can read `index.html` directly.
