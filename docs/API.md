# YSKAR API for developers

This document is for people who build on YSKAR: a shop that accepts YSR, an exchange, a bot, a
dashboard. It describes what you can read, how to be told about new blocks and payments, which
limits apply and what stays stable.

The API only reads. It cannot sign or hold keys. The one write route, `POST /tx`, takes a
transaction that was signed elsewhere (by a wallet).

## Where to connect

| Base URL | What it is |
|---|---|
| `https://pool.yskar.app/api/v2` | The public full node. Checks every block itself. Has the event stream (`/events`) and the SPV proofs |
| `https://yskar.vercel.app/api/v2` | The mirror: a database copy of the chain behind the website. Has the full history of an address with paging and search, and the supply figures |
| `http://127.0.0.1:8645/api/v2` | Your own node (`yskar-node mine`). Same routes as the public node. Recommended for anything that moves money, because then you trust no one else's answer. See [FULLNODE.md](FULLNODE.md) |

Both public servers send `Access-Control-Allow-Origin: *`, so a web page can call them directly.

## Conventions

- Answers are JSON, except `/events` (Server-Sent Events, below).
- Amounts are integers in base units, sent as decimal strings: 1 YSR = 100,000,000 units.
  `"150000000"` is 1.5 YSR. Never parse them as floating point numbers.
- Addresses are bech32 with the prefix `ysr1`, lower case.
- Transaction IDs and hashes are 64 lower-case hex characters.
- Heights start at 0 (genesis). Times are Unix seconds, sent as strings.
- `idx` is the position of a transaction in its block (0 is the coinbase). Together with
  `txid` it identifies a history entry. The mirror and the node use the same numbering.

### What stays stable

Everything under `/api/v2` keeps its meaning:

- Existing routes and fields are not removed or renamed, and do not change their type.
- New fields can appear in any answer. Ignore fields you do not know.
- New event types can appear on `/events`. Ignore types you do not know.
- A change that would break a client gets a new prefix (`/api/v3`) or, for the event stream, a new
  `format` number. The old one keeps running alongside.

Fields with German names (`hoehe`, `wartend`, `knoten`, ...) are part of the API like any other.

## Reading

### Chain and blocks

| Route | Answer |
|---|---|
| `GET /summary` | Height, `tipHash`, difficulty, hashrate, `targetBlockTime`, supply, next reward, mempool size, active miners |
| `GET /blocks?limit=<n>&before=<height>` | Recent blocks, newest first. `limit` 1 to 100, default 25. `before` pages backwards |
| `GET /blocks/<height>` | One block with header and all transactions (`txs`, each with `txid`, `idx`, `type`, `from`, `to`, `amount`, `fee`, `nonce`, `memo`, `recipients`) |
| `GET /sync?from=<height>&count=<n>` | Raw blocks as hex, at most 200 per call. For programs that check blocks themselves |
| `GET /headers?from=<height>&count=<n>` | Raw 136-byte headers, at most 2,000 per call. For light clients; see [SPV_HEADERS.md](SPV_HEADERS.md) |

Transaction `type` is `coinbase`, `transfer`, `batch` (one sender, several `recipients`) or
`script_spend`.

### Transactions

| Route | Answer |
|---|---|
| `GET /tx/<txid>` | `status: "confirmed"` with `height`, `blockHash`, `timestamp`, `idx`, or `status: "pending"` while it waits in the mempool. 404 if unknown |
| `GET /search?q=<text>` | What a text is: `kind` is `address`, `block`, `tx`, `nichts` (nothing) or `leer` (empty) |
| `GET /fees?fee=<units>` | Minimum fee, fee per byte and where a fee would land in the queue. See [FEES.md](FEES.md) |
| `POST /tx` with `{"raw": "<hex>"}` | Submits a signed transaction. Answers `{accepted: true, txid}` or `{accepted: false, reason, detail}` with HTTP 200 |

On the node, `/tx/<txid>` finds confirmed transactions in the newest 5,000 blocks. The mirror finds
all of them.

### Addresses

| Route | Answer |
|---|---|
| `GET /account/<address>` | `balance`, `nonce`, `nextNonce`, `pending` (transfers waiting in the mempool), the newest 40 `history` entries, `blocksFound`, `poolRewards` |
| `GET /account/<address>/verlauf` | Mirror only. The whole history, newest first, in pages |
| `GET /beweis/konto/<address>` | Node only. A proof of balance and nonce against the state root of a block; see [SPV_PROOFS.md](SPV_PROOFS.md) |

History entries have `txid`, `idx`, `height`, `timestamp`, `kind` (`in`, `out`, `reward`),
`counterparty`, `amount`, `fee` and `memo`.

On the node, `/account` looks at the newest 5,000 blocks (`historyDepth` in the answer). The
balance and nonce are always complete; only the history and the counters are limited to that range.

`/account/<address>/verlauf` on the mirror answers `{eintraege, weiter}`: the entries and the
cursor for the next page (`null` at the end). On the mirror, `/account` itself also has
`historyWeiter`, the cursor after its 40 entries. Parameters:

| Parameter | Meaning |
|---|---|
| `limit` | Entries per page, 1 to 200, default 50 |
| `vor` | Cursor `<height>:<idx>` from `weiter` or `historyWeiter`. Entries strictly before it |
| `richtung` | `alle` (default), `ein` (incoming), `aus` (outgoing) |
| `von`, `bis` | Time range in Unix seconds, `von` inclusive, `bis` exclusive |
| `q` | Search: height, txid prefix, counterparty address or memo text |

### Supply (mirror only)

`GET /supply`, `/supply/total`, `/supply/circulating` and `/supply/max`. The last three answer a
plain number in YSR, the format that listing sites expect.

## Events: `GET /events`

A connection that stays open and tells you when something happens. It uses Server-Sent Events: one
HTTP GET, then text messages as they come. Browsers have `EventSource` built in; every language
has a library.

Available on the node (`pool.yskar.app`, your own node), not on the mirror.

```text
GET /api/v2/events
GET /api/v2/events?addresses=ysr1...,ysr1...
```

`addresses` is optional, up to 20 addresses separated by commas. With it you also receive a `tx`
message for every confirmed transaction that touches one of them, as sender, receiver or one of
the recipients of a batch or coinbase.

### Messages

Every message has an `event` line (the type) and a `data` line (JSON). `block` and `reorg` also
have an `id`.

| Event | `id` | `data` |
|---|---|---|
| `hello` | no | First message. `format` (now `1`), `tip` (`{height, hash}`), `addresses` you watch, `lastEventId` (the newest id the node has) |
| `block` | yes | A new block on the active chain: `height`, `hash`, `prevHash`, `timestamp`, `txCount`, `reward`, `minerAddress`, `difficulty`, ... (the fields of `/blocks/<height>` without `txs`) |
| `tx` | no | Only with `addresses`. A transaction of the next `block` message: all fields of a transaction in `/blocks/<height>`, plus `height`, `blockHash` and `addresses` (which of your addresses it touches) |
| `reorg` | yes | Blocks left the active chain. `forkHeight` (the last block both branches share), `removed` (list of `{height, hash}`, newest first), `tip`. The new blocks follow as `block` messages |
| `reset` | yes or no | The node cannot tell you exactly what you missed. `reason` and `tip`. Read the current state with the normal routes, then carry on |

Order is fixed: the `tx` messages of a block come right before its `block` message.

The node looks at its chain once per second and reports up to 10 new blocks at a time; more follow
in the next second. A branch that is active for less than a second may never be reported. That is
harmless: it did not stay, so nothing in it counts.

Every 20 seconds without news, the node sends a comment line (`: ping`). It keeps proxies from
closing a quiet connection; EventSource ignores it.

`reset` reasons:

| `reason` | Meaning |
|---|---|
| `catch_up` | More than 100 new blocks at once, for example after the node caught up. `fromHeight` is the first one not reported |
| `deep_reorg` | A reorganization deeper than the node remembers |
| `too_old` | Your `Last-Event-ID` is older than the 256 messages with an id the node keeps. With `addresses`, the node replays at most 32 blocks, because it has to read each of them again |
| `unknown_event_id` | Your `Last-Event-ID` comes from before a restart of the node, or is not one of its ids |

### Reconnecting without gaps

Ids look like `<run>-<number>`. When the connection breaks, reconnect with the last id you
received, in the `Last-Event-ID` header or as `?lastEventId=`. The node sends everything after it
that it still has, including the `tx` messages, then continues live. EventSource does this by
itself.

You may receive a block twice (for example if the connection broke between a `tx` and its
`block`). You will not lose one. Recognize duplicates by `hash` and `txid`.

### Confirmations

A payment in block `h` has `tip.height - h + 1` confirmations. Count them from the `block`
messages. If a `reorg` lists the block that held a payment, that payment is no longer confirmed: it
may come back in a later block or not at all. Do not ship goods until you have the number of
confirmations you trust.

### Limits

| Limit | Value |
|---|---|
| Addresses per connection | 20 |
| Open connections per client | 5 (on nodes that know the client's address, `--sender-ip`) |
| Open connections per node | 500 |
| Unread data per connection | 1 MB, then the node closes it |

A refused connection gets an ordinary JSON answer instead of the stream: 400 `too_many_addresses` or
`bad_address`, 429 or 503 `too_many_streams` with `Retry-After`.

### Examples

In the browser:

```js
const es = new EventSource('https://pool.yskar.app/api/v2/events?addresses=ysr1...');
es.addEventListener('block', e => {
  const b = JSON.parse(e.data);
  console.log('block', b.height, b.hash);
});
es.addEventListener('tx', e => {
  const t = JSON.parse(e.data);
  console.log('payment', t.txid, t.amount, 'in block', t.height);
});
es.addEventListener('reorg', e => console.log('reorg', JSON.parse(e.data)));
es.addEventListener('reset', () => { /* re-read /account and /summary */ });
```

From the command line:

```sh
curl -N 'https://pool.yskar.app/api/v2/events'
```

### Example: a shop

1. Give every order its own receiving address and remember the amount.
2. Open one connection with up to 20 open addresses. Use more connections for more addresses.
3. On a `tx` message whose `to` (or one of whose `recipients`) is the order's address, add up the
   amount and remember `txid` and `height`.
4. On each `block` message, compute the confirmations. On a `reorg`, forget payments whose block
   is in `removed`.
5. After a reconnect with `reset`, check each open address once with `GET /account/<address>`.

## Limits and errors

On nodes that know the client's address (`--sender-ip`), every client has a budget of 50 requests
per second with up to 2,000 at once, apart from mining. Mining has its own limits
([FULLNODE.md](FULLNODE.md#limits-and-errors)). Over the budget, the answer is HTTP 429:

```json
{ "error": "rate_limited", "detail": "Too many requests from this client -- please wait 2 s.", "retryAfter": 2 }
```

Wait the number of seconds in `Retry-After` and try again. For steady updates, use `/events`
instead of asking every few seconds.

| HTTP | `error` | When |
|---|---|---|
| 400 | `bad_request` | Unreadable request |
| 400 | `bad_address` | Not a valid `ysr1` address |
| 400 | `too_many_addresses` | More than 20 addresses on `/events` |
| 404 | `not_found` | Unknown route, block or transaction |
| 429 | `rate_limited` | Request budget used up |
| 429, 503 | `too_many_streams` | No room for another event stream |
| 500 | `internal` | Error inside the node; details are only in its log |

## For node operators

The event stream needs nothing to switch on. Behind a reverse proxy, the proxy must pass the stream
through without buffering it. Caddy does this by itself for `text/event-stream`; for nginx the node
sends `X-Accel-Buffering: no`.

`GET /status` shows `events.streams` (open connections) and `events.rejected` (refused since the
start). `--api-limits off` switches off the request budget per client. The budget and the limit per
client only work with `--sender-ip`, because otherwise the node cannot tell clients apart. The limit
of 500 connections always applies.

With `--sender-ip proxy`, the node trusts the last entry of `X-Forwarded-For`. That is only safe if
nobody can reach the node except through your proxy, and the proxy appends the client's address to
that header itself (Caddy does). If the node's port is reachable directly, anyone can write any
address into the header and spread requests over invented clients. Bind the node to `127.0.0.1`
(the default) or block its port in the firewall.

Code: `src/lib/node/fullnode/EreignisStrom.ts`, wired up in `MiningServer.ts`. Tests:
`tests/ereignis-strom.test.ts`.
