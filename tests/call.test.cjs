const assert = require('node:assert/strict');
const { test } = require('node:test');
const { dashboard } = require('./dashboard.cjs');

function camera() {
    const permission = Promise.withResolvers();
    const track = { stopped: false, stop() { this.stopped = true; } };
    const grant = () => permission.resolve({ getTracks: () => [track], getAudioTracks: () => [track] });
    const opened = [];
    const storage = new Map();
    const { Session, window, hass } = dashboard({
        localStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) },
        navigator: { mediaDevices: { getUserMedia: () => permission.promise } },
        WebSocket: class { constructor() { opened.push('socket'); throw new Error('offline'); } },
        RTCPeerConnection: class { constructor() { opened.push('peer'); } },
    });
    window.isSecureContext = true;
    hass.callWS = async () => ({ path: '/test' });
    hass.hassUrl = path => 'https://ha.test' + path;
    const session = new Session('test', hass, {
        entity: 'camera.test', microphone: true, video: true, audio: true, url_type: 'webrtc-babycam',
    });
    return { session, grant, track, opened, hass, storage };
}

test('permission granted after teardown releases the microphone without opening a call', async () => {
    const { session, grant, track, opened } = camera();
    const pending = session.startCall();
    await session.terminate();
    grant();
    assert.equal(await pending, null);
    assert.equal(track.stopped, true);
    assert.deepEqual(opened, []);
});

test('mic off takes effect during setup and late HA signing cannot reopen a closed call', async () => {
    const { session, grant, track, opened, hass } = camera();
    const signing = Promise.withResolvers();
    const requested = Promise.withResolvers();
    hass.callWS = () => { requested.resolve(); return signing.promise; };
    grant();
    const pending = session.startCall();
    await requested.promise;
    assert.equal(track.stopped, false);
    session.microphone = false;
    assert.equal(track.stopped, true);
    await session.terminate();
    signing.resolve({ path: '/test' });
    assert.equal(await pending, null);
    assert.deepEqual(opened, []);
});

test('signaling failure releases the mic without creating a peer', async () => {
    const { session, grant, track, opened } = camera();
    grant();
    assert.equal(await session.startCall(), null);
    assert.deepEqual(opened, ['socket']);
    assert.match(session.lastError, /offline/);
    assert.equal(track.stopped, true);
});

test('turning the microphone off during a prompt works even if storage is read-only', async () => {
    const { session, grant, track, storage } = camera();
    session.microphone = true;
    storage.set = () => { throw new Error('read-only'); };
    const pending = session.startCall();
    session.microphone = false;
    grant();
    await pending;
    assert.equal(session.microphone, false);
    assert.equal(track.stopped, true);
});
