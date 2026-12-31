# Isla Stock Count

Count shop stock by scanning barcodes with a phone, then see what is short, over or missed. It installs like an app and works without internet.

**Try it:** https://liljuice734-hue.github.io/isla-stock-count/

![Scanning](docs/screenshots/scan.jpg)

The products are invented. There is no server and no account: the product list and counts stay on the phone.

## What it does

- Loads a product list from a CSV file with Barcode, Name, Expected and an optional Cost. Rows with mistakes are left out and explained.
- Reads EAN, UPC, Code 128, Code 39 and ITF barcodes with the camera, or lets you type them. A mistyped shop barcode is refused.
- Counts an item once while it is in view, and again after it has been out of view for just over a second.
- Saves every scan before showing it, so closing the app loses nothing. Quantities can be changed and the last step undone.
- Separates "not counted" from "counted as zero", and lists barcodes that are not in the product list.
- Shows the value of shortages and extras, and downloads the results as a CSV file.

## Run it

Needs Node.js 24 or newer.

```
npm install
npm run build
npm run preview
```

Open http://127.0.0.1:8040. Phones only allow the camera and installing from a secure `https` address, so use the link above on a phone, or host the `dist` folder on any static https host. Every push to `main` is tested, then published to GitHub Pages.

## Tests

```
npm test               # counting rules, files and barcodes
npm run build
npm run test:browser   # needs Edge or Chrome
```

The browser test uses a temporary profile. It switches the server off, then opens the app, scans two barcodes from a video, reloads, finishes the count and installs an update.

## Limits

- Counts are on one phone only. They do not combine between phones, and clearing the browser's data deletes them. Download the results.
- It does not change stock in a till or accounting system.
- The camera needs good light and a barcode that is not damaged.

## Built with

React, TypeScript, Vite, IndexedDB, a service worker and [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT) for reading barcodes.

![Results](docs/screenshots/results.jpg)
