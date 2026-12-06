// POST /api/order — saves a cash-on-delivery order to the private Vercel Blob store.
// Prices and shipping are always recalculated here from products.json (never trusted from the browser).
const { put } = require('@vercel/blob');
const notify = require('./_notify');
const D = require('../products.json');

const COUNTRIES = { AE: 'United Arab Emirates', SA: 'Saudi Arabia', QA: 'Qatar', KW: 'Kuwait', BH: 'Bahrain', OM: 'Oman' };
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false }); }
  let b = req.body;
  try { if (typeof b === 'string') b = JSON.parse(b || '{}'); } catch { return res.status(400).json({ ok: false, error: 'bad_json' }); }
  b = b || {};
  if (b.website) return res.status(200).json({ ok: true, id: 'MC-0' }); // spam honeypot

  const p = D.products.find(x => x.slug === b.slug && x.price && !x.hidden);
  if (!p) return res.status(400).json({ ok: false, error: 'product' });
  let unit = p.price, variant = null;
  if (p.variants) {
    const v = p.variants.find(x => x.id === b.variant) || p.variants[0];
    unit = v.price; variant = v.en;
  }
  const qty = Math.floor(Number(b.qty));
  const country = String(b.country || '');
  const c = {
    name: clean(b.name, 80), phone: clean(b.phone, 20), email: clean(b.email, 120),
    city: clean(b.city, 80), address: clean(b.address, 300)
  };
  if (!(qty >= 1 && qty <= 50) || !COUNTRIES[country] || c.name.length < 2 || !/^[0-9+ ()-]{7,20}$/.test(c.phone)
    || c.city.length < 2 || c.address.length < 5) return res.status(400).json({ ok: false, error: 'invalid' });

  const ship = (D.config.shipping && D.config.shipping[country] != null ? D.config.shipping[country] : 70) * qty;
  const now = new Date();
  const id = 'MC-' + now.toISOString().slice(2, 10).replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  const order = {
    id, createdAt: now.toISOString(), lang: b.lang === 'en' ? 'en' : 'ar', status: 'new', payment: 'cash_on_delivery', currency: 'AED',
    product: { slug: p.slug, nameEn: p.en, nameAr: p.ar, variant },
    unitPrice: unit, qty, subtotal: unit * qty, shipping: ship, total: unit * qty + ship,
    customer: { ...c, country: COUNTRIES[country] },
    notes: clean(b.notes, 500)
  };
  try {
    await put(`orders/${now.toISOString().slice(0, 10)}/${id}.json`, JSON.stringify(order, null, 2),
      { access: 'private', contentType: 'application/json', addRandomSuffix: false });
  } catch (e) {
    console.error('order save failed', e);
    return res.status(500).json({ ok: false, error: 'save' });
  }
  try { await notify(order); } catch (e) { console.error('notify error', e); }
  return res.status(200).json({ ok: true, id, total: order.total });
};
