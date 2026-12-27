const assert = require('node:assert/strict');
const { test } = require('node:test');
const { dashboard } = require('./dashboard.cjs');

// One visible camera on a page with a hand-moved clock and a silent speaker.
function monitor(options = {}) {
    let now = 1e12;
    class Clock extends Date { static now() { return now; } }
    const page = dashboard({ Date: Clock });
    const { Alarm, Session } = page;
    let rings = 0;
    Alarm.ring = () => { rings++; };

    const add = (entity, config = {}) => {
        const session = new Session(entity, page.hass, { entity, ...config });
        session.ownerWindow = page.window;
        const card = { config: { alarm: 'disconnect', ...config }, isVisibleInViewport: true, isPlayingActive: true };
        session.state.cards.add(card);
        session.playing = true;
        Object.defineProperty(session, 'hasLivePlayback', { get: () => session.playing });
        Object.defineProperty(session, 'background', { value: false, writable: true });
        Session.sessions.set(entity, session);
        return { session, card };
    };
    const camera = add('camera.nursery', options);
    const wait = seconds => { for (let i = 0; i < seconds; i++) { now += 1000; Alarm.check(); } };
    const heard = seconds => { rings = 0; wait(seconds); return rings; };
    wait(5);
    return { ...page, ...camera, add, heard };
}

test('only `alarm: disconnect` turns the alarm on', () => {
    const { card, session, heard } = monitor({ alarm: undefined });
    session.playing = false;
    for (const value of [undefined, false, true, 'motion']) {
        card.config.alarm = value;
        assert.equal(heard(120), 0, String(value));
    }
    card.config.alarm = 'disconnect';
    assert.ok(heard(60) > 0);
});

test('a new card has no alarm', () => {
    const { Card, window } = dashboard({ RTCPeerConnection: class {} });
    window.RTCPeerConnection = class {};
    const card = new Card();
    card.setConfig({ entity: 'camera.nursery' });
    assert.equal(card.config.alarm, false);
});

function alarmPage(options = {}) {
    const timers = new Set();
    const { Card, Session, Alarm, window, hass } = dashboard({
        setInterval(fn, ms) { if (ms === 1000) timers.add(fn); return fn; },
        clearInterval(fn) { timers.delete(fn); },
    });
    window.RTCPeerConnection = class {};
    const card = new Card();
    card.setConfig({ entity: 'camera.nursery', alarm: 'disconnect', ...options });
    const session = new Session('test', hass, card.config);
    Session.sessions.set(session.key, session);
    session.kick = () => {}; // No network or playback watchdog in this test.
    return { Alarm, card, session, timers };
}

test('one alarm timer follows attached monitors and restarts on return', async () => {
    const { Alarm, card, session, timers } = alarmPage();
    assert.equal(timers.size, 0, 'configuration alone does not start polling');
    const other = { config: {}, isVisibleInViewport: true };
    const second = { config: card.config, isVisibleInViewport: true };
    const listen = () => {};
    card.isVisibleInViewport = true;
    session.attachCard(other, listen);
    assert.equal(timers.size, 0);
    session.attachCard(card, listen);
    session.attachCard(second, listen);
    assert.equal(timers.size, 1);
    session.detachCard(second, listen);
    assert.equal(timers.size, 1);

    Alarm.ring = () => {};
    session.lostSince = Date.now() - 30000;
    for (const tick of timers) tick();
    assert.equal(Alarm.sounding, true);
    session.detachCard(card, listen);
    assert.equal(timers.size, 0);
    assert.equal(Alarm.sounding, false);
    assert.equal(Alarm.overdue.length, 0);
    assert.equal(session.lostSince, null);

    session.attachCard(card, listen);
    assert.equal(timers.size, 1);
    assert.equal(Alarm.sounding, false);
    session.detachCard(card, listen);
    session.detachCard(other, listen);
    await session.terminate();
});

test('snapshot mode and a paused background stream stop polling until resumed', async () => {
    const { card, session, timers } = alarmPage({ start: 'image', background: true });
    session.attachCard(card, card.sessionEvent);
    assert.equal(timers.size, 0);
    session.setViewerPaused(false);
    assert.equal(timers.size, 1, 'pinned audio is monitored off screen');
    session.park('user');
    assert.equal(timers.size, 0);
    session.unpark();
    assert.equal(timers.size, 1);
    session.setViewerPaused(true);
    assert.equal(timers.size, 0);
    session.detachCard(card, card.sessionEvent);
    await session.terminate();
});

test('a lost stream sounds after 20 seconds, repeats, and stops when it returns', () => {
    const { session, heard } = monitor();
    assert.equal(heard(120), 0);
    session.playing = false;
    assert.equal(heard(20), 0);
    assert.equal(heard(1), 1);
    assert.equal(heard(20), 4);
    session.playing = true;
    assert.equal(heard(60), 0);
});

test('a routine reconnect is silent, and each loss starts a new wait', () => {
    const { session, heard } = monitor();
    for (let i = 0; i < 3; i++) {
        session.playing = false;
        assert.equal(heard(15), 0);
        session.playing = true;
        assert.equal(heard(2), 0);
    }
});

test('a tap silences this loss but not the next one or another camera', () => {
    const { Alarm, session, add, heard } = monitor();
    Alarm.unlocked = true;
    session.playing = false;
    assert.ok(heard(30) > 0);
    Alarm.onGesture();
    assert.equal(heard(300), 0);

    const second = add('camera.porch').session;
    second.playing = false;
    assert.ok(heard(30) > 0);
    second.playing = session.playing = true;
    assert.equal(heard(5), 0);

    session.playing = false;
    assert.ok(heard(30) > 0);
});

test('two lost cameras share one sound', () => {
    const { session, add, heard } = monitor();
    const second = add('camera.porch').session;
    session.playing = second.playing = false;
    assert.equal(heard(21), 1);
});

test('a camera nobody is relying on stays silent', () => {
    const cases = {
        'off screen': ({ card }) => { card.isVisibleInViewport = false; },
        'on snapshots by choice': ({ session }) => { session.viewerPaused = true; },
        'paused from the lock screen': ({ session }) => { session.parked = 'user'; },
        'past its background timeout': ({ session }) => { session.parked = 'expired'; },
        'muted for the whole page': ({ Session }) => { Session.globalMute = true; },
    };
    for (const [name, change] of Object.entries(cases)) {
        const page = monitor();
        page.session.playing = false;
        change(page);
        assert.equal(page.heard(120), 0, name);
    }
    const stills = monitor({ video: false, audio: false });
    stills.session.playing = false;
    assert.equal(stills.heard(120), 0, 'still pictures only');
});

test('pinned background audio keeps its alarm off screen', () => {
    const { session, card, heard } = monitor();
    card.isVisibleInViewport = false;
    session.background = true;
    session.playing = false;
    assert.ok(heard(30) > 0);
    session.parked = 'muted'; // the browser blocked the sound, nobody chose to stop
    assert.ok(heard(30) > 0);
});

test('a browser that blocks sound gets one waiting request, and the tap that allows sound plays nothing', async () => {
    let allow, requests = 0, notes = 0;
    const { Alarm } = dashboard({
        AudioContext: class {
            state = 'suspended';
            resume() { requests++; return new Promise(resolve => { allow = () => { this.state = 'running'; resolve(); }; }); }
            async suspend() { this.state = 'suspended'; }
        },
    });
    Alarm.playNotes = () => { notes++; };
    Alarm.sounding = true;
    Alarm.overdue = [];
    for (let i = 0; i < 5; i++) Alarm.ring();
    assert.equal(requests, 1);
    const blocked = allow;
    Alarm.onGesture();
    blocked();
    allow();
    await new Promise(resolve => setTimeout(resolve));
    assert.equal(notes, 0);
    assert.equal(Alarm.unlocked, true);
});
