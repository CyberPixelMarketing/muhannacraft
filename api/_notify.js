// Order notifications — email (Resend) and WhatsApp (CallMeBot or any webhook, e.g. Watsin).
// Every channel is optional: it only runs when its environment variables are set in Vercel.
//
//   Email:     RESEND_API_KEY, ORDER_NOTIFY_EMAIL   (optional: ORDER_EMAIL_FROM)
//   WhatsApp:  ORDER_NOTIFY_PHONE + CALLMEBOT_APIKEY             (CallMeBot, free, personal use)
//         or:  WHATSAPP_WEBHOOK_URL (+ optional WHATSAPP_WEBHOOK_TOKEN)  (POST JSON to Watsin or another gateway)
//
// A failed notification never blocks or fails the order itself.

const SITE = 'https://muhannacraft.com';
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const digits = s => String(s || '').replace(/[^0-9]/g, '');

function withTimeout(p, ms = 6000) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

function textMessage(o) {
  const c = o.customer;
  return [
    `🛍️ New order ${o.id}`,
    `${o.product.nameEn}${o.product.variant ? ' — ' + o.product.variant : ''}`,
    `Qty: ${o.qty} × AED ${o.unitPrice}`,
    `Shipping: ${o.shipping ? 'AED ' + o.shipping : 'Free'}`,
    `TOTAL: AED ${o.total} (cash on delivery)`,
    ``,
    `👤 ${c.name}`,
    `📞 ${c.phone}  https://wa.me/${digits(c.phone)}`,
    c.email ? `✉️ ${c.email}` : null,
    `📍 ${c.country} · ${c.city}`,
    `${c.address}`,
    o.notes ? `📝 ${o.notes}` : null,
    ``,
    `All orders: ${SITE}/orders`
  ].filter(x => x !== null).join('\n');
}

function htmlMessage(o) {
  const c = o.customer;
  const row = (k, v) => `<tr><td style="padding:6px 12px 6px 0;color:#8a7a66;white-space:nowrap">${k}</td><td style="padding:6px 0">${v}</td></tr>`;
  return `<div style="font-family:Arial,sans-serif;font-size:15px;color:#222;max-width:560px">
<h2 style="margin:0 0 4px">New order ${esc(o.id)}</h2>
<p style="margin:0 0 16px;color:#666">${esc(new Date(o.createdAt).toLocaleString('en-GB', { timeZone: 'Asia/Dubai' }))} (Dubai) · ${o.lang === 'ar' ? 'Arabic site' : 'English site'}</p>
<table style="border-collapse:collapse">
${row('Product', esc(o.product.nameEn) + (o.product.variant ? ' — ' + esc(o.product.variant) : '') + `<br><span style="color:#666">${esc(o.product.nameAr)}</span>`)}
${row('Quantity', `${o.qty} × AED ${o.unitPrice}`)}
${row('Shipping', o.shipping ? 'AED ' + o.shipping : 'Free')}
${row('<b>Total</b>', `<b>AED ${o.total}</b> — cash on delivery`)}
${row('Name', esc(c.name))}
${row('Phone', `${esc(c.phone)} · <a href="https://wa.me/${digits(c.phone)}">WhatsApp</a>`)}
${c.email ? row('Email', `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`) : ''}
${row('Address', `${esc(c.country)} · ${esc(c.city)}<br>${esc(c.address)}`)}
${o.notes ? row('Notes', esc(o.notes)) : ''}
</table>
<p style="margin-top:20px"><a href="${SITE}/orders" style="background:#c9a25f;color:#120c07;padding:10px 18px;text-decoration:none;border-radius:2px">Open all orders</a></p>
</div>`;
}

async function sendEmail(o) {
  const key = process.env.RESEND_API_KEY, to = process.env.ORDER_NOTIFY_EMAIL;
  if (!key || !to) return 'email: skipped';
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.ORDER_EMAIL_FROM || 'Muhanna Craft Orders <onboarding@resend.dev>',
      to: to.split(',').map(s => s.trim()).filter(Boolean),
      subject: `New order ${o.id} — AED ${o.total} — ${o.customer.name}`,
      html: htmlMessage(o), text: textMessage(o),
      ...(o.customer.email ? { reply_to: o.customer.email } : {})
    })
  });
  if (!r.ok) throw new Error('resend ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return 'email: sent';
}

async function sendWhatsApp(o) {
  const msg = textMessage(o), out = [];
  if (process.env.WHATSAPP_WEBHOOK_URL) {
    const r = await fetch(process.env.WHATSAPP_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json',
        ...(process.env.WHATSAPP_WEBHOOK_TOKEN ? { Authorization: `Bearer ${process.env.WHATSAPP_WEBHOOK_TOKEN}` } : {}) },
      body: JSON.stringify({ to: digits(process.env.ORDER_NOTIFY_PHONE), phone: digits(process.env.ORDER_NOTIFY_PHONE), message: msg, text: msg, order: o })
    });
    if (!r.ok) throw new Error('webhook ' + r.status);
    out.push('whatsapp webhook: sent');
  }
  if (process.env.CALLMEBOT_APIKEY && process.env.ORDER_NOTIFY_PHONE) {
    const u = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent('+' + digits(process.env.ORDER_NOTIFY_PHONE))}&text=${encodeURIComponent(msg)}&apikey=${encodeURIComponent(process.env.CALLMEBOT_APIKEY)}`;
    const r = await fetch(u);
    if (!r.ok) throw new Error('callmebot ' + r.status);
    out.push('whatsapp callmebot: sent');
  }
  return out.length ? out.join(', ') : 'whatsapp: skipped';
}

module.exports = async function notify(order) {
  const res = await Promise.allSettled([withTimeout(sendEmail(order)), withTimeout(sendWhatsApp(order))]);
  res.forEach(r => r.status === 'rejected' ? console.error('notify failed:', r.reason && r.reason.message) : console.log(r.value));
  return res;
};
module.exports.textMessage = textMessage;
module.exports.htmlMessage = htmlMessage;
