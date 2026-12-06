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

## Added in the last pass
- Apple Newsroom (cut-outs, demo only): i14 (iPhone 14 and 14 Plus, Sep 2022), i14pm (iPhone 14 Pro, Sep 2022), i13 (iPhone 13, Sep 2021), i13pro (iPhone 13 Pro, Sep 2021), i11 (iPhone 11 family, Sep 2019), i15pro (iPhone 15 Pro color lineup, Sep 2023; used for 15 Pro and 15 Pro Max). iPhone 16 Plus reuses the iPhone 16 image, 16 Pro 256GB reuses the 16 Pro image.
- Samsung Mobile Press media assets: s-s24, s-s24p, s-s23, s-s24fe, s-a35, s-fold5-blue, s-flip5-mint (galaxy-s24, galaxy-s24-plus, galaxy-s23, galaxy-s24-fe, galaxy-a35-5g, galaxy-z-fold5, galaxy-z-flip5).
- Samsung Newsroom (Brazil), April and September 2023 launch articles: s-m54, s-m34.
- Xiaomi global product pages: x-m6 (poco-m6), x-m6p (poco-m6-pro), x-xiaomi-14t (xiaomi-14t).

## Still generated renders
Galaxy A15 (no clean official image found) and all accessories (cases, chargers, cables, watches, earbuds, screen protectors). These are original illustrations drawn for this project and look like the real product type. Replace with real photos of the stock before launch.

## Brand banner videos (category hero films)
These are the moving banners on `/c/iphone`, `/c/samsung` and `/c/xiaomi`. Non-commercial demo use only; (c) the brand.

- **iPhone** — `apps/store/public/videos/brand-iphone.mp4`. Source: Apple Newsroom film clips (September 2025 iPhone 17 Pro announcement):
  - https://www.apple.com/newsroom/videos/2025/autoplay/09/apple-iphone-17-pro-forged-plateau/large_2x.mp4 (0:00-0:07)
  - https://www.apple.com/newsroom/videos/2025/autoplay/09/apple-iphone-17-pro-ceramic-shield-2/large_2x.mp4 (0:02-0:09)
  Trimmed to 1600x900, 24 fps, no audio, cross-faded.
- **Xiaomi** — `brand-xiaomi.mp4`. Source: Xiaomi global product film clips from the Xiaomi 15 product page:
  - https://i02.appmifile.com/mi-com-product/fly-birds/xiaomi-15/pc_video/AppearanceFragment.mp4 (0:02-0:08)
  - https://i02.appmifile.com/mi-com-product/fly-birds/xiaomi-15/pc_video/SilverFragment.mp4 (0:00-0:06)
- **Samsung** — `brand-samsung.mp4`. Samsung serves its launch films only through a JS player and its own YouTube channel (not downloadable here), so this banner is a motion composition (slow push-in, light sweep, fade) over Samsung's official press renders `s-s25u.webp` and `s-fold7-navy.webp` from Samsung Mobile Press (https://www.samsungmobilepress.com/media-assets/galaxy-s25-ultra). Same 1600x900 / 24 fps format as the other two.
- Accessories and Parts banners (`brand-accessories.mp4`, `brand-parts.mp4`) are original motion renders over this project's own product renders.

## Posters, AVIF twins and generated frames

- `apps/store/public/videos/brand-*-poster.jpg` — the first frame of each banner film (iPhone, Samsung, Xiaomi, Accessories, Parts), rendered locally with ffmpeg at 1280 px wide. They come from the same sources listed above, so the same note applies: replace them together with the film before any commercial use.
- `apps/store/public/real/**/*.avif` — an AVIF copy of every WebP in the storefront artwork set (77 files, generated locally from the same pixels, roughly 60% smaller). The storefront serves AVIF through `<picture>` and falls back to the original WebP, so the WebP files stay in the repo and both must be replaced together when an image changes.
- Videos on the storefront (hero, brand banners, about, product films) load and play only while on screen; posters are shown until then.

## Samsung Galaxy A15 product photo

- Product 30021 "Samsung Galaxy A15 128GB" uses a real photo: "Samsung Galaxy A15 20240529 HOF7502 RAW-Export cens.png" by PantheraLeo1359531, licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), via Wikimedia Commons: https://commons.wikimedia.org/wiki/File:Samsung_Galaxy_A15_20240529_HOF7502_RAW-Export_cens.png. Resized to 960 px wide and saved as JPEG; no other changes. It is uploaded through the admin, not stored in this repo.
