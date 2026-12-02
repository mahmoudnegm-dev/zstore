# Image sources

> **Portfolio demo only.** The real product photos below are used for a non-commercial portfolio demo of Z.STORE. They MUST be replaced with shop-owned photos (admin: Products > edit > main image / per-color images) before any real commercial use. Official press images are used unaltered, as their licenses require.

Files live in `apps/store/public/real/`; mapping by product id is in `server/real-photos.js`.

## Wikimedia Commons (CC0, public domain dedication)
Per-colour store-display photos. Source: https://commons.wikimedia.org/ (file page named below). No attribution required, listed anyway.
| File | Commons file name |
|---|---|
| c-cosmic / c-deepblue / c-silver | Cosmic Orange / Deep Blue / Silver iPhone 17 Pro Max.jpg |
| c-i17black / lav / mist / sage / white | Black / Lavender / Mist Blue / Sage / White iPhone 17.jpg |
| c-airgold / airblue / airblack | Light Gold / Sky Blue / Space Black iPhone Air.jpg |

## Apple Newsroom press images (unaltered, non-commercial/editorial use)
Source pattern: https://www.apple.com/newsroom/images/{year}/{month}/{article}/ . Terms: https://www.apple.com/legal/contact/rights-permissions.html (personal/editorial/non-commercial, unaltered). (c) Apple Inc.
- a-ip17pro-hero, a-ip17pro-lineup: Apple unveils iPhone 17 Pro and iPhone 17 Pro Max (Sep 2025)
- a-air-lineup, a-air-x: Introducing iPhone Air (Sep 2025)
- a-ip16pro-hero, a-ip16pro-lineup: Apple debuts iPhone 16 Pro and 16 Pro Max (Sep 2024)
- a-ip16-hero, a-ip16-lineup: Apple introduces iPhone 16 and 16 Plus (Sep 2024)
- a-ip15pro-lineup: Apple unveils iPhone 15 Pro and 15 Pro Max (Sep 2023)
- a-ip15-hero, a-ip15-lineup: Apple debuts iPhone 15 and 15 Plus (Sep 2023)

## Samsung Newsroom press images (unaltered, non-commercial use)
Source: https://news.samsung.com/global/ . Terms: https://news.samsung.com/global/terms . (c) Samsung Electronics.
- s-fold7-*: "Samsung Galaxy Z Fold7: raising the bar for smartphones" (Jul 2025)
- s-flip7-*: "Samsung Galaxy Z Flip7: a pocket-sized AI powerhouse..." (Jul 2025)
- s-a56-lineup: "Samsung marks a step forward with AI for everyone... Galaxy A56 5G" (Mar 2025)

## Samsung Mobile Press media assets (non-commercial use)
Source: https://www.samsungmobilepress.com/media-assets/{galaxy-s25-ultra, galaxy-s25, galaxy-s24-ultra, galaxy-a55-5g} . (c) Samsung Electronics. Cut-outs: s-s25u, s-s25, s-s24u, s-a55-*. Fold4/Flip4 (s-fold4-*, s-flip4-*) come from the Samsung Newsroom Galaxy Z Flip4/Fold4 launch article (Aug 2022).

## Xiaomi global product pages (non-commercial use)
Source: product images on https://www.mi.com/global/product/{xiaomi-15, xiaomi-15-ultra, xiaomi-15t, xiaomi-15t-pro, xiaomi-14t-pro, redmi-note-14, redmi-note-14-pro-5g, redmi-note-14-pro-plus-5g, redmi-note-15-pro-5g, redmi-13, redmi-13c, poco-f7, poco-x7-pro, poco-m7} . (c) Xiaomi. Files: x-*.

## Processing
The files in `apps/store/public/real/cut/` are the sources above with the background removed (rembg/u2net) and cropped to the phone, so every card has the same look. Apple's license asks for unaltered use; this is only acceptable for the non-commercial portfolio demo. Replace everything with shop-owned photos before commercial use.

## Models without a real photo (still generated renders)
Galaxy S24 Plus, Z Fold 5, Z Flip 5, iPhone 15 Pro Max, POCO M6, POCO M6 Pro, and all accessories. (A56 comes from the Samsung press kit, POCO M7 Pro from mi.com.)
