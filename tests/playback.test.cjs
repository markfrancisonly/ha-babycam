const assert = require('node:assert/strict');
const { test } = require('node:test');
const { dashboard } = require('./dashboard.cjs');

function player(t) {
    const { Card, Session, hass } = dashboard();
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
