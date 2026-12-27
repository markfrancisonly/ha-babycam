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
    hass.callWS = async ({ type }) => type === 'babycam/config' ? { ice_servers: [] } : { path: '/test' };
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
    hass.callWS = async ({ type }) => {
        if (type === 'babycam/config') return { video_source: 'go2rtc' };
        requested.resolve(type);
        return signing.promise;
    };
    grant();
    const pending = session.startCall();
    assert.equal(await requested.promise, 'auth/sign_path');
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

test('closing while the video source loads prevents signing and opening either transport', async () => {
    const { session, grant, hass, opened } = camera();
    const config = Promise.withResolvers();
    const requested = Promise.withResolvers();
    const requests = [];
    hass.callWS = ({ type }) => {
        requests.push(type);
        requested.resolve();
        return config.promise;
    };
    grant();
    const pending = session.startCall();
    await requested.promise;
    await session.terminate();
    config.resolve({ video_source: 'go2rtc' });
    assert.equal(await pending, null);
    assert.deepEqual(requests, ['babycam/config']);
    assert.deepEqual(opened, []);
});

const nativeIce = [{ urls: 'stun:ha.test' }];
const proxyIce = [{ urls: 'stun:proxy.test' }];

function signaling(config, globals = {}) {
    const requests = [];
    const sockets = [];
    const { Session, hass } = dashboard({
        URL,
        setTimeout: (...args) => setTimeout(...args).unref(),
        ...globals,
        WebSocket: class extends EventTarget {
            static OPEN = 1;
            constructor(url) {
                super();
                sockets.push(new URL(url));
                queueMicrotask(() => {
                    this.readyState = 1;
                    this.dispatchEvent(new Event('open'));
                });
            }
            close() { this.readyState = 3; }
        },
        RTCPeerConnection: class {
            constructor({ iceServers }) { this.iceServers = iceServers; }
            addTransceiver() {}
            createDataChannel(label) { this.dataChannel = label; }
            async createOffer() { return { type: 'offer', sdp: 'local-sdp' }; }
            async setLocalDescription() {}
            async setRemoteDescription(answer) { this.remoteDescription = structuredClone(answer); }
            async addIceCandidate(candidate) { this.candidate = structuredClone(candidate); }
            close() {}
        },
    });
    hass.hassUrl = path => 'https://ha.test' + path;
    hass.callWS = async message => {
        requests.push(structuredClone(message));
        if (message.type === 'babycam/config') return config;
        if (message.type === 'camera/webrtc/get_client_config') {
            return { configuration: { iceServers: nativeIce }, dataChannel: 'camera-controls' };
        }
        if (message.type === 'auth/sign_path') return { path: message.path + '?authSig=test' };
    };
    function session(options = {}) {
        const card = { entity: 'camera.front', video: true, stream: 'front hd', url_type: 'webrtc-babycam', ...options };
        return new Session(Session.key(card), hass, card);
    }
    return { hass, session, requests, sockets };
}

test('native video negotiates on the HA entity and exchanges candidates without a signed socket', async () => {
    const { hass, session, requests, sockets } = signaling({ video_source: 'hass' });
    const camera = session();
    let receive, subscription;
    let unsubscribed = false;
    hass.connection.subscribeMessage = async (handler, message, options) => {
        receive = handler;
        subscription = structuredClone({ message, options });
        return () => { unsubscribed = true; };
    };
    const { peerConnection: peer } = await camera.startCall();
    assert.deepEqual(peer.iceServers, nativeIce);
    assert.equal(peer.dataChannel, 'camera-controls');
    await peer.onnegotiationneeded();
    assert.deepEqual(subscription, {
        message: { type: 'camera/webrtc/offer', entity_id: 'camera.front', offer: 'local-sdp' },
        options: { resubscribe: false },
    });
    const local = { candidate: 'local', sdpMid: '0' };
    peer.onicecandidate({ candidate: local });
    assert.deepEqual(requests, [
        { type: 'babycam/config' },
        { type: 'camera/webrtc/get_client_config', entity_id: 'camera.front' },
    ]);
    receive({ type: 'session', session_id: 'test-session' });
    assert.deepEqual(requests.at(-1), {
        type: 'camera/webrtc/candidate', entity_id: 'camera.front', session_id: 'test-session', candidate: local,
    });
    receive({ type: 'candidate', candidate: { candidate: 'remote' } });
    assert.equal(peer.candidate, undefined);
    receive({ type: 'answer', answer: 'remote-sdp' });
    await new Promise(setImmediate);
    assert.deepEqual(peer.remoteDescription, { type: 'answer', sdp: 'remote-sdp' });
    assert.deepEqual(peer.candidate, { candidate: 'remote', sdpMid: '0' });
    await camera.terminate();
    assert.equal(unsubscribed, true);
    assert.deepEqual(sockets, []);
});

test('a rejected native offer reports the camera error and waits for the watchdog', async () => {
    const { hass, session } = signaling({ video_source: 'hass' });
    const camera = session();
    let restarts = 0;
    camera.restartCall = () => { restarts++; };
    hass.connection.subscribeMessage = async () => { throw new Error('Camera unavailable'); };
    const call = await camera.startCall();
    await call.peerConnection.onnegotiationneeded();
    assert.equal(camera.status, 'error');
    assert.match(camera.lastError, /Camera unavailable/);
    assert.equal(call.signalingChannel.isOpen, false);
    assert.equal(restarts, 0);
    await camera.terminate();
});

test('an explicit HA card bypasses the external go2rtc default on the same dashboard', async () => {
    const { session, requests, sockets } = signaling({ video_source: 'go2rtc', ice_servers: proxyIce });
    const native = session({ url_type: 'hass', ice_servers: [] });
    const proxy = session();
    const nativeCall = await native.startCall();
    assert.deepEqual(nativeCall.peerConnection.iceServers, []);
    assert.deepEqual(requests, [{ type: 'camera/webrtc/get_client_config', entity_id: 'camera.front' }]);
    const proxyCall = await proxy.startCall();
    assert.deepEqual(proxyCall.peerConnection.iceServers, proxyIce);
    assert.equal(proxyCall.peerConnection.dataChannel, undefined);
    assert.deepEqual(requests.slice(1), [
        { type: 'babycam/config' },
        { type: 'auth/sign_path', path: '/api/babycam/ws' },
    ]);
    assert.equal(sockets.length, 1);
    assert.equal(sockets[0].origin, 'wss://ha.test');
    assert.equal(sockets[0].pathname, '/api/babycam/ws');
    assert.equal(sockets[0].searchParams.get('authSig'), 'test');
    assert.equal(sockets[0].searchParams.get('entity'), 'front hd');
    await Promise.all([native.terminate(), proxy.terminate()]);
});

test('an older integration advertising only ICE servers still proxies the named stream', async () => {
    const { session, sockets } = signaling({ ice_servers: proxyIce });
    const proxy = session();
    const call = await proxy.startCall();
    assert.deepEqual(call.peerConnection.iceServers, proxyIce);
    assert.equal(sockets[0].searchParams.get('entity'), 'front hd');
    await proxy.terminate();
});

test('a new call on the same panel picks up a change from Frigate to Home Assistant', async () => {
    const { session, sockets, requests, hass } = signaling({ video_source: 'go2rtc' });
    const camera = session();
    const first = await camera.startCall();
    assert.equal(first.signalingChannel.isOpen, true);
    camera.endCallFast(first);
    const original = hass.callWS;
    hass.callWS = msg => msg.type === 'babycam/config' ? { video_source: 'hass' } : original(msg);
    const next = await camera.startCall();
    assert.deepEqual(next.peerConnection.iceServers, nativeIce);
    assert.equal(requests.at(-1).type, 'camera/webrtc/get_client_config');
    assert.equal(sockets.length, 1);
    await camera.terminate();
});

test('a failed first connection waits for the watchdog instead of immediately retrying', async () => {
    const { session } = signaling({ video_source: 'hass' });
    const camera = session();
    let restarts = 0;
    camera.restartCall = () => { restarts++; };
    const call = await camera.startCall();
    const peer = call.peerConnection;
    peer.connectionState = 'failed';
    peer.onconnectionstatechange();
    assert.equal(restarts, 0);
    peer.connectionState = 'connected';
    peer.onconnectionstatechange();
    peer.connectionState = 'failed';
    peer.onconnectionstatechange();
    assert.equal(restarts, 1);
    await camera.terminate();
});

test('direct go2rtc URLs preserve paths, encryption and explicit stream names', async () => {
    for (const [url, expected] of [
        ['ws://local:1984', 'ws://local:1984/api/ws?src=front+hd'],
        ['wss://local/video/', 'wss://local/video/api/ws?src=front+hd'],
        ['https://local/api/ws?src=porch%2B1', 'wss://local/api/ws?src=porch%2B1'],
        ['http://local:1984/?token=test', 'ws://local:1984/api/ws?token=test&src=front+hd'],
    ]) {
        const { session, sockets, requests } = signaling();
        const camera = session({ url_type: 'go2rtc', url });
        await camera.startCall();
        assert.equal(sockets[0].href, expected);
        assert.deepEqual(requests, []);
        await camera.terminate();
    }
});

function timedProxy() {
    let now = 1e12;
    class Clock extends Date { static now() { return now; } }
    return {
        ...signaling({ video_source: 'go2rtc' }, { Date: Clock }),
        advance(ms) { now += ms; },
    };
}

test('repeated startup failures spare the server while monitoring and manual recovery continue', async () => {
    for (const background of [false, true]) {
        const { session, hass, advance } = timedProxy();
        const camera = session({ audio: true, background, background_mute_policy: 'keep' });
        camera.state.cards.add({ config: { image_interval: 0 }, isVisibleInViewport: !background });
        let beats = 0;
        let snapshots = 0;
        const attempts = [];
        const online = hass.callWS;
        hass.callWS = async () => { attempts.push(beats); throw new Error('offline'); };
        camera.fetchImage = async () => { snapshots++; };
        camera.eventTarget.addEventListener('heartbeat', () => beats++);

        for (let i = 0; i < 60; i++) {
            await camera.play(camera.watchdogTimeoutId);
            advance(1000);
        }
        assert.equal(beats, 60);
        assert.deepEqual(attempts.slice(0, 4), [0, 1, 4, 7]);
        assert.equal(attempts.length, 21);
        assert.equal(snapshots, 0);
        assert.equal(camera.state.calls.size, 0);
        assert.equal(camera.audioOnlyFailures, background ? 2 : 0);

        hass.callWS = online;
        camera.kick();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(camera.activeCall.signalingChannel.isOpen, true);
        await camera.terminate();
    }
});

test('losing the socket before or during an offer cannot bypass the startup retry limit', async () => {
    const { session, sockets, advance } = timedProxy();
    const camera = session();
    let restarts = 0;
    camera.restartCall = () => restarts++;

    for (const beforeOffer of [true, false]) {
        await camera.play(camera.watchdogTimeoutId);
        const { peerConnection: peer, signalingChannel: channel } = camera.activeCall;
        if (beforeOffer) channel.close();
        else peer.setLocalDescription = async () => channel.close();
        await peer.onnegotiationneeded();
        assert.equal(restarts, 0);
        assert.equal(camera.activeCall, null);
        advance(1000);
    }
    await camera.play(camera.watchdogTimeoutId);
    assert.equal(sockets.length, 2);
    advance(2000);
    await camera.play(camera.watchdogTimeoutId);
    const call = camera.activeCall;
    call.peerConnection.connectionState = 'connected';
    call.peerConnection.onconnectionstatechange();
    call.signalingChannel.close();
    await call.peerConnection.onnegotiationneeded();
    assert.equal(restarts, 1);
    await camera.terminate();
});
