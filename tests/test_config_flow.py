"""Tests for Babycam setup, video sources and connection settings."""

from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from custom_components.babycam.config_flow import (
    FlowHandler,
    OptionsFlowHandler,
    normalize_server_url,
)


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("ws://go2rtc:1984", "ws://go2rtc:1984"),
        (" WSS://example.com:443/ ", "wss://example.com:443"),
        ("ws://[fd00::1]:1984/", "ws://[fd00::1]:1984"),
        ("ws://go2rtc:1984/proxy/", "ws://go2rtc:1984/proxy"),
        ("ws://go2rtc:1984/proxy/api/ws", "ws://go2rtc:1984/proxy"),
    ],
)
def test_normalize_server_url(value: str, expected: str) -> None:
    assert normalize_server_url(value) == expected


@pytest.mark.parametrize(
    "value",
    [
        "",
        "http://go2rtc:1984",
        "ws://",
        "ws://go2rtc:bad",
        "ws://go2rtc:70000",
        "ws://go2rtc:1984?src=camera.nursery",
    ],
)
def test_reject_invalid_server_url(value: str) -> None:
    assert normalize_server_url(value) is None


@pytest.mark.asyncio
async def test_setup_offers_home_assistant_without_a_url():
    flow = FlowHandler()
    flow._async_current_entries = Mock(return_value=[])
    picker = await flow.async_step_user()
    assert picker["data_schema"]({}) == {"video_source": "hass"}
    result = await flow.async_step_user({"video_source": "hass"})
    assert result["data"] == {"video_source": "hass"}


@pytest.mark.asyncio
async def test_external_setup_requires_a_valid_server():
    flow = FlowHandler()
    flow._async_current_entries = Mock(return_value=[])
    form = await flow.async_step_user({"video_source": "go2rtc"})
    assert form["step_id"] == "go2rtc"
    invalid = await flow.async_step_go2rtc({"url": "https://example.com"})
    assert invalid["errors"] == {"url": "invalid_url"}
    result = await flow.async_step_go2rtc({"url": "ws://frigate:1984/api/ws"})
    assert result["data"] == {"video_source": "go2rtc", "url": "ws://frigate:1984"}


@pytest.fixture
def flow():
    entry = SimpleNamespace(
        data={
            "url": "ws://frigate:1984",
            "ice_servers": [
                {"urls": "stun:local.example.com:3478"},
                {
                    "urls": [
                        "turn:relay.example.com",
                        "turns:relay.example.com:443?transport=tcp",
                    ],
                    "username": "viewer",
                    "credential": "saved-secret",
                    "credentialType": "password",
                },
            ],
        },
        options={"dev_mode": True, "other": 1},
        title="Custom title",
    )
    handler = OptionsFlowHandler(entry)
    handler.hass = SimpleNamespace(config_entries=Mock())
    return handler


@pytest.mark.asyncio
async def test_options_are_independent(flow):
    assert (await flow.async_step_init())["menu_options"] == [
        "connection",
        "network",
        "developer",
    ]
    result = await flow.async_step_developer({"dev_mode": False})
    assert result["data"] == {"dev_mode": False, "other": 1}
    bad = await flow.async_step_go2rtc({"url": "https://invalid"})
    assert bad["errors"] == {"url": "invalid_url"}
    result = await flow.async_step_go2rtc({"url": "ws://frigate:1984/api/ws"})
    assert result["data"] == flow.entry.options
    update = flow.hass.config_entries.async_update_entry
    update.assert_not_called()
    await flow.async_step_go2rtc({"url": "wss://new.example.com/"})
    update.assert_called_once_with(
        flow.entry,
        title="wss://new.example.com",
        data={
            **flow.entry.data,
            "video_source": "go2rtc",
            "url": "wss://new.example.com",
        },
    )


@pytest.mark.asyncio
async def test_switching_sources_keeps_existing_frigate_address_and_settings(flow):
    previous = dict(flow.entry.data)
    picker = await flow.async_step_connection()
    assert picker["data_schema"]({}) == {"video_source": "go2rtc"}
    update = flow.hass.config_entries.async_update_entry
    native = await flow.async_step_connection({"video_source": "hass"})
    assert native["data"] == flow.entry.options
    assert update.call_args.kwargs["data"] == {**previous, "video_source": "hass"}
    flow.entry.data = update.call_args.kwargs["data"]
    update.reset_mock()
    external = await flow.async_step_connection({"video_source": "go2rtc"})
    assert external["data_schema"]({}) == {"url": "ws://frigate:1984"}
    update.assert_not_called()
    await flow.async_step_go2rtc(external["data_schema"]({}))
    assert update.call_args.kwargs["data"] == {**previous, "video_source": "go2rtc"}


@pytest.mark.asyncio
async def test_native_install_can_add_external_server_later(flow):
    flow.entry.data = {"video_source": "hass"}
    form = await flow.async_step_connection({"video_source": "go2rtc"})
    assert form["step_id"] == "go2rtc"
    await flow.async_step_go2rtc({"url": "wss://cctv.example.com/live/webrtc"})
    assert flow.hass.config_entries.async_update_entry.call_args.kwargs["data"] == {
        "video_source": "go2rtc",
        "url": "wss://cctv.example.com/live/webrtc",
    }


@pytest.mark.asyncio
async def test_saved_password_is_never_prefilled_or_echoed(flow):
    menu = await flow.async_step_network()
    assert "saved-secret" not in str(menu["description_placeholders"])
    picker = await flow.async_step_edit()
    assert "saved-secret" not in str(picker["data_schema"].schema["server"].serialize())
    form = await flow.async_step_edit({"server": "1"})
    schema = form["data_schema"]
    assert (
        schema.schema["credential"].serialize()["selector"]["text"]["type"]
        == "password"
    )
    assert "credential" not in schema({})
    assert "saved-secret" not in str(schema({}))
    invalid = await flow.async_step_server(
        {"urls": "bad", "credential": "submitted-secret"}
    )
    assert "credential" not in invalid["data_schema"]({})
    assert "submitted-secret" not in str(invalid["data_schema"]({}))
    result = await flow.async_step_server(schema({"username": "viewer"}))
    assert result["data"] == flow.entry.options
    flow.hass.config_entries.async_update_entry.assert_called_once_with(
        flow.entry, data=flow.entry.data
    )


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "address",
    [
        "",
        "  ",
        "https://host",
        "turn:",
        "turn:host:bad",
        "stun:ok\nwrong:bad",
        "stun://host",
        '["stun:host"]',
    ],
)
async def test_invalid_addresses_do_not_change_settings(flow, address):
    result = await flow.async_step_server({"urls": address})
    assert result["errors"] == {"urls": "invalid_ice_url"}
    flow.hass.config_entries.async_update_entry.assert_not_called()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "change", [{"urls": "turns:new.example.com"}, {"username": "new"}]
)
async def test_changed_destination_cannot_reuse_password(flow, change):
    form = await flow.async_step_edit({"server": "1"})
    data = form["data_schema"]({"username": "viewer", **change})
    result = await flow.async_step_server(data)
    assert result["errors"] == {"credential": "confirm_password"}
    flow.hass.config_entries.async_update_entry.assert_not_called()
    await flow.async_step_server({**data, "credential": "new-password"})
    saved = flow.hass.config_entries.async_update_entry.call_args.kwargs["data"][
        "ice_servers"
    ]
    assert saved[0] == flow.entry.data["ice_servers"][0]
    assert saved[1]["credential"] == "new-password"
    assert saved[1]["credentialType"] == "password"


@pytest.mark.asyncio
async def test_clear_saved_password(flow):
    await flow.async_step_edit({"server": "1"})
    await flow.async_step_server({"urls": "stun:local.example.com", "clear": True})
    saved = flow.hass.config_entries.async_update_entry.call_args.kwargs["data"]
    assert "credential" not in saved["ice_servers"][1]
    assert "username" not in saved["ice_servers"][1]


@pytest.mark.asyncio
async def test_add_keeps_default_and_handles_multiple_addresses():
    entry = SimpleNamespace(data={"url": "ws://frigate:1984"}, options={})
    flow = OptionsFlowHandler(entry)
    flow.hass = SimpleNamespace(config_entries=Mock())
    result = await flow.async_step_server(
        {"urls": " stun:a.example.com\n\nstuns:b.example.com:443 "}
    )
    assert result["data"] == {}
    saved = flow.hass.config_entries.async_update_entry.call_args.kwargs["data"]
    assert saved["ice_servers"] == [
        {"urls": "stun:stun.l.google.com:19302"},
        {"urls": ["stun:a.example.com", "stuns:b.example.com:443"]},
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize("remove", [["1"], ["0", "1"]])
async def test_remove_restores_default_when_empty(flow, remove):
    picker = await flow.async_step_remove()
    await flow.async_step_remove(picker["data_schema"]({"server": remove}))
    saved = flow.hass.config_entries.async_update_entry.call_args.kwargs["data"]
    assert saved["ice_servers"] == (
        [] if "0" in remove else [{"urls": "stun:local.example.com:3478"}]
    )
