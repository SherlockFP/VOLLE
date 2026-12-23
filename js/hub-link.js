// hub-link.js — the browser end of a VOLLE City room (server/hub-room.js).
const RETRY_MS = 4000;

export class HubLink {
    // getToken: async -> account or guest lobby token; onState(online: boolean).
    constructor({ getToken, skin, onMessage, onState }) {
        Object.assign(this, { getToken, skin, onMessage, onState });
        this.online = false;
        this._closed = false;
        this._lastPose = '';
    }

    // Resolves true once the room answered, false when the city stays solo for
    // now (it keeps retrying in the background until close()).
    async connect() {
        const token = await this.getToken().catch(() => '');
        if (this._closed) return false;
        return new Promise(resolve => {
            const { protocol, host } = window.location;
            const ws = this.ws = new WebSocket(`${protocol === 'https:' ? 'wss' : 'ws'}://${host}/api/hub`);
            const timer = setTimeout(() => ws.close(), 6000);
            ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', token, skin: this.skin }));
            ws.onmessage = event => {
                const message = JSON.parse(event.data);
                if (message.t === 'welcome') {
                    clearTimeout(timer);
                    this.online = true;
                    this._lastPose = '';
                    this.onState(true);
                    resolve(true);
                }
                this.onMessage(message);
            };
            ws.onclose = event => {
                clearTimeout(timer);
                resolve(false);
                if (this._closed) return;
                if (this.online) { this.online = false; this.onState(false); }
                // 'replaced': the same account walked in from another tab or device.
                if (event.reason !== 'replaced') setTimeout(() => { if (!this._closed) void this.connect(); }, RETRY_MS);
            };
        });
    }

    send(message) {
        if (this.online && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
    }

    // Standing still sends nothing.
    sendPose({ x, y, z }, rotationY) {
        const p = [x, y, z, rotationY].map(value => Math.round(value * 100) / 100);
        const key = p.join();
        if (key === this._lastPose || !this.online) return;
        this._lastPose = key;
        this.send({ t: 's', p });
    }

    close() {
        this._closed = true;
        this.online = false;
        this.ws?.close();
    }
}
