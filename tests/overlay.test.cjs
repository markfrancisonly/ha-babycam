// Run with node --test tests/overlay.test.cjs
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(require.resolve('../custom_components/babycam/www/webrtc-babycam.js'), 'utf8');
const config = { entity: 'camera.doorbell', stream: 'camera.doorbell_hd', fit: 'width', muted: false };

// Exercise the card's HA subscription and overlay lifecycle without a camera.
function dashboard() {
    let receive;
    const connection = {
        async subscribeMessage(handler, message) {
            if (message.type === 'babycam/subscribe') receive = handler;
        },
    };
    const mounted = new Set();
    const document = {
        addEventListener() {},
        querySelector: () => ({ hass: { connection } }),
        body: { querySelector: () => null, appendChild: el => mounted.add(el) },
        createElement: () => ({
            style: {},
            addEventListener() {},
            setConfig(data) { this.config = data; },
            appendChild(card) { this.card = card; },
            remove() { mounted.delete(this); },
            get isConnected() { return mounted.has(this); },
        }),
    };
    const window = { document, location: { search: '' }, addEventListener() {} };
    document.defaultView = window;
    runInNewContext(source, {
        window, document, EventTarget, URLSearchParams, HTMLElement: class {},
        customElements: { get() {}, define() {} }, setInterval() {}, clearInterval() {},
    });
    return {
        open: (data = config) => receive({ event_type: 'babycam_open', data: structuredClone(data) }),
        close: () => receive({ event_type: 'babycam_close' }),
        overlay: () => [...mounted].find(el => el.id === 'babycam-remote-overlay'),
        local: window.babycamOverlay,
    };
}

test('repeated opens keep the mounted player until the service closes it', () => {
    const page = dashboard();
    page.open();
    const first = page.overlay().card;
    for (let i = 0; i < 7; i++) page.open();
    assert.equal(page.overlay().card, first);
    page.close();
    assert.equal(page.overlay(), undefined);
    page.open();
    assert.notEqual(page.overlay().card, first);
});

test('a changed stream or presentation replaces the player', () => {
    const page = dashboard();
    page.open();
    let current = config;
    for (const update of [{ stream: 'camera.doorbell_sub' }, { fit: 'height' }, { muted: true }]) {
        const previous = page.overlay();
        current = { ...current, ...update };
        page.open(current);
        assert.equal(previous.isConnected, false);
        const next = page.overlay().card;
        page.open(current);
        assert.equal(page.overlay().card, next);
    }
});

test('local overlays and disconnected players do not suppress later broadcasts', () => {
    const page = dashboard();
    page.open();
    page.overlay().remove();
    page.open();
    assert.ok(page.overlay().card);
    let closed = 0;
    page.local.open(config, { onclose: () => closed++ });
    page.open();
    assert.equal(closed, 1);
    page.local.close();
    page.open();
    assert.ok(page.overlay().card);
});
