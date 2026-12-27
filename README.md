# WebRTC Babycam

Watch a live camera on a Home Assistant dashboard, open a snapshot in fullscreen,
or keep listening while you move between views. Babycam includes a dashboard
card and an integration that connects it to go2rtc.

A quiet room and a frozen picture can look identical. Babycam checks for
fresh video frames or incoming audio packets. A pulsing dot shows recent
activity. If playback stalls, the dot fades and Babycam tries to reconnect.
A snapshot can keep the camera in view while video starts or recovers.

[First camera](#add-your-first-camera) · [Camera grid](#open-a-live-camera-from-a-snapshot-grid) ·
[Background audio](#background-mode-and-the-dock) · [Doorbell popup](#show-a-doorbell-popup) ·
[PTZ and shortcuts](#control-a-camera-and-a-light) · [Card options](#card-options)

<!-- ha-marketplace:exclude-start -->

## Installation

### Home Assistant Marketplace

[![Open WebRTC Babycam in Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=markfrancisonly&repository=ha-babycam&category=integration)

1. Open the button above as a Home Assistant administrator. The Marketplace
   button requires Home Assistant 2026.11 or later.
2. Connect GitHub if prompted, then add **markfrancisonly/ha-babycam** as a
   custom **Integration** repository and select **Install**.
3. Restart Home Assistant if prompted, then [connect go2rtc](#connect-go2rtc).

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

## Connect go2rtc

You need a running go2rtc server with a working camera stream. If you use
Frigate, you can use its built-in go2rtc server. Find the camera's stream
name in the `streams` section of your go2rtc configuration.

1. If setup didn't open after installation, go to **Settings → Devices &
   services → Add integration** and select **Babycam**.
2. Enter the WebSocket address that **Home Assistant** can reach, such as
   `wss://cameras.example.com`. For containers on the same host, an address
   such as `ws://frigate:1984` also works. Include any reverse proxy path
   prefix. Babycam adds `/api/ws` and the stream name.
3. Save and reload your dashboard. Babycam registers the card automatically
   on dashboards managed through the UI.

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

Open the dashboard in **Edit** mode, choose **Add card → Manual**, paste the
following YAML and replace the two camera names. Save and exit edit mode.

```yaml
type: custom:webrtc-babycam
entity: camera.porch
stream: porch
```

- `entity` is the Home Assistant camera ID. Babycam uses it for the name,
  snapshots and more-info dialog.
- `stream` is the exact name in go2rtc. If it matches the full entity ID
  (including `camera.`), you can omit the line.

You should see live video with a pulsing dot. Move the mouse over the
picture and click the speaker, or press and hold live video to toggle
sound. Double-click or double-tap to fill the dashboard. Tap the picture
or swipe to close.

### Why playback behaves this way

A browser normally waits for the page or viewer to start a video and
respects a pause until something resumes it. A failed WebRTC connection
also needs the page to initiate recovery. Babycam starts playback, hides
native playback controls and resumes unexpected pauses. A single tap on
a standard live card leaves monitoring running.

Browsers often allow muted autoplay but require a click or tap before they
play sound. Babycam starts muted. Add `muted: false` to request sound at
startup. If the browser blocks it, the video can still start muted.
**Check that you can hear the camera.** The dot indicates stream activity
even when your speakers are muted.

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

- **go2rtc connection** changes the WebSocket address used by Home Assistant.
- Open **STUN and TURN servers** if cameras work at home but fail on other
  networks. STUN helps establish a direct connection. TURN relays media when
  a direct connection fails. Start with the default STUN server. If you
  have a TURN service, select **Add a server**, enter the addresses supplied
  by your provider, one per line, then enter its username and password.
  For example, a TLS relay on port 443 might use
  `turns:relay.example.com:443?transport=tcp`.
- **Developer mode** loads JavaScript changes from disk on a dashboard
  reload. Leave it off for normal use.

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
| `url_type` | `webrtc-babycam` | Use the integration's signaling proxy. Other choices are `hass`, `go2rtc`, `webrtc-camera`, `whep` and `rtsptoweb`. |
| `url` | Unset | Required for the four direct connections. Omit for `webrtc-babycam` and `hass`. |
| `ice_servers` | Integration settings | A list of WebRTC ICE servers for this card. Use `[]` to skip STUN and TURN where direct connections work. |

</details>

<details>
<summary>Playback, audio and two-way talk</summary>

| Key | Default | Use |
| --- | --- | --- |
| `start` | `live` | Set `image` for refreshing snapshots. Only these tiles can switch back to snapshots after going live. |
| `video` | `true` | Set `false` for audio only. Disable both tracks for still images only. |
| `audio` | `true` | Receive the camera's audio track. Set `false` if you never need sound. |
| `muted` | `true` | Start with the speaker muted. Set `false` to request sound. |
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
| `fullscreen` | Current mode | Set `video` to make the `fullscreen` action open live video from a snapshot. |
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

| Symptom | First check |
| --- | --- |
| Home Assistant says the custom element doesn't exist | Reload the dashboard and check that the Babycam integration is loaded. YAML dashboards need the module resource from the startup log. |
| Snapshots work but video never starts | Verify the exact `stream` name in go2rtc and the server address in Babycam. Snapshots and video can come from different sources. |
| Video works but a snapshot tile stays blank | Check the camera's `entity_picture` or supply `image_entity`. |
| The picture moves but there is no sound | Check the stream has an audio track, unmute the card and check the device volume and global mute. |
| Clicking a snapshot only updates the photo | Set `actions.paused.tap` to `fullscreen_live` as in the [camera grid](#open-a-live-camera-from-a-snapshot-grid). |
