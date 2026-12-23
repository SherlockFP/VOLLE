'use strict';
// Static-file compression (Node built-in zlib — no dependency). Text assets are
// brotli- or gzip-encoded once and cached by content hash, so a 2 MB bundle costs one
// compression per deploy, not per request. Media (png/webp/ogg/mp3) is already
// compressed and is sent as-is. GLB is not: its raw vertex buffers shrink 3-12x
// (trophy 443 -> 99 KB, gym props 742 -> 62 KB).
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { promisify } = require('node:util');
const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);

const COMPRESSIBLE = new Set(['.js', '.mjs', '.css', '.html', '.json', '.svg', '.map', '.webmanifest', '.txt', '.md', '.glb']);
// Runs on the zlib thread pool: a cold cache after a deploy must not stall relayed
// matches. Brotli 9 on a multi-MB model takes seconds; 5 is ~0.25 s/8 MB
// and within ~2% of the size. Runs once per file per deploy (cached below).
const LARGE_BYTES = 1024 * 1024;
const MIN_BYTES = 1024;
const CACHE_LIMIT_BYTES = 64 * 1024 * 1024;

// Pure: pick the best encoding the client accepts ('br' > 'gzip' > null).
function negotiateEncoding(acceptEncoding = '') {
    const accepted = String(acceptEncoding || '').toLowerCase().split(',').map(part => {
        const [name, ...params] = part.trim().split(';');
        const q = params.map(p => p.trim()).find(p => p.startsWith('q='));
        return { name: name.trim(), q: q ? Number(q.slice(2)) : 1 };
    }).filter(entry => entry.name && entry.q > 0);
    const has = name => accepted.some(entry => entry.name === name || entry.name === '*');
    if (has('br')) return 'br';
    if (has('gzip')) return 'gzip';
    return null;
}

function shouldCompress(ext, byteLength) {
    return COMPRESSIBLE.has(ext) && byteLength >= MIN_BYTES;
}

class CompressionCache {
    constructor(limitBytes = CACHE_LIMIT_BYTES) {
        this.limitBytes = limitBytes;
        this.bytes = 0;
        this.entries = new Map();
        this.pending = new Map(); // key -> compression in progress
    }

    // Returns { body, encoding } — encoding null means send `data` unchanged.
    async encode(data, ext, acceptEncoding) {
        const encoding = negotiateEncoding(acceptEncoding);
        if (!encoding || !shouldCompress(ext, data.length)) return { body: data, encoding: null };
        const key = `${encoding}:${crypto.createHash('sha1').update(data).digest('base64')}`;
        const cached = this.entries.get(key);
        if (cached) {
            this.entries.delete(key);
            this.entries.set(key, cached);
            return { body: cached, encoding };
        }
        let job = this.pending.get(key);
        if (!job) {
            job = this._compress(key, data, encoding).finally(() => this.pending.delete(key));
            this.pending.set(key, job);
        }
        const body = await job;
        return body ? { body, encoding } : { body: data, encoding: null };
    }

    async _compress(key, data, encoding) {
        const body = await (encoding === 'br'
            ? brotli(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: data.length > LARGE_BYTES ? 5 : 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length } })
            : gzip(data, { level: data.length > LARGE_BYTES ? 6 : 9 }));
        if (body.length >= data.length) return null;
        this.entries.set(key, body);
        this.bytes += body.length;
        while (this.bytes > this.limitBytes && this.entries.size) {
            const [oldestKey, oldest] = this.entries.entries().next().value;
            this.entries.delete(oldestKey);
            this.bytes -= oldest.length;
        }
        return body;
    }
}

module.exports = { CompressionCache, negotiateEncoding, shouldCompress };
