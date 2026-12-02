# MyMessenger

Matrix messenger based on [FluffyChat](https://github.com/krille-chan/fluffychat) (AGPL-3.0-or-later). The client has private chats, rooms, reactions, stickers and Matrix Spaces. Original FluffyChat copyright and license notices are retained. The NFT service is also AGPL-3.0-or-later. No Telegram source code is included.

## APK

Open the repository's **Actions → Android APK → latest successful run → Artifacts → MyMessenger-APK** or **Releases → latest APK release**. The APK is signed with an ephemeral debug key unless `RELEASE_KEYSTORE_BASE64`, `RELEASE_KEY_ALIAS`, `RELEASE_KEY_PASSWORD`, and `RELEASE_STORE_PASSWORD` secrets are set. An ephemeral key means an APK from a later run may require uninstalling the previous build. Set the repository variable `NFT_SERVICE_URL` to your public NFT API URL before building, for example `https://nft.example.com`.

## Server

See [server/README.md](server/README.md). Set up DNS and `.env`, generate Synapse configuration, then run `docker compose up -d` from `server/`. The service image is published to `ghcr.io/<owner>/mymessenger-nft:latest` by the server workflow.

## NFT API

Every endpoint except `/health` requires `Authorization: Bearer <Matrix access token>`. The service validates it against Synapse `/_matrix/client/v3/account/whoami`. Endpoints: `POST /collections`, `GET /collections`, `POST /collections/:id/tokens`, `GET /tokens/mine`, `GET /tokens/:id`, `POST /tokens/:id/image` (multipart field `image`), and `POST /tokens/:id/transfer` with `recipient` Matrix ID. Metadata and images live in the service's local volume; there is no blockchain. NFT chat events use `m.room.message` and `msgtype: com.example.mymessenger.nft`.

## Remaining work

- Wire LiveKit into a MatrixRTC/Element Call integration and token issuer. The container alone does not provide in-app calling through LiveKit.
- Add image upload, transfer, collection management and NFT rich rendering to the Flutter UI. The service API supports these operations, but the client currently lists, mints and sends token references.
- Replace the placeholder icon and finish full app branding and UI styling. The chat experience currently retains much of FluffyChat's layout.
- Set stable release signing secrets and configure production push notifications.
