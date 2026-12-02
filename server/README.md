# VPS setup

Point three DNS A records (`MATRIX_DOMAIN`, `NFT_DOMAIN`, `LIVEKIT_DOMAIN`) to the VPS. Open TCP 80, 443, 7881 and UDP 50000-50100. Install Docker Compose.

```sh
cp .env.example .env
# Edit .env and replace every CHANGE_ME value and domain.
mkdir -p synapse
docker run --rm -v "$PWD/synapse:/data" -e SYNAPSE_SERVER_NAME=matrix.example.com -e SYNAPSE_REPORT_STATS=no matrixdotorg/synapse:v1.145.0 generate
```

Set `server_name` in `synapse/homeserver.yaml` to your Matrix domain. Replace the default SQLite database section with:

```yaml
database:
  name: psycopg2
  args:
    user: synapse
    password: YOUR_POSTGRES_PASSWORD
    database: synapse
    host: postgres
    cp_min: 5
    cp_max: 10
public_baseurl: https://matrix.example.com/
enable_registration: false
```

Use the same database password as `.env`. Replace the domain in `public_baseurl`. Generate `livekit.yaml` with your own API key and secret:

```yaml
port: 7880
rtc:
  tcp_port: 7881
  port_range_start: 50000
  port_range_end: 50100
keys:
  YOUR_LIVEKIT_API_KEY: YOUR_LIVEKIT_API_SECRET
```

Run `docker compose pull && docker compose up -d`. Register the first Matrix user with `docker compose exec synapse register_new_matrix_user -c /data/homeserver.yaml http://localhost:8008`. Back up `synapse/`, the Postgres volume and the NFT volume. LiveKit is deployed separately; calling requires MatrixRTC/Element Call integration and a token issuer before calls use this LiveKit instance.
