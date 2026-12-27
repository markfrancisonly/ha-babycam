// Run with node --test tests/overlay.test.cjs
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { dashboard } = require('./dashboard.cjs');

const config = { entity: 'camera.doorbell', stream: 'camera.doorbell_hd', fit: 'width', muted: false };

test('only the fullscreen player goes live when opening a snapshot tile', () => {
    for (const video of [true, false]) {
        const page = dashboard();
        const tile = new page.Card();
        tile._cardConfig = { ...config, start: 'image', video, fullscreen: 'video' };
        assert.equal(tile.gestureContext(), 'paused');
        tile._cardSession = new page.Session('tile', page.hass, tile.config);
        tile.executeGestureAction(video ? 'fullscreen' : 'fullscreen_live');
        const overlay = page.overlay().card.config;
        assert.equal(overlay.video, true);
        assert.notEqual(overlay.start, 'image');
        assert.equal(tile.session.viewerPaused, true);
    }
});

test('fullscreen can play sound while its tile stays muted', () => {
    for (const start of ['live', 'image']) {
        const page = dashboard();
        const tile = new page.Card();
        tile._cardConfig = { entity: 'camera.kitchen', video: true, audio: false, muted: true, start, fullscreen: 'unmuted' };
        tile._cardSession = new page.Session('tile', page.hass, tile.config);
        tile.executeGestureAction('fullscreen');
        const { video, audio, muted, start: opened } = page.overlay().card.config;
        assert.deepEqual([video, audio, muted], [true, true, false]);
        assert.notEqual(opened, 'image');
        assert.equal(tile.config.muted, true);
        assert.equal(tile.config.audio, false);
    }
});

test('repeated opens keep the mounted player until the service closes it', () => {
    const page = dashboard();
    page.open(config);
    const first = page.overlay().card;
    for (let i = 0; i < 7; i++) page.open(config);
    assert.equal(page.overlay().card, first);
    page.close();
    assert.equal(page.overlay(), undefined);
    page.open(config);
    assert.notEqual(page.overlay().card, first);
});

test('a changed stream or presentation replaces the player', () => {
    const page = dashboard();
    page.open(config);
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
    page.open(config);
    page.overlay().remove();
    page.open(config);
    assert.ok(page.overlay().card);
    let closed = 0;
    page.local.open(config, { onclose: () => closed++ });
    page.open(config);
    assert.equal(closed, 1);
    page.local.close();
    page.open(config);
    assert.ok(page.overlay().card);
});

test('new and existing dashboards both find the card, and the picker offers one', () => {
    const elements = new Map();
    const { Card, window } = dashboard({
        customElements: {
            get: name => elements.get(name),
            define(name, card) {
                assert.ok(![...elements.values()].includes(card), 'a class can only be registered once');
                elements.set(name, card);
            },
        },
    });

    assert.equal(elements.get('babycam-card'), Card);
    assert.ok(elements.get('webrtc-babycam').prototype instanceof Card);
    assert.deepEqual(Array.from(window.customCards, card => card.type), ['babycam-card']);
});
