// GET /api/orders — private list of orders for the /orders page. Requires the ORDERS_ADMIN_KEY header.
const { list, get } = require('@vercel/blob');

module.exports = async (req, res) => {
  const key = req.headers['x-admin-key'];
  if (!process.env.ORDERS_ADMIN_KEY || key !== process.env.ORDERS_ADMIN_KEY) return res.status(401).json({ ok: false });
  try {
    let blobs = [], cursor;
    do {
      const r = await list({ prefix: 'orders/', limit: 1000, cursor });
      blobs = blobs.concat(r.blobs); cursor = r.hasMore ? r.cursor : undefined;
    } while (cursor && blobs.length < 3000);
    blobs.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
    const orders = await Promise.all(blobs.slice(0, 300).map(async bl => {
      const r = await get(bl.pathname, { access: 'private' });
      return JSON.parse(await new Response(r.stream).text());
    }));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true, orders });
  } catch (e) {
    console.error('orders list failed', e);
    return res.status(500).json({ ok: false });
  }
};
