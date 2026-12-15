# Pairing and privacy

[简体中文](pairing.zh-CN.md) · [Home](../README.md)

For repeated use, see [My devices](device-trust.md) and [Device privacy](privacy.md). Long-term pairing requires both owners to confirm an eight-digit code and explicitly choose incoming access. A paired client keeps a separate authenticated presence channel open while the app runs. The six-digit invitation flow below remains temporary.

## Pick a route

Only the host needs to choose a pairing service. The link carries its address. The guest can inspect it before connecting.

| Host selection | Network traffic | When to use |
| --- | --- | --- |
| LAN (default) | The host listens temporarily on one private IPv4 address and an ephemeral TCP port. Signaling uses encrypted messages over local WebSocket. No external STUN or signaling service by default. | Same trusted network. VPNs and multiple adapters can affect which address is chosen. Client isolation may block access. |
| Public PeerJS | [Shared PeerServer](https://peerjs.com/server/cloud) at `0.peerjs.com` sees random IDs, IP addresses, timing and traffic size. Cloudflare STUN receives address discovery requests. | Different networks, without running a server. Availability varies. Use a dedicated deployment for production. |
| Self-hosted | Your own signaling server. Internet endpoints require WSS. WSS modes also use [Cloudflare STUN](https://developers.cloudflare.com/realtime/turn/). | Teams with their own infrastructure. |

**TURN is optional in all modes.** If a direct connection fails, enter a trusted TURN or TURNS URL and short-lived credentials on the host before creating a new invitation. Both devices receive the credentials after approval. Prefer credentials that expire soon after the session. Never use your provider's API key. The relay sees addresses, volume and timing. The viewer reports TURN when the selected ICE candidate pair includes a relay.

## Trust and session lifecycle

- The invitation contains a random 256-bit secret and expires after five minutes. It can appear in clipboard history, chat previews and operating system URL handling. Send it privately. Anyone with it can attempt to pair. Decline unexpected requests and regenerate any leaked invitation.
- The peers derive routing IDs from a SHA-256 digest, and use AES-GCM with a fresh 96-bit IV, direction and sequence to protect signaling, including WebRTC descriptions and candidates. A six-digit check is derived from the secret and a fresh guest nonce. Compare it through another trusted channel. It does not prove a person's identity.
- Approving a guest shares only the displays selected by the host. The endpoints exchange network addresses. The host may include its private LAN address inside encrypted signaling for networks without local name resolution. Control also starts a per-session input helper, operating with your privileges. A guest can act on anything you can reach. Use a disposable account for untrusted content. Do not let agents approve their own access.
- Video and data channels use WebRTC security. The signal channel closes after pairing. Mouse moves may be discarded under load. Button, drag, keyboard and text events use the reliable channel. Coordinates exclude letterboxing. A focus change releases held input.
- The host has a movable stop strip and an emergency shortcut. The strip can cover a target. Move it before testing. A change to the shared display’s mapping, sleep, screen lock or disconnection ends the session. The control idle timeout is 30 minutes, with a four-hour session cap. There is no automatic reconnection or unattended login.

### Return requests and files

Invitations are single-use by default. When both clients support it, the host can allow one new request for five minutes after disconnect. A fresh random value is exchanged over the encrypted channel and kept only in process memory. It cannot restore control or replace host approval. Compare the new digits and choose displays and permissions again. Quit, lock, cancel the wait or let it expire to revoke it.

Search and two-way transfer are independent opt-ins. Each side selects its own directory in the system file picker. A peer cannot choose an OS directory path for you. Transfers use a separate WebRTC data channel and never execute received files. See [folder limits](features.md).

## Self-host

For saved devices the same service must also route WebSocket upgrades to `/v2/presence`. Keep idle timeouts above 30 seconds. Mailboxes require a signed challenge, use no disk queue and share an address limit of 32 connections per observed source IP. A reverse proxy or NAT can put many clients under a single address. Apply rate limits at your trusted ingress.

Install Node.js 22.12+ on a separate host. In this repository run

```sh
npm ci --omit=dev
npm run signal
```

The default bind address is `127.0.0.1:8787`. Check `/health` locally. Put a TLS reverse proxy on a dedicated hostname. For example, a Caddy site can use

```caddy
signal.example.org {
    reverse_proxy 127.0.0.1:8787
}
```

Replace the hostname and set DNS before enabling TLS. Enter `wss://signal.example.org` in **Network → Self-hosted**. The proxy must pass WebSocket upgrades and allow a six-minute pairing window. Keep routing identifiers out of access logs. Enforce connection rate limits at the edge. The sample server is in-memory, limited to 256 rooms with one guest each and no account system. Do not load balance rooms across independent processes.

To validate the public path explicitly, `node test/public-pair.cjs` sends encrypted random fixtures to PeerServer. `LUMA_PUBLIC_TEST=1 npm run e2e` additionally exercises WebRTC using synthetic content. Both connect externally. Ordinary local tests do not require public pairing.
