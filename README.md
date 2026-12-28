# minmaxstory

MapleStory Idle min-max dashboard for the ChromeHearts guild, live at **https://minmaxstory.com**.

The whole dashboard is one self-contained page, `index.html`, served by GitHub Pages.

## Updating the site

Replace `index.html` with the new version and push to `main`. GitHub Pages redeploys within a minute or two.

## Domain

`CNAME` tells GitHub Pages to serve this repo at `minmaxstory.com`. DNS for the domain points at GitHub Pages (four A records and four AAAA records on the apex, plus a `www` CNAME to `swalonker.github.io`).

## Screenshot reader

The "Upload your screenshots" card reads the game's stat list and Potential Options screens in the visitor's own browser. `ocr/read.js` turns the text into numbers; the other files in `ocr/` are [Tesseract.js](https://github.com/naptha/tesseract.js) 5.1.1 and its English data (Apache-2.0, see `ocr/LICENSE-tesseract.js.txt`). They load only when someone uploads a screenshot.
