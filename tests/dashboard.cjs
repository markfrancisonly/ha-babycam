const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

const source = readFileSync(require.resolve('../custom_components/babycam/www/webrtc-babycam.js'), 'utf8');

// Exercise the card's HA subscription and overlay lifecycle without a camera.
function dashboard(globals = {}) {
    let receive;
    const connection = {
        async subscribeMessage(handler, message) {
            if (message.type === 'babycam/subscribe') receive = handler;
        },
    };
    const hass = { connection };
    const mounted = new Set();
    const document = {
        addEventListener() {},
        querySelector: () => ({ hass }),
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
    const classes = runInNewContext(source + `
        ;({ Card: WebRTCbabycam, Session: WebRTCsession, Alarm: StreamAlarm,
            Dock: WebRTCbabycamDock, BackgroundManager })
    `, {
        window, document, EventTarget, CustomEvent, URLSearchParams, HTMLElement: class {},
        setTimeout, clearTimeout, ...globals,
        customElements: { get() {}, define() {} }, setInterval() {}, clearInterval() {},
    });
    classes.Session.unmuteEnabled = true; // Skip the autoplay probe in Node.
    return {
        ...classes, hass, window, document,
        open: data => receive({ event_type: 'babycam_open', data: structuredClone(data) }),
        close: () => receive({ event_type: 'babycam_close' }),
        overlay: () => [...mounted].find(el => el.id === 'babycam-remote-overlay'),
        local: window.babycamOverlay,
    };
}

module.exports = { dashboard };
