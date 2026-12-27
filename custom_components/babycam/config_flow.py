"""Config flow for the Babycam integration."""

from __future__ import annotations

from typing import Any
from urllib.parse import urlparse, urlunparse

import voluptuous as vol
from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlow,
)
from homeassistant.const import CONF_URL
from homeassistant.core import callback
from homeassistant.helpers import selector

from .const import (
    CONF_DEV_MODE,
    CONF_ICE_SERVERS,
    CONF_VIDEO_SOURCE,
    DEFAULT_ICE_SERVERS,
    DOMAIN,
    SOURCE_GO2RTC,
    SOURCE_HASS,
)


def _source_schema(current: str) -> vol.Schema:
    return vol.Schema(
        {
            vol.Required(CONF_VIDEO_SOURCE, default=current): selector.SelectSelector(
                selector.SelectSelectorConfig(
                    options=[SOURCE_HASS, SOURCE_GO2RTC],
                    mode=selector.SelectSelectorMode.LIST,
                    translation_key=CONF_VIDEO_SOURCE,
                )
            )
        }
    )


def _server_schema(default: str | None = None) -> vol.Schema:
    """Build the server URL form schema."""
    marker = (
        vol.Required(CONF_URL)
        if default is None
        else vol.Required(CONF_URL, default=default)
    )
    return vol.Schema({marker: str})


def normalize_server_url(value: str) -> str | None:
    """Validate and normalize a go2rtc websocket server base URL."""
    value = value.strip()
    try:
        parsed = urlparse(value)
        # Accessing port also validates that it is numeric and in range.
        _ = parsed.port
    except ValueError:
        return None

    if parsed.scheme.lower() not in ("ws", "wss") or not parsed.hostname:
        return None
    if parsed.params or parsed.query or parsed.fragment:
        return None

    path = parsed.path.rstrip("/")
    if path.endswith("/api/ws"):
        path = path.removesuffix("/api/ws")

    return urlunparse((parsed.scheme.lower(), parsed.netloc, path, "", "", ""))


def _urls(server: dict) -> list[str]:
    """Existing cards and config entries accept a string or a list of URLs."""
    urls = server["urls"]
    return [urls] if isinstance(urls, str) else urls


def _valid_ice_url(value: str) -> bool:
    """Check the host and optional port of a STUN or TURN address."""
    scheme, _, address = value.partition(":")
    if scheme.lower() not in ("stun", "stuns", "turn", "turns"):
        return False
    if not address or any(char.isspace() for char in address):
        return False
    try:
        parsed = urlparse("//" + address)
        _ = parsed.port
    except ValueError:
        return False
    return bool(
        parsed.hostname and not (parsed.username or parsed.path or parsed.fragment)
    )


class FlowHandler(ConfigFlow, domain=DOMAIN):
    """Handle the Babycam config flow."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Create the single Babycam config entry."""
        if self._async_current_entries():
            return self.async_abort(reason="already_configured")

        if user_input is None:
            return self.async_show_form(
                step_id="user", data_schema=_source_schema(SOURCE_HASS)
            )
        if user_input[CONF_VIDEO_SOURCE] == SOURCE_HASS:
            return self.async_create_entry(
                title="Home Assistant", data={CONF_VIDEO_SOURCE: SOURCE_HASS}
            )
        return await self.async_step_go2rtc()

    async def async_step_go2rtc(self, user_input=None) -> ConfigFlowResult:
        if user_input is not None and (
            url := normalize_server_url(user_input[CONF_URL])
        ):
            return self.async_create_entry(
                title=url, data={CONF_VIDEO_SOURCE: SOURCE_GO2RTC, CONF_URL: url}
            )

        return self.async_show_form(
            step_id="go2rtc",
            data_schema=_server_schema(user_input[CONF_URL] if user_input else None),
            errors={CONF_URL: "invalid_url"} if user_input is not None else {},
        )

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlowHandler:
        """Return the Babycam options flow."""
        return OptionsFlowHandler(config_entry)


class OptionsFlowHandler(OptionsFlow):
    """Edit one part of Babycam's settings at a time."""

    def __init__(self, entry: ConfigEntry) -> None:
        self.entry = entry
        self._servers = list(entry.data.get(CONF_ICE_SERVERS) or DEFAULT_ICE_SERVERS)
        self._index: int | None = None

    async def async_step_init(self, user_input=None) -> ConfigFlowResult:
        return self.async_show_menu(
            step_id="init", menu_options=["connection", "network", "developer"]
        )

    async def async_step_connection(self, user_input=None) -> ConfigFlowResult:
        # All entries created before the source picker used the go2rtc proxy.
        current = self.entry.data.get(CONF_VIDEO_SOURCE, SOURCE_GO2RTC)
        if user_input is None:
            return self.async_show_form(
                step_id="connection", data_schema=_source_schema(current)
            )
        if user_input[CONF_VIDEO_SOURCE] == SOURCE_GO2RTC:
            return await self.async_step_go2rtc()
        if current != SOURCE_HASS:
            # Keep the previous address so switching back needs no retyping.
            self.hass.config_entries.async_update_entry(
                self.entry,
                title="Home Assistant",
                data={**self.entry.data, CONF_VIDEO_SOURCE: SOURCE_HASS},
            )
        return self.async_create_entry(title="", data=dict(self.entry.options))

    async def async_step_go2rtc(self, user_input=None) -> ConfigFlowResult:
        """Keep a custom entry title unless the connection changes."""
        address = self.entry.data.get(CONF_URL)
        if user_input is not None:
            address = user_input[CONF_URL]
            if url := normalize_server_url(address):
                if (
                    url != self.entry.data.get(CONF_URL)
                    or self.entry.data.get(CONF_VIDEO_SOURCE) == SOURCE_HASS
                ):
                    self.hass.config_entries.async_update_entry(
                        self.entry,
                        title=url,
                        data={
                            **self.entry.data,
                            CONF_VIDEO_SOURCE: SOURCE_GO2RTC,
                            CONF_URL: url,
                        },
                    )
                return self.async_create_entry(title="", data=dict(self.entry.options))

        return self.async_show_form(
            step_id="go2rtc",
            data_schema=_server_schema(address),
            errors={CONF_URL: "invalid_url"} if user_input is not None else {},
        )

    async def async_step_developer(self, user_input=None) -> ConfigFlowResult:
        if user_input is not None:
            return self.async_create_entry(
                title="", data={**self.entry.options, **user_input}
            )
        enabled = self.entry.options.get(CONF_DEV_MODE, False)
        return self.async_show_form(
            step_id="developer",
            data_schema=vol.Schema(
                {vol.Required(CONF_DEV_MODE, default=enabled): bool}
            ),
        )

    async def async_step_network(self, user_input=None) -> ConfigFlowResult:
        """List addresses only. Never put saved credentials in a flow result."""
        self._index = None
        labels = [" · ".join(_urls(server)) for server in self._servers]
        return self.async_show_menu(
            step_id="network",
            menu_options=["server", "edit", "remove"],
            description_placeholders={"servers": "\n".join(f"- {s}" for s in labels)},
        )

    def _picker(self, *, multiple: bool) -> vol.Schema:
        options = [
            selector.SelectOptionDict(value=str(i), label=" · ".join(_urls(server)))
            for i, server in enumerate(self._servers)
        ]
        return vol.Schema(
            {
                vol.Required("server"): selector.SelectSelector(
                    selector.SelectSelectorConfig(
                        options=options,
                        mode=selector.SelectSelectorMode.LIST,
                        multiple=multiple,
                    )
                )
            }
        )

    async def async_step_edit(self, user_input=None) -> ConfigFlowResult:
        if user_input is None:
            return self.async_show_form(
                step_id="edit", data_schema=self._picker(multiple=False)
            )
        self._index = int(user_input["server"])
        return await self.async_step_server()

    async def async_step_remove(self, user_input=None) -> ConfigFlowResult:
        if user_input is None:
            return self.async_show_form(
                step_id="remove", data_schema=self._picker(multiple=True)
            )
        selected = user_input["server"]
        return self._save_servers(
            [server for i, server in enumerate(self._servers) if str(i) not in selected]
        )

    def _save_servers(self, servers: list[dict]) -> ConfigFlowResult:
        self.hass.config_entries.async_update_entry(
            self.entry, data={**self.entry.data, CONF_ICE_SERVERS: servers}
        )
        return self.async_create_entry(title="", data=dict(self.entry.options))

    async def async_step_server(self, user_input=None) -> ConfigFlowResult:
        """Add or edit one ICE server without echoing a saved or submitted password."""
        old = self._servers[self._index] if self._index is not None else {}
        addresses = "\n".join(_urls(old)) if old else ""
        username = old.get("username", "")
        errors = {}
        if user_input is not None:
            addresses = user_input["urls"]
            urls = [line.strip() for line in addresses.splitlines() if line.strip()]
            username = user_input.get("username", "").strip()
            password = user_input.get("credential")
            clear = user_input.get("clear", False)
            if not urls or not all(_valid_ice_url(url) for url in urls):
                errors["urls"] = "invalid_ice_url"
            elif clear and password:
                errors["credential"] = "clear_or_replace"
            elif (
                old.get("credential")
                and not (password or clear)
                and (urls != _urls(old) or username != old.get("username", ""))
            ):
                # Never forward a saved password to a different server or account.
                errors["credential"] = "confirm_password"
            else:
                server = dict(old)
                if not old or urls != _urls(old):
                    server["urls"] = urls[0] if len(urls) == 1 else urls
                if username:
                    server["username"] = username
                else:
                    server.pop("username", None)
                if password:
                    server["credential"] = password
                elif clear:
                    server.pop("credential", None)

                servers = self._servers.copy()
                if self._index is None:
                    servers.append(server)
                else:
                    servers[self._index] = server
                return self._save_servers(servers)

        fields = {
            vol.Required("urls", default=addresses): selector.TextSelector(
                selector.TextSelectorConfig(multiline=True)
            ),
            vol.Optional("username", description={"suggested_value": username}): str,
            vol.Optional("credential"): selector.TextSelector(
                selector.TextSelectorConfig(
                    type=selector.TextSelectorType.PASSWORD, autocomplete="new-password"
                )
            ),
        }
        if old.get("credential"):
            fields[vol.Optional("clear", default=False)] = bool
        return self.async_show_form(
            step_id="server", data_schema=vol.Schema(fields), errors=errors
        )
