// client-address.js — the address rate limits and per-address caps are keyed on.
'use strict';

// IPv6 customers own a whole /64, so a full address would be a free new identity.
function normalizeAddress(value) {
    const ip = String(value || '').trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, '').slice(0, 80);
    if (!ip.includes(':')) return ip || 'unknown';
    const [head, tail] = ip.split('::');
    const left = head ? head.split(':') : [];
    const right = tail ? tail.split(':') : [];
    const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
    return `${groups.slice(0, 4).map(group => group.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

// mode 'direct':    the socket peer is the client; forwarding headers are spoofable.
//      'render':    Cloudflare sits in front and always overwrites CF-Connecting-IP.
//      'forwarded': one reverse proxy; it appends the peer it saw to X-Forwarded-For,
//                   so only the last entry is trustworthy.
function clientAddress(req, mode = 'direct') {
    const peer = req.socket?.remoteAddress;
    if (mode === 'direct') return normalizeAddress(peer);
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
    return normalizeAddress((mode === 'render' && req.headers['cf-connecting-ip']) || forwarded || peer);
}

module.exports = { clientAddress, normalizeAddress };
