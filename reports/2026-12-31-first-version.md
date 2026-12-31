# Isla Stock Count: first version

31 December 2026. Project 4 of 5 in Group 1.

## Built
- A phone app that loads a product list, scans barcodes, keeps the count on the phone and shows shortages, extras and items not counted
- Works offline after the first visit, and offers updates without losing counts

## Checked
- 9 tests of the counting rules, files and barcodes pass
- A browser test in a temporary Edge profile passes: with the server switched off, the app opened, scanned two barcodes from a video camera feed, reloaded without losing the count, undid a step and finished. An update then installed and kept the count
- By hand: a tilted, moving barcode, holding an item still (counts once), a barcode not in the list, wrong file types, rows with mistakes, download, reopen, delete, and phone width
- The short total of K823.50 was checked by hand
- npm audit found no known vulnerabilities

## Not checked
- A real phone, a real camera or printed barcodes. The camera feed in the tests was made by a program
- iPhone Safari, installing to a home screen, a screen reader, very large product lists

## Not done yet
- To use it on a phone it must be on a secure https address
- No recording or website page yet
