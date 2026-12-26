// Per-route SEO for the storefront: title, meta description, canonical, hreflang,
// Open Graph / Twitter cards and JSON-LD. index.html keeps the static defaults that
// crawlers without JavaScript still read; this keeps them accurate per page.
import { useEffect } from 'react';
import { useLang } from './i18n.jsx';

export const SITE = 'https://zstore-wine.vercel.app';
export const DEFAULT_IMAGE = SITE + '/banners/hero-poster.jpg';

function meta(attr, key) {
  let el = document.head.querySelector('meta[' + attr + '="' + key + '"]');
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
  return el;
}
function setMeta(attr, key, value) {
  if (value === undefined || value === null) return; // '' clears a previous route's value
  meta(attr, key).setAttribute('content', String(value));
}
function link(rel, hreflang) {
  const sel = 'link[rel="' + rel + '"]' + (hreflang ? '[hreflang="' + hreflang + '"]' : '');
  let el = document.head.querySelector(sel);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    if (hreflang) el.setAttribute('hreflang', hreflang);
    document.head.appendChild(el);
  }
  return el;
}
const clip = (s, n = 160) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

// useSeo({ path, title, description, image, type, jsonLd, noindex })
export function useSeo({ path = '/', title, description, image, type = 'website', jsonLd, noindex = false }) {
  const { lang } = useLang();
  const ld = jsonLd ? JSON.stringify(jsonLd) : '';
  useEffect(() => {
    if (!title) return;
    const clean = (path || '/').split('?')[0] || '/';
    const url = SITE + clean + (lang === 'en' ? '?lang=en' : '');
    const desc = clip(description);
    const img = image ? (/^https?:\/\//i.test(image) ? image : SITE + (image.startsWith('/') ? image : '/' + image)) : DEFAULT_IMAGE;
    document.title = title;
    setMeta('name', 'description', desc);
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', desc);
    setMeta('property', 'og:url', url);
    setMeta('property', 'og:type', type);
    setMeta('property', 'og:image', img);
    setMeta('property', 'og:locale', lang === 'ar' ? 'ar_EG' : 'en_US');
    setMeta('property', 'og:locale:alternate', lang === 'ar' ? 'en_US' : 'ar_EG');
    setMeta('name', 'twitter:card', 'summary_large_image');
    setMeta('name', 'twitter:title', title);
    setMeta('name', 'twitter:description', desc);
    setMeta('name', 'twitter:image', img);
    setMeta('name', 'robots', noindex ? 'noindex,follow' : 'index,follow,max-image-preview:large');
    link('canonical').setAttribute('href', url);
    link('alternate', 'ar').setAttribute('href', SITE + clean);
    link('alternate', 'en').setAttribute('href', SITE + clean + '?lang=en');
    link('alternate', 'x-default').setAttribute('href', SITE + clean);
    let node = document.head.querySelector('script[data-seo="route"]');
    if (ld) {
      if (!node) {
        node = document.createElement('script');
        node.type = 'application/ld+json';
        node.setAttribute('data-seo', 'route');
        document.head.appendChild(node);
      }
      node.textContent = ld;
    } else if (node) node.remove();
  }, [path, title, description, image, type, ld, noindex, lang]);
}

// BreadcrumbList for a trail of {name, path}
export const breadcrumbs = (trail) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: trail.map((t, i) => ({
    '@type': 'ListItem', position: i + 1, name: t.name, item: SITE + t.path,
  })),
});

// Product schema for a product page
export const productLd = (p, name) => ({
  '@context': 'https://schema.org',
  '@type': 'Product',
  name,
  image: [...new Set([p.image, ...(p.gallery || []), ...Object.values(p.color_images || {})].filter(Boolean))],
  description: clip(p.description_en || p.description, 300),
  sku: String(p.id),
  brand: p.brand ? { '@type': 'Brand', name: p.brand } : undefined,
  category: p.category_name || undefined,
  // price<=0 means "price set in shop": omit the Offer rather than publish 0 EGP
  offers: Number(p.price) > 0 ? {
    '@type': 'Offer',
    url: SITE + '/product/' + p.id,
    priceCurrency: 'EGP',
    price: Number(p.price || 0),
    availability: p.in_stock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    itemCondition: p.condition === 'new' ? 'https://schema.org/NewCondition'
      : p.condition === 'refurbished' ? 'https://schema.org/RefurbishedCondition'
        : 'https://schema.org/UsedCondition',
    seller: { '@type': 'Organization', name: 'Z.STORE' },
  } : undefined,
});
