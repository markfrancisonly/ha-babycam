# WebRTC Babycam

WebRTC Babycam is a Home Assistant dashboard card and integration for
continuous camera monitoring. It uses WebRTC for low-latency video and audio.

## Why continuous monitoring needs different playback behavior

A quiet room and a frozen video can look identical. When you use a camera
as a baby monitor, you need to know whether the picture is still updating.
If the connection drops, the feed should recover without a page reload.

**Playback and pause.** By default, an HTML `<video>` element waits for the
viewer or the page to start playback. The browser also honors a pause until
the viewer or the page resumes playback. Babycam starts live video automatically,
hides the native controls, and resumes unexpected pauses. With the default
settings, a stray tap won't stop the feed.

**Connection loss.** A browser can report that a WebRTC connection failed,
but the page has to decide when to reconnect. Babycam checks for new video
frames or incoming audio packets. The pulsing dot shows recent playback
activity. If playback stalls, the dot fades and the card keeps trying to
reconnect while monitoring is active. It requests fresh camera snapshots
while waiting for video, if the camera provides them.

**Sound on startup.** Browsers often allow muted video to start automatically
but require a tap or click before playing sound. Babycam starts muted by
default. Set `muted: false` to request sound on startup. If the browser
blocks it, video starts muted and you can tap the volume icon to unmute.

**Background audio.** Enable [background mode](#background-mode--the-dock)
to keep listening when the card is offscreen. The browser or operating system
can still suspend playback when you switch apps or lock the screen.

## Features

- Video, audio, or both, with optional two-way talk
- Snapshot tiles and live fullscreen popups
- Pan, tilt, and zoom controls and Home Assistant service shortcuts
- Frame rate and bandwidth statistics (`Shift+S`) and a debug log (`Shift+D`)

## Installation

### HACS

1. In HACS, add `https://github.com/markfrancisonly/ha-babycam` as a custom
   **Integration** repository, then install **WebRTC Babycam**.
2. Restart Home Assistant.
3. Add **Babycam** under Settings → Devices & services → Add integration. Enter
   a go2rtc websocket base address reachable from Home Assistant, such as
   `ws://go2rtc-host:1984` (do not add
   `/api/ws`).

For a manual install, copy `custom_components/babycam` to
`config/custom_components/babycam`, restart Home Assistant, and complete step 3.

The integration bundles the card: it serves `webrtc-babycam.js` itself and
registers it as a dashboard resource automatically. The card is served with
`Cache-Control: no-cache` and validators, so a plain dashboard reload always
picks up an updated card (a cheap 304 when nothing changed) — no version
query, no Home Assistant restart, no `www` copy, and no manual resource
entry.

### Upgrading from the frontend-only card

Remove the old `/local/webrtc-babycam.js` dashboard resource after installing
the integration, and remove any separately copied `www/webrtc-babycam.js` file.
Keeping both resources can load two versions of the card. Existing card YAML
continues to work; when using the default `url_type: webrtc-babycam`, remove the
per-card `url` because the integration now owns the go2rtc server address.

If your dashboards are in **YAML mode**, resources are user-managed — add it
yourself (the integration logs the exact line at startup):

```yaml
resources:
  - url: /babycam/webrtc-babycam.js
    type: module
```

To confirm which version is actually running, check the browser console
banner, or enable the debug overlay (`Shift+D` or `?debug`) on any card: the
first log line shows the loaded version.
 
## Configuration

| **Name** | **Type** | **Default** | **Supported Options** | **Description** |
|----------|----------|-------------|----------------------|----------------|
| **entity** | `string` | **Required** | Camera entity ID (or go2rtc stream name) | The camera's identity: name, snapshots (`entity_picture`), more-info — and, unless `stream` is set, also the stream passed to go2rtc. |
| **stream** | `string` | (optional) | Any go2rtc stream name | Play this go2rtc stream instead of `entity` — e.g. a lower-resolution transcode for tablets — while `entity` keeps supplying the identity and snapshots. Ignored by `url_type: hass` (the native path streams the entity itself). |
| **url** | `string` | (optional) | Any valid HTTP(s) or WebSocket URL | Not used by the default integration proxy. Required only for direct `go2rtc`, `webrtc-camera`, `whep`, or `rtsptoweb` transports. |
| **url_type** | `string` | `"webrtc-babycam"` | `"webrtc-babycam"`, `"hass"`, `"go2rtc"`, `"webrtc-camera"`, `"whep"`, `"rtsptoweb"` | Determines which signaling approach/class is used. |
| **video** | `boolean` | `true` | `true`, `false` | Enable (receive) video track. If `false`, video is disabled (audio-only or still images). |
| **audio** | `boolean` | `true` | `true`, `false` | Enable (receive) audio track. If `false`, audio is disabled entirely. |
| **start** | `string` | `live` | `live`, `image` | `image` starts with snapshots and keeps a separate session from live cards. A tap refreshes the snapshot by default. Use `go_live` or `toggle_live` to start playback in the tile. Only `start: image` cards can switch back to snapshots. |
| **muted** | `boolean` | `true` | `true`, `false` | Mute the player element on load. If `false`, the player attempts to play with audio enabled, but browsers often require user interaction to unmute. |
| **microphone** | `boolean` | `false` | `true`, `false` | Enable *two-way audio* from the user’s microphone to the camera feed if the browser permits. |
| **background** | `boolean` | `false` | `true`, `false` | Keep audio playing while the card is offscreen when the browser allows it. |
| **fit** | `string` | `both` | `both`, `width`, `height` | Fullscreen-overlay framing. Media always keeps its own aspect ratio, centered; `fit` picks the axis it must fill — `both` letterboxes (contain), `width`/`height` fill that axis and crop the other symmetrically from the center. `babycam.open` accepts the same key per call. |
| **fullscreen** | `string` | (optional)  | `"video"`, `null` | `"video"` opens a live overlay while a snapshot tile stays on snapshots. Omit it to keep the tile's current mode in fullscreen. |
| **debug** | `boolean` | `false` | `true`, `false` | Enables verbose logging. Shows a translucent debug panel capturing debug/tracing messages. |
| **stats** | `boolean` | `false` | `true`, `false` | Enables measurement and display of streaming stats (e.g., framerate, bandwidth). |
| **allow_background** | `boolean` | `false` | `true`, `false` | If `true`, allows toggling the “pin” icon to enable background mode. |
| **background_muted_grace** | `number` | `60000` | Milliseconds | How long a hidden background stream may stay autoplay-muted before it is parked (stopped, resumable from the dock). |
| **background_mute_policy** | `string` | `"park"` | `"park"`, `"keep"` | `"keep"` preserves the old behavior of streaming muted audio forever while hidden. |
| **background_video** | `string` | `"shed"` | `"shed"`, `"keep"` | `"shed"` renegotiates background calls audio-only while no card is visible (video restored on return); auto-falls back to `"keep"` if the source rejects audio-only offers. |
| **background_timeout** | `number` | `0` | Minutes (`0` = off) | Optional TTL: parks a background stream this long after the last user interaction (never silently — the dock shows it as paused and one tap resumes). |
| **dock** | `boolean` | `true` | `true`, `false` | `false` hides this camera from the minimized background dock (e.g. kiosk setups). |
| **allow_mute** | `boolean` | `true` | `true`, `false` | If `false`, prevents toggling the mute/unmute icon in the UI. |
| **allow_pause** | `boolean` | `false` | `true`, `false` | If `true`, allows pausing/resuming the stream with a pause icon. |
| **allow_microphone** | `boolean` | `false` | `true`, `false` | If `true`, the user can turn on/off the microphone during the session for two-way audio. |
| **fps** | `number` | (optional) | Any numeric FPS value | A numeric hint for frames per second (FPS) used to estimate "render quality" in stats. If `null`, auto-detects FPS. |
| **ice_servers** | `array` | (optional) | Array of `RTCIceServer` objects, or `[]` | Replaces the built-in Google STUN default. Use `[]` on LAN-only setups (host candidates suffice; nothing contacts Google), or supply your own STUN/TURN servers for remote access. |
| **image_url** | `string` | (optional)  | Any valid image URL | Custom URL for still snapshots when video is not playing. |
| **image_entity** | `string` | (optional)  | Any entity with an `entity_picture` (camera, image, ...) | Fetch still snapshots from this entity instead of `entity`. Poster priority: `image_entity` → `entity` → `image_url`. |
| **actions** | `object` | (optional) | Per-context gesture map | Configurable gestures: `actions.<context>.<gesture>` where context ∈ `image` \| `live` \| `fullscreen` and gesture ∈ `tap` \| `double_tap` \| `hold` (+ `swipe`, any direction, fullscreen only). Verbs: `fetch_image`, `go_live`, `go_image`, `toggle_live`, `fullscreen`, `toggle_fullscreen`, `fullscreen_live`, `close`, `toggle_mute`, `controls`, `more_info`, `none`, or a standard HA action object (`{action: perform-action \| navigate \| url \| more-info, ...}`). Defaults — image/paused: tap `fetch_image`, double_tap `fullscreen`, hold `fullscreen`; live: tap `toggle_live`, double_tap `fullscreen`, hold `toggle_mute`; fullscreen: tap/double_tap/swipe `close`. Taps pay a ~280 ms disambiguation delay only in contexts where a double_tap is configured. |
| **image_interval** | `number` | `3000` (default) | Any numeric value in milliseconds | Interval (in ms) for fetching a new still image when video is not playing. |
| **image_expiry** | `number` | `15000` (default) | Any numeric value in milliseconds | Time (in ms) before an image is considered expired or blurred. |
| **ptz** | `object` | (optional)  | PTZ service call object | Specifies *Pan/Tilt/Zoom* service calls. Example: `{ service: 'camera.ptz', data_up: {...} }`. |
| **style** | `string` | (optional)  | CSS string | Custom CSS block injected into the card’s Shadow DOM (e.g., for styling icons or layout). |
| **shortcuts** | `object` | (optional)  | Service shortcut object or array | Object/array of shortcut buttons that run HA services when clicked. Example: `{ services: [ { icon: 'mdi:lightbulb', service: 'light.turn_on' } ] }`. |


### Usage

Create a card in Lovelace:

```yaml
type: custom:webrtc-babycam
entity: camera.living_room
audio: true
video: true
muted: false
microphone: false
allow_background: true
```


### Gesture actions

Gestures are configurable per **context** — what the card is currently showing:

- `image` — natively snapshot mode (still connecting, or video/audio disabled)
- `live` — WebRTC streaming
- `paused` — viewer tapped a live card into image mode (`toggle_live`/`go_image`)
- `fullscreen` — the card's full-viewport overlay (the fullscreen verbs never
  use the browser Fullscreen API: the top layer ignores page-level effects
  like screen-correction filters, mobile engines fight it, and it needs user
  activation the tap timers don't have — use the browser's own fullscreen
  mode, e.g. F11, when the monitor is wanted)

Gestures: `tap`, `double_tap`, `hold` everywhere, plus `swipe` (any direction)
in fullscreen only (embedded swipes would fight dashboard scrolling).

Verbs: `fetch_image`, `go_live`, `go_image`, `toggle_live`, `fullscreen`,
`toggle_fullscreen`, `fullscreen_live`, `close`, `toggle_mute`, `controls`,
`more_info`, `none`, or a standard HA action object
(`{action: perform-action | navigate | url | more-info, ...}`).

`fullscreen` opens fullscreen in the card's *current* mode (a parked snapshot
card fullscreens the refreshing still). `fullscreen_live` always shows live
video in fullscreen, just like `fullscreen: "video"`. Both keep the tile in
its original mode and use its latest snapshot while video starts.

Defaults:

```yaml
actions:
  image:      { tap: fetch_image, double_tap: fullscreen, hold: fullscreen }
  live:       { tap: toggle_live, double_tap: fullscreen, hold: toggle_mute }
  paused:     { tap: fetch_image, double_tap: fullscreen, hold: fullscreen }
  fullscreen: { tap: close, double_tap: close, hold: none, swipe: close }
```

By default, a tap refreshes a snapshot. On live video, a tap switches back to
snapshots **only on `start: image` cards**. Double-tap to open fullscreen,
then tap or swipe to close it.

Notes: taps pay a ~280 ms disambiguation delay only in contexts where the
`tap` and `double_tap` verbs differ (same-verb taps dispatch instantly);
gestures stand down while native
video controls are visible; `toggle_live` is session-scoped (cards sharing a
stream pause and resume together) and keeps the snapshot loop polling while
paused.

### Babycam custom integration (fullscreen overlay + go2rtc proxy)

The repo ships `custom_components/babycam` (successor to the local AlexxIT
`webrtc` fork; domain `babycam`, API paths `/api/babycam/*` so it coexists
with that integration and HA's built-in go2rtc):

- **Signaling proxy** — the card's default `url_type: webrtc-babycam` signs
  and connects through `/api/babycam/ws`, which proxies to the go2rtc server
  configured in the integration's config entry (a `ws(s)://` URL).
- **`babycam.open` / `babycam.close` services** — open/close a **fullscreen
  overlay on every connected browser** (true 100% viewport, above all app
  chrome). All service fields are forwarded verbatim as the card config —
  `entity`, `stream`, `actions`, etc. The overlay ignores
  `aspect_ratio` (tile presentation) and frames media at its own ratio,
  centered; `fit: both | width | height` (default `both`) picks the axis the
  media must fill — `both` letterboxes, `width`/`height` fill that axis and
  crop the other symmetrically from the center. Repeating the same
  `babycam.open` while its overlay is still open keeps the video playing.
  A changed configuration replaces the overlay. A browser that dismissed
  it will open it again on the next broadcast. Non-admin browsers receive
  events via the integration's
  `babycam/subscribe` websocket command (arbitrary bus-event subscriptions
  are admin-only in HA).

```yaml
# e.g. a doorbell automation
- action: babycam.open
  data:
    entity: camera.doorbell           # identity + instant poster
    stream: camera.doorbell_sub       # lighter stream to actually play
- delay: 15
- action: babycam.close
```

### Local fullscreen from any dashboard card

To open the overlay **on this browser only** (unlike the broadcast service),
use `fire-dom-event` from any card — no browser_mod required:

```yaml
type: picture-entity
entity: camera.front_yard
tap_action:
  action: fire-dom-event
  babycam:
    entity: camera.front_yard
```

`babycam: close` (or `babycam: {action: close}`) closes it. Inside the
overlay, the card's `fullscreen` gesture context applies — tap or swipe
closes by default.

### PTZ & Shortcuts (Optional)

```yaml
ptz:
  service: rest_command.move_camera
  data_right: {cmd: "right"}
  data_left: {cmd: "left"}

shortcuts:
  - name: Turn on light
    icon: mdi:lightbulb
    service: light.turn_on
    service_data:
      entity_id: light.porch
```

## Background mode & the dock

Pinning a card (the pin step in the volume-icon cycle) keeps its audio streaming when the
card leaves the screen. While a background stream is active and its card is not visible, a
small **dock** pill appears bottom-center on the dashboard. Tapping it lists each background
camera with its live state and two actions: **return** (navigate back to the camera's view)
and **close** (stop the background stream, with a 5-second UNDO). If background audio was
blocked by the browser's autoplay policy, the row says so — tapping it is the unmute gesture.
After a reload, pinned cameras show as *suspended* chips; one tap reopens them.

Babycam coordinates background sessions across tabs and normally switches
to audio only when the card is hidden. If the browser suspends the page,
playback can stop. Check the dock when you return and tap a suspended
camera to resume it. See [Background mode](docs/background-mode.md) for details.

## Keyboard Shortcuts

-  **Shift+T**: Toggle global mute
-  **Shift+D**: Toggle debug output
-  **Shift+S**: Toggle stats panel 

Shortcuts are ignored while typing in input fields.
 
