const assert = require('node:assert/strict');
const { test } = require('node:test');
const { dashboard } = require('./dashboard.cjs');

function player(t, globals) {
    const { Card, Session, hass } = dashboard(globals);
    const card = new Card();
    const attrs = new Map();
    const track = { kind: 'video', readyState: 'live' };
    card._cardConfig = { entity: 'camera.test', video: true, image_expiry: 15000 };
    card._cardSession = new Session('test', hass, card.config);
    card._cardMedia = Object.assign(new EventTarget(), {
        videoWidth: 640, videoHeight: 480, paused: false, muted: true,
        srcObject: { getTracks: () => [track], getVideoTracks: () => [track], getAudioTracks: () => [] },
        style: { setProperty() {} }, classList: { contains: () => false, remove() {} },
        setAttribute: (k, v) => attrs.set(k, v), getAttribute: k => attrs.get(k),
        hasAttribute: k => attrs.has(k), removeAttribute: k => attrs.delete(k),
    });
    card.refreshState = card.refreshVolume = card.live = () => {};
    t.after(() => card.stopVideoFrameMonitor());
    return { card, Session, hass };
}

test('simultaneous cameras share one autoplay check and respect a newer audio decision', async () => {
    for (const [allowed, decision] of [[true], [false], [false, true], [true, false]]) {
        const { Session, hass } = dashboard();
        Session.unmuteEnabled = undefined;
        const probe = Promise.withResolvers();
        let checks = 0;
        Session.canPlayUnmutedAudio = () => { checks++; return probe.promise; };
        for (let i = 0; i < 9; i++) new Session(String(i), hass, { entity: 'camera.test' + i });
        assert.equal(checks, 1);
        if (decision !== undefined) await Session.enableUnmute(decision);
        probe.resolve(allowed);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(Session.unmuteEnabled, decision ?? allowed);
    }
});

test('a render timeout ends the call once and restarts audio without a video delay', async t => {
    for (const mode of ['video', 'audio only', 'pinned audio']) {
        const { card } = player(t, { setTimeout: fn => fn, clearTimeout() {} });
        const { session } = card;
        Object.assign(card.config, {
            video: mode !== 'audio only', audio: true, background: mode === 'pinned audio', image_interval: 0,
        });
        card.isVisibleInViewport = !card.config.background;
        session.state.cards.add(card);
        const call = { id: 'test', reconnectDate: Date.now() + 10000 };
        session.state.activeCall = call;
        session.state.calls.set(call.id, call);
        const end = t.mock.method(session, 'endCall');
        const start = t.mock.method(session, 'startCall', async () => ({ reconnectDate: Date.now() + 10000 }));
        card.mediaEvent({ type: 'play' });
        card.playTimeoutId();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(end.mock.callCount(), 1, mode);
        assert.equal(call.ended, true, mode);
        assert.equal(session.isVideoDeferred, mode === 'video', mode);
        assert.equal(start.mock.callCount(), mode === 'video' ? 0 : 1, mode);
    }
});

test('a late tile cannot tear down a stream playing on another card', t => {
    const { card } = player(t, { setTimeout: fn => fn, clearTimeout() {} });
    card.session.state.cards.add({ isPlayingActive: true });
    const stream = card.media.srcObject;
    card.mediaEvent({ type: 'play' });
    card.playTimeoutId();
    assert.equal(card.media.srcObject, stream);
    assert.equal(card.session.isVideoDeferred, false);
});

test('the poster stays until video arrives even without frame callbacks', t => {
    const { card } = player(t);
    card.media.videoWidth = 0;
    card.mediaEvent({ type: 'playing' });
    assert.equal(card.isPlaying, false);
    card.media.dispatchEvent(new Event('resize'));
    assert.equal(card.isPlaying, false);
    card.media.videoWidth = 640;
    card.media.dispatchEvent(new Event('resize'));
    assert.equal(card.isPlayingVideoActive, true);
});

test('frames clear a pending stall even without another playing event', t => {
    const { card } = player(t);
    card.mediaEvent({ type: 'playing' });
    card.mediaEvent({ type: 'waiting' });
    assert.ok(card.videoFramePollTimeoutId);
    assert.ok(card.staleDebounceTimeoutId);
    card.noteMediaActivity();
    assert.equal(card.staleDebounceTimeoutId, undefined);
    assert.equal(card.isPlayingVideoActive, true);
});

test('resuming video restores active playback and frame monitoring', t => {
    const { card } = player(t);
    card.mediaEvent({ type: 'playing' });
    card.media.paused = true;
    card.media.controls = card.config.allow_pause = true;
    card.mediaEvent({ type: 'pause' });
    assert.equal(card.isPaused, true);
    card.media.paused = false;
    card.mediaEvent({ type: 'playing' });
    assert.equal(card.isPlayingVideoActive, true);
    assert.ok(card.videoFramePollTimeoutId);
});

test('a transient emptied event keeps freeze detection until the stream is removed', t => {
    const { card } = player(t);
    card.mediaEvent({ type: 'playing' });
    card.mediaEvent({ type: 'emptied' });
    assert.ok(card.videoFramePollTimeoutId);
    assert.ok(card.mediaStaleTimeoutId);
    card.media.srcObject = null;
    card.mediaEvent({ type: 'emptied' });
    assert.equal(card.isPlaying, false);
    assert.equal(card.videoFramePollTimeoutId, undefined);
    assert.equal(card.mediaStaleTimeoutId, undefined);
});

test('global mute survives activation and playback restart', async t => {
    const { card, Session } = player(t);
    Session.globalMute = true;
    card.unmuteMedia();
    assert.equal(card.media.muted, true);
    card.media.play = async () => {};
    card.playMedia(false);
    await card.playPromise;
    assert.equal(card.media.muted, true);
    Session.globalMute = false;
    card.unmuteMedia();
    assert.equal(card.media.muted, false);
});

test('a service gesture passes its data and target to the current HA connection', t => {
    const { card } = player(t);
    const calls = [];
    card.hass = { callService: (...args) => calls.push(args) };
    const data = { brightness: 30 };
    const target = { entity_id: 'light.porch' };
    card.executeGestureAction({ action: 'perform-action', perform_action: 'light.turn_on', data, target });
    assert.deepEqual(calls, [['light', 'turn_on', data, target]]);
});

test('audio alone needs continuing packet activity to renew the call', async t => {
    const { card } = player(t);
    const { session, media } = card;
    card.config.video = false;
    card.config.audio = true;
    card.config.image_interval = 0;
    session.state.cards.add(card);
    const audio = { kind: 'audio', readyState: 'live' };
    media.srcObject = { getTracks: () => [audio], getVideoTracks: () => [], getAudioTracks: () => [audio] };
    const deadline = Date.now() + 1000;
    const call = session.state.activeCall = {
        reconnectDate: deadline, remoteStream: media.srcObject,
        peerConnection: { connectionState: 'connected', iceConnectionState: 'connected' },
    };
    t.after(() => clearTimeout(session.watchdogTimeoutId));
    card.mediaEvent({ type: 'playing' });
    media.setAttribute('stale', '');
    await session.play();
    assert.equal(call.reconnectDate, deadline);
    assert.equal(session.hasLivePlayback, false);
    card.noteMediaActivity();
    await session.play(session.watchdogTimeoutId);
    assert.ok(call.reconnectDate > deadline);
    assert.equal(session.hasLivePlayback, true);
});
