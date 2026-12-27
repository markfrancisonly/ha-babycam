# WebRTC Babycam

Babycam is a Home Assistant integration and dashboard card for watching and
listening to cameras. It works with Home Assistant’s built-in WebRTC,
Frigate’s built-in go2rtc server, or a separate go2rtc server.

Babycam was built to provide an unstoppable audio/video stream for use
as a baby monitor.

At the time of conception, other implementations lacked a robust
connection retry loop. On failure, the camera would permanently stop
streaming. Not appropriate for a babycam.

A quiet room can look exactly like a frozen picture. Babycam shows when
the stream is active, makes stale pictures easy to spot and keeps trying
to reconnect while you’re monitoring.

**Get started** · [Set up Babycam](#set-up-babycam) ·
[Add your first camera](#add-your-first-camera) ·
[How monitoring works](#how-monitoring-works)

| I want to… | Start here |
| --- | --- |
| Watch several cameras without playing every stream | [Snapshot grid with one-tap live video](#open-a-live-camera-from-a-snapshot-grid) |
| Listen without video or speak through a camera | [Audio and two-way talk](#listen-and-talk) |
| Keep listening while moving between views | [Background mode and the dock](#background-mode-and-the-dock) |
| Show a doorbell camera on one screen or all screens | [Fullscreen popups](#show-a-doorbell-popup) |
| Move a camera or turn on a light | [PTZ and shortcuts](#control-a-camera-and-a-light) |
| Change taps, holds or swipes | [Custom gestures](#change-what-a-tap-does) |
| Check settings or diagnose a problem | [Card options](#card-options) · [Troubleshooting](#troubleshooting) |

<!-- ha-marketplace:exclude-start -->

## Installation

### Home Assistant Marketplace

[![Open WebRTC Babycam in Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=markfrancisonly&repository=ha-babycam&category=integration)

1. Open the button above as a Home Assistant administrator. The Marketplace
   button requires Home Assistant 2026.11 or later.
2. Connect GitHub if prompted, then add **markfrancisonly/ha-babycam** as a
   custom **Integration** repository and select **Install**.
3. Restart Home Assistant if prompted, then [set up Babycam](#set-up-babycam).

You can also use **Settings → Marketplace → Add from link** and paste
`https://github.com/markfrancisonly/ha-babycam`.

<details>
<summary>HACS or manual installation</summary>

Choose one installation method. Babycam supports Home Assistant 2026.7 or later.

- **HACS** — Open **Custom repositories**, add
  `https://github.com/markfrancisonly/ha-babycam` as an **Integration**,
  then download **WebRTC Babycam**.
- **Manual** — Copy the `custom_components/babycam` directory from this
  repository into `config/custom_components/`.

Restart Home Assistant, then continue with setup.

</details>

<!-- ha-marketplace:exclude-end -->

## Set up Babycam

If setup didn’t open after installation, go to **Settings → Devices &
services → Add integration** and select **Babycam**. Confirm setup.
New installations use Home Assistant’s built-in WebRTC. No server address
is required. Existing installations keep their video source.

### Home Assistant

Babycam selects the camera by its entity ID. WebRTC signaling uses the
browser’s existing authenticated WebSocket connection to Home Assistant.
No separate server address is required.

Home Assistant normally [sets up go2rtc automatically](https://www.home-assistant.io/integrations/go2rtc/)
on Home Assistant OS and Container when you use the default configuration.
Your camera needs to support [WebRTC through Home Assistant](https://www.home-assistant.io/integrations/web_rtc/).
A camera can play in Home Assistant using HLS alone. If Home Assistant
only offers HLS for that camera, Babycam can still show snapshots, but
live video needs a WebRTC provider or a separate go2rtc connection.

### Frigate or another go2rtc server

Babycam uses go2rtc as its WebRTC signaling server. Home Assistant
authenticates the user and relays signaling between the browser and go2rtc
to establish each live stream. Frigate includes go2rtc. The card’s `stream`
option selects a named feed, such as a lower-resolution stream for a wall
tablet.

Open **Settings → Devices & services → Babycam**. In Babycam settings,
open **Live video source** and select **Frigate or another go2rtc server**.
Enter the address Home Assistant uses to reach go2rtc. Leave off `/api/ws`
and the camera name. Save the address once.

| Where Frigate or go2rtc runs | Address to try |
| --- | --- |
| Same computer, shared Docker network | `ws://frigate:1984` if the service is called `frigate` and go2rtc listens on that port. |
| Standard Frigate app in Home Assistant | `ws://ccab4aaf-frigate:5000/live/webrtc`. Other app variants have [different hostnames](https://docs.frigate.video/integrations/home-assistant/). |
| Another computer, through a secure reverse proxy | For example, `wss://cctv.example.com/live/webrtc` for Frigate. Replace the hostname and use the path your proxy forwards. |

Frigate provides the `/live/webrtc` path. A standalone go2rtc server
may use a different path. Keep the [go2rtc control port](https://github.com/AlexxIT/go2rtc#security)
private. Its default settings can allow anyone who can reach it to view
your cameras.

Find your camera’s stream name under `go2rtc.streams` in Frigate or
`streams` in a standalone go2rtc configuration. Use that name on the card.

The server address tells Home Assistant where to request the stream.
Your browser receives the video over a separate connection. Frigate
normally uses port 8555 for direct connections. If you get snapshots
but no video, check the address Frigate gives your browser and the TCP
and UDP port mappings in the
[Frigate WebRTC guide](https://docs.frigate.video/configuration/live/#webrtc-extra-configuration).

**Already using Babycam with Frigate?** Your existing server and stream
names keep working. To mix both sources on a dashboard, keep Frigate
selected here and add `url_type: hass` to each card that should use
Home Assistant’s built-in WebRTC.

<details>
<summary>YAML resources, updates and migration from the standalone card</summary>

If you manage dashboard resources in YAML, copy the versioned URL from the
Babycam startup log into your existing `lovelace.resources` list. The
entry looks like this, with your own version in place of `VERSION`.

```yaml
lovelace:
  resources:
    - url: /babycam/webrtc-babycam.js?v=VERSION
      type: module
```

Remove the old `/local/webrtc-babycam.js` resource and any standalone
`www/webrtc-babycam.js` copy. Loading both can register the wrong version.
With the default connection, remove any per-card `url`.

Normally Home Assistant loads the bundled JavaScript at startup. After an
update, restart Home Assistant and reload the dashboard. For YAML resources,
update the versioned URL too. Press **Shift+D** to check the loaded version.

</details>

## Add your first camera

1. Reload your dashboard. Babycam registers the card automatically on
   dashboards managed through the UI.
2. In **Settings → Devices & services → Entities**, find your camera and
   copy its entity ID, such as `camera.porch`.
3. On your dashboard, choose **Edit → Add card → Manual**. Paste the
   example for your video source, replace the names and save.

**Home Assistant** uses the camera’s entity ID for both video and snapshots.

```yaml
type: custom:webrtc-babycam
entity: camera.porch
```

**Frigate or go2rtc** uses `entity` for the camera name and snapshots.
`stream` selects the live feed. You can omit it if your go2rtc stream name
matches the full entity ID, including `camera.`.

```yaml
type: custom:webrtc-babycam
entity: camera.porch
stream: porch
```

**For the rest of this guide**, examples include `stream` so you can see
where a go2rtc name belongs. With Home Assistant’s built-in WebRTC, omit
that line. Babycam always plays the camera named by `entity` in this mode.

Exit edit mode. Look for moving video and a pulsing red dot. Double-click
or double-tap the picture to fill the dashboard. Tap or swipe to close.
To check sound, move the mouse over the picture and click the speaker, or
press and hold the live picture on a touchscreen.

## How monitoring works

A browser normally waits for the page or viewer to start a video and
respects a pause until someone resumes it. A browser can report a lost
connection, but the page has to decide when to try again. Babycam is
designed for a screen you might leave running for hours.

- **Show when the feed is live.** Babycam checks for new video frames or
  incoming audio packets. The pulsing dot is red for video and white for
  audio alone. It fades when playback stalls. An old picture blurs so you
  can tell it’s stale.
- **Keep trying after a drop.** While monitoring is active, Babycam retries
  without a fixed limit. When video is unavailable, it requests a snapshot
  every three seconds by default if the camera provides one. A snapshot
  stays visible while the first video frame arrives.
- **Prevent accidental pauses.** A tap on a normal live card leaves it
  playing. Babycam hides the browser’s playback controls and resumes
  unexpected pauses. A tile set to start with snapshots can deliberately
  switch back to them.
- **Keep video going when sound is blocked.** Browsers often allow muted
  autoplay but require a click or tap for sound. Babycam starts muted.
  With `muted: false` it tries to start with sound and falls back to muted
  playback if necessary. **Check that you can hear the camera.** The dot
  can pulse while the speakers are muted.
- **Share the connection.** Matching live cards in the same dashboard can
  share a single stream. A snapshot tile uses a separate session so it
  can stay on stills while you watch the live camera in fullscreen.

**Hear when a camera drops.** Set `alarm: disconnect` on the card. After
about half a minute without live playback, Babycam plays a two-note call
every five seconds until the camera returns or you tap the page. It sounds
even if the camera is muted.

```yaml
type: custom:webrtc-babycam
entity: camera.nursery
alarm: disconnect
```

Tap the page once after it loads so the browser allows sound. The alarm
can’t play while the device is asleep or the browser is suspended. Test it
on the device you plan to use. Without the alarm, check the dot or the dock.

## Listen and talk

**Listen without video.** This card requests only the audio track and can
still show a snapshot. Set `audio: false` on a video card if you only want
the picture. To receive audio but start quietly, keep `audio` enabled and
use `muted: true`.

```yaml
type: custom:webrtc-babycam
entity: camera.porch
stream: porch
video: false
muted: false
```

**Talk through a camera.** Use a camera and stream that support two-way
audio. Open your dashboard over HTTPS so the browser can ask for microphone
permission. This card adds a microphone button.

```yaml
type: custom:webrtc-babycam
entity: camera.doorbell
stream: doorbell
allow_microphone: true
```

Move the pointer over the video, select the microphone and grant permission.
The stream reconnects to add your microphone. Select the microphone again
when you finish speaking. Babycam remembers that choice in this browser.
The speaker controls what you hear. Muting it leaves the microphone setting
alone.

## Open a live camera from a snapshot grid

Paste this as one **Manual** card. It uses Home Assistant's built-in grid.
Both cameras show refreshing stills until you click or tap one. Only the
selected camera opens live, and closing the overlay returns you to the grid.

```yaml
type: grid
columns: 2
square: false
cards:
  - type: custom:webrtc-babycam
    entity: camera.porch
    stream: porch
    aspect_ratio: "16 / 9"
    start: image
    actions:
      paused:
        tap: fullscreen_live
        double_tap: none
  - type: custom:webrtc-babycam
    entity: camera.garage
    stream: garage
    aspect_ratio: "16 / 9"
    start: image
    actions:
      paused:
        tap: fullscreen_live
        double_tap: none
```

`start: image` puts the tile in the **paused** gesture context. Its default
tap refreshes the snapshot. Here `fullscreen_live` opens video instead,
and `double_tap: none` makes the first tap immediate. Use `tap: go_live`
to play in the tile instead. A tap on that live tile returns to snapshots.

## Change what a tap does

A gesture can do different things on a snapshot, a live card and a
fullscreen popup. This example opens live video in fullscreen with one
click. Holding the live picture opens Home Assistant’s camera details.

```yaml
type: custom:webrtc-babycam
entity: camera.porch
stream: porch
actions:
  live:
    tap: fullscreen
    double_tap: none
    hold: more_info
```

The fullscreen view has its own gestures, so tapping or swiping still
closes it. To change a tile that starts with `start: image`, put its
actions under `paused` as in the grid above. The [card options](#card-options)
list all contexts and actions, including Home Assistant service calls.

## Background mode and the dock

To listen to a camera while checking another dashboard view, start with
a live card that lets you pin the audio.

```yaml
type: custom:webrtc-babycam
entity: camera.porch
stream: porch
allow_background: true
```

1. **Listen.** Move the mouse over the video and click the speaker. On a
   touchscreen, press and hold the live picture. Check that you hear audio.
2. **Pin.** Repeat the same action once. The speaker changes to a pin.
   Another press unpins and mutes the camera.
3. **Leave the view.** Open another Home Assistant view in the same tab.
   When the pinned camera is offscreen, a small dock appears at the bottom
   center. Select it to see your cameras. The dock hides in fullscreen.

| What you see in the dock | What to do |
| --- | --- |
| **Live audio** | Select the camera to return to its last dashboard view. |
| **Audio blocked** | Tap the row to let the browser play sound. |
| **Paused** | Tap to resume after a timeout or blocked autoplay. |
| **Connecting** or **Reconnecting** | Babycam is trying to connect. Open the camera view to check the picture. |
| **Playing in another tab** | Listen in the tab that already has the stream. |
| **Tap to open** | Open the saved camera to restart playback. |

To **stop listening** without leaving the current view, select **×** beside
the camera. This unpins it. You have five seconds to select **Undo**.

`allow_background: true` gives you the choice to pin. Add `background: true`
to start pinned by default. A choice already saved in this browser takes
precedence. On reload, Babycam tries to restore saved pins.

Hidden cameras normally switch to audio only to save bandwidth. A browser
or operating system can still suspend playback when you switch apps or lock
the screen. Test on the device you plan to use and check the dock when you
return. See [background mode details](docs/background-mode.md) for tab
coordination and recovery.

## Show a doorbell popup

### On every connected dashboard

Create a script in **Settings → Automations & scenes → Scripts**, open its
YAML editor and paste the whole script. Replace the camera and stream names,
save, then run the script to test it. Use it as the action in your doorbell
automation.

```yaml
alias: Show doorbell for 15 seconds
mode: restart
sequence:
  - action: babycam.open
    data:
      entity: camera.doorbell
      stream: doorbell
      fit: both
  - delay: "00:00:15"
  - action: babycam.close
```

`babycam.open` and `babycam.close` reach **every connected browser running
Babycam**, including non-admin dashboards. Anyone can dismiss the popup
locally. Ringing again restarts the script timer. A matching open popup
keeps playing, and a dismissed one opens again. Changing the camera or
options replaces the popup.

### On this browser only

For a Home Assistant picture card, paste this as a **Manual** card. Tapping
it opens Babycam on the same device. It requires no extra popup integration.

```yaml
type: picture-entity
entity: camera.porch
tap_action:
  action: fire-dom-event
  babycam:
    entity: camera.porch
    stream: porch
```

Tap or swipe the overlay to close it. A separate button can also send
`fire-dom-event` with `babycam: close`. Both kinds of popup fill the browser
viewport and leave browser or operating system controls alone.

## Control a camera and a light

This card adds pan, tilt and zoom (PTZ) controls on the right and a porch
light button in the upper left. You can omit either `ptz` or `shortcuts`
and use the other independently.

1. For movement, set up the camera with Home Assistant's
   [ONVIF integration](https://www.home-assistant.io/integrations/onvif/).
   In **Developer tools → Actions**, try `onvif.ptz` with your camera,
   **RelativeMove**, pan **LEFT**, distance **0.1** and speed **0.5**.
   The camera must support that move mode.
2. Paste this as a **Manual** card. Set `entity` and `stream` for playback.
   Replace each `entity_id` under `ptz` with the ONVIF camera you just tested.
   It can be different from the camera that supplies the picture.
3. Replace `light.porch` with your light. Save, move the pointer over the
   video and click an arrow once. Click the lightbulb to toggle the light.

```yaml
type: custom:webrtc-babycam
entity: camera.porch
stream: porch
ptz:
  service: onvif.ptz
  data_left:     {entity_id: camera.porch, pan: LEFT,      move_mode: RelativeMove, distance: 0.1, speed: 0.5}
  data_right:    {entity_id: camera.porch, pan: RIGHT,     move_mode: RelativeMove, distance: 0.1, speed: 0.5}
  data_up:       {entity_id: camera.porch, tilt: UP,       move_mode: RelativeMove, distance: 0.1, speed: 0.5}
  data_down:     {entity_id: camera.porch, tilt: DOWN,     move_mode: RelativeMove, distance: 0.1, speed: 0.5}
  data_zoom_in:  {entity_id: camera.porch, zoom: ZOOM_IN,  move_mode: RelativeMove, distance: 0.1, speed: 0.5}
  data_zoom_out: {entity_id: camera.porch, zoom: ZOOM_OUT, move_mode: RelativeMove, distance: 0.1, speed: 0.5}
shortcuts:
  - name: Toggle porch light
    icon: mdi:lightbulb
    service: light.toggle
    service_data:
      entity_id: light.porch
```

Each button sends its `data_*` fields to `ptz.service`. Holding an arrow
repeats the action. If the camera lacks optical zoom, remove both zoom lines.
To add a home button, supply `data_home` with the ONVIF camera ID,
`move_mode: GotoPreset` and a `preset` that exists on your camera.
The light button uses its own `service` and `service_data`.

## Integration settings

Go to **Settings → Devices & services → Babycam** and open the integration's
settings. These settings apply across dashboards.

- **Live video source** switches between Home Assistant and go2rtc.
  Babycam saves your go2rtc address if you switch away. Reload open
  dashboards after changing the source.
- Open **Network settings** to configure WebRTC in the browser
  for Frigate or another go2rtc server. Built-in WebRTC uses
  the ICE servers supplied by Home Assistant. A card’s `ice_servers`
  setting overrides either list.
- **Developer mode** loads JavaScript changes from disk on a dashboard
  reload. Leave it off for normal use.

### How the browser connects

**STUN** lets the browser discover its public IP address and port for a
direct connection. **TURN** relays audio and video when the browser can’t
connect directly. A relay can help when a camera works on the local network
but fails on a mobile or restricted network.

If you use a TURN service with go2rtc, open **Network settings → Add
a server**. Enter the addresses from your provider, one per line, and the
TURN username and password. For example, a TLS relay on port 443 might use
`turns:relay.example.com:443?transport=tcp`.

Saved TURN passwords stay out of the editor. Leave the password blank to
keep it for the same addresses and username. If either changes, re-enter
the password or select **Remove saved password**. Removing all servers
restores the default Google STUN server. Reload the dashboard after changes.
Browser clients receive the credentials they need to connect to the relay.

## Card options

Add these keys alongside `entity` in the card YAML. Each group shows the
default behavior when you omit a key.

<details>
<summary>Camera, stream and connection</summary>

| Key | Default | Use |
| --- | --- | --- |
| `entity` | Required | Camera entity ID, or a go2rtc stream name if you don't need Home Assistant snapshots or more-info. |
| `stream` | Value of `entity` | Pick another go2rtc stream, such as a lower-resolution feed. The native `hass` connection always streams the entity. |
| `url_type` | `webrtc-babycam` | Follow the video source chosen in Babycam. Set `hass` for built-in WebRTC on one card. Direct connections include `go2rtc`, `webrtc-camera`, `whep` and `rtsptoweb`. |
| `url` | Unset | Required for the four direct connections. Omit for `webrtc-babycam` and `hass`. |
| `ice_servers` | Video source | A list of WebRTC ICE servers for this card. Use `[]` to skip STUN and TURN where direct connections work. |

</details>

<details>
<summary>Playback, audio and two-way talk</summary>

| Key | Default | Use |
| --- | --- | --- |
| `start` | `live` | Set `image` for refreshing snapshots. Only these tiles can switch back to snapshots after going live. |
| `video` | `true` | Set `false` for audio only. Disable both tracks for still images only. |
| `audio` | `true` | Receive the camera's audio track. Set `false` if you never need sound. |
| `muted` | `true` | Start with the speaker muted. Set `false` to request sound. |
| `alarm` | `false` | Set `disconnect` to sound a repeating two-note call when this camera has been down for about half a minute. A tap or key silences it until the camera returns. |
| `allow_mute` | `true` | Allow the viewer to toggle sound. |
| `allow_pause` | `false` | Honor pauses made with native media controls when those controls are visible. |
| `allow_microphone` | `false` | Show a microphone control for two-way talk. The browser needs microphone permission and the camera stream must support talkback. |
| `microphone` | `false` | Request the microphone by default. A saved choice in the browser takes precedence. |

</details>

<details>
<summary>Snapshots, tile size and fullscreen</summary>

| Key | Default | Use |
| --- | --- | --- |
| `image_entity` | Unset | Look for a snapshot on this entity first, then on `entity`. |
| `image_url` | Unset | Fallback URL if neither entity has an image. |
| `image_interval` | `3000` ms | Time between snapshot requests while video isn't playing. Zero disables polling. |
| `image_expiry` | `15000` ms | Blur a snapshot when it gets this old. |
| `aspect_ratio` | Automatic | Set a tile shape such as `"16 / 9"`. The picture fills it with a centered crop. Overlays ignore this setting. |
| `fullscreen` | Current mode | Set `video` to make the `fullscreen` action open live video from a snapshot. Set `unmuted` to open live video with sound while the tile keeps its own `muted` setting. |
| `fit` | `both` | Show the whole picture in the overlay. Use `width` or `height` to fill that axis, allowing centered cropping. |
| `style` | Unset | CSS applied inside the card's shadow DOM. |

</details>

<details>
<summary>Gestures, camera controls and shortcuts</summary>

Under `actions`, choose a context and then a gesture. For example,
`actions.paused.tap` controls a single tap on a snapshot tile.
Any gestures you omit keep their defaults.

| Context | Tap | Double-tap | Hold | Swipe |
| --- | --- | --- | --- | --- |
| `paused` (snapshot tile) | `fetch_image` | `fullscreen` | `fullscreen` | — |
| `image` (connecting or still only) | `fetch_image` | `fullscreen` | `fullscreen` | — |
| `live` | `toggle_live` | `fullscreen` | `toggle_mute` | — |
| `fullscreen` | `close` | `close` | `none` | `close` |

Use `tap`, `double_tap`, `hold` and, in fullscreen only, `swipe`.
Distinct single and double actions add about 280 ms to a tap. Set
`double_tap: none` for an immediate single tap. Native video controls take
over gestures while visible.

- Switch views with `fetch_image`, `go_live`, `go_image` or `toggle_live`.
  Tiles sharing a snapshot session switch together.
- Use `fullscreen`, `fullscreen_live`, `toggle_fullscreen` or `close` for
  overlays. `fullscreen_live` always opens video.
- Other actions include `toggle_mute`, `controls`, `more_info` and `none`.
  A Home Assistant action mapping can also use `perform-action`,
  `navigate`, `url` or `more-info`.
- `ptz` accepts a service and per-button data. `shortcuts` accepts a list
  of service buttons. See the [complete example](#control-a-camera-and-a-light).

</details>

<details>
<summary>Background audio, timeouts and the dock</summary>

| Key | Default | Use |
| --- | --- | --- |
| `allow_background` | `false` | Add pinning to the speaker control. |
| `background` | `false` | Start pinned unless the browser has a saved preference. |
| `dock` | `true` | Set `false` to hide this camera from the dock. |
| `background_video` | `shed` | Switch to audio only when hidden. If the camera rejects it, Babycam falls back to keeping video. Set `keep` to retain video throughout. |
| `background_timeout` | `0` minutes | Pause after this many minutes without interaction. Zero disables the timeout. |
| `background_muted_grace` | `60000` ms | How long to wait before pausing a hidden stream when the browser blocks sound. |
| `background_mute_policy` | `park` | Pause after the grace period. Set `keep` to keep streaming muted audio. |

</details>

<details>
<summary>Diagnostics and keyboard shortcuts</summary>

| Key | Default | Use |
| --- | --- | --- |
| `debug` | `false` | Display the loaded version and playback log. |
| `stats` | `false` | Display frame rate and bandwidth. |
| `fps` | Automatic | Provide the expected frame rate for playback quality estimates. |

Press **Shift+D** for the debug log, **Shift+S** for statistics or
**Shift+T** to toggle global mute. These shortcuts are ignored while typing.

</details>

## Troubleshooting

Press **Shift+S** to check the frame rate and bandwidth, or **Shift+D**
to see the loaded card version and connection messages. **Shift+T**
toggles the sound for all Babycam cards on the page. On a wall panel
without a keyboard, set `stats: true` or `debug: true` on the card.

| Symptom | First check |
| --- | --- |
| Home Assistant says the custom element doesn't exist | Reload the dashboard and check that the Babycam integration is loaded. YAML dashboards need the module resource from the startup log. |
| Snapshots work but video never starts | Check **Live video source**. If Home Assistant only offers HLS, [configure Frigate or another go2rtc server](#frigate-or-another-go2rtc-server). With Frigate selected, check the `stream` name, server address and [WebRTC settings for port 8555](https://docs.frigate.video/configuration/live/#webrtc-extra-configuration). |
| Video works but a snapshot tile stays blank | Check the camera's `entity_picture` or supply `image_entity`. |
| The picture moves but there is no sound | Check the stream has an audio track, unmute the card and check the device volume and global mute. |
| Clicking a snapshot only updates the photo | Set `actions.paused.tap` to `fullscreen_live` as in the [camera grid](#open-a-live-camera-from-a-snapshot-grid). |
