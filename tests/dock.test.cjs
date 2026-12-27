const assert = require('node:assert/strict');
const { test } = require('node:test');
const { dashboard } = require('./dashboard.cjs');

test('only background heartbeats refresh the dock and maintain the lease', () => {
    const { Session, BackgroundManager, hass } = dashboard();
    const manager = BackgroundManager.getInstance();
    const session = new Session('test', hass, { entity: 'camera.test' });
    session.state.cards.add({ config: {} });
    manager.adoptSession(session);
    let refreshes = 0;
    manager.refreshDockThrottled = () => refreshes++;
    session.eventTarget.dispatchEvent(new Event('heartbeat'));
    assert.equal(refreshes, 0);

    manager.registry.test = { enabled: true };
    session.eventTarget.dispatchEvent(new Event('heartbeat'));
    assert.equal(refreshes, 1);
    assert.equal(manager.registry.test.heldBy, manager.tabId);
});

test('dock preserves its controls on unchanged ticks and redraws status and undo', () => {
    const { Dock, BackgroundManager } = dashboard();
    const manager = BackgroundManager.getInstance();
    const dock = new Dock();
    const updates = [];
    const panel = { set innerHTML(html) { updates.push(html); } };
    dock.rendered = true;
    dock.toggleAttribute = () => {};
    dock.hasAttribute = () => true;
    dock.shadowRoot = { querySelector: s => s === '.panel' ? panel : { setAttribute() {} } };
    manager.registry.test = { enabled: true, friendlyName: 'Front & side' };
    dock.refresh();
    assert.match(updates[0], /Front &amp; side/);
    assert.match(updates[0], /state="suspended"/);
    for (let i = 0; i < 60; i++) dock.refresh();
    assert.equal(updates.length, 1);

    manager.registry.test.lastAliveAt = Date.now();
    dock.refresh();
    assert.match(updates[1], /state="elsewhere"/);
    dock.undo = { key: 'test', name: 'Front & side' };
    dock.refresh();
    assert.match(updates[2], /data-action="undo"/);
    dock.undo = null;
    dock.refresh();
    assert.equal(updates[3], updates[1]);
});
