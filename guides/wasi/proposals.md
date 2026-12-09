---
description: Compare WASI Preview 1, Preview 2, and Preview 3 in Wago and enable each WASI proposal from Go or the CLI.
---

# WASI previews and proposals

Wago supports WASI Preview 1 (`wasi_snapshot_preview1`), WASI Preview 2 (`0.2`), and WASI Preview 3 (`0.3`) through a single package, [`github.com/wago-org/wasi`](https://github.com/wago-org/wasi).

Everything starts fail-closed: stdin is EOF, stdout and stderr are discarded, the environment is empty, no directories are visible, and DNS, sockets, and HTTP are denied until you explicitly grant them.

## Choose a preview

<ComparisonTable :columns="['Preview 1', 'Preview 2 (0.2)', 'Preview 3 (0.3)']">
  <ComparisonRow feature="Binary format" :values="['Core module', 'Component', 'Component']" />
  <ComparisonRow feature="Component Model needed" :values="['No', 'Yes', 'Yes']" />
  <ComparisonRow feature="CLI, stdio, args, env" :values="['Yes', 'Yes', 'Yes']" />
  <ComparisonRow feature="Filesystem preopens" :values="['Yes', 'Yes', 'Yes']" />
  <ComparisonRow feature="Clocks and random" :values="['Yes', 'Yes', 'Yes']" />
  <ComparisonRow feature="HTTP (incoming & outbound)" :values="['No', 'Yes', 'Yes (+ middleware)']" />
  <ComparisonRow feature="Sockets and DNS" :values="['Pre-opened sockets', 'TCP, UDP, DNS', 'TCP, UDP, DNS']" />
  <ComparisonRow feature="Native async streams/futures" :values="['No', 'Pollables', 'Native async']" />
</ComparisonTable>

- **Go embedding:** `wasi.Run`, `wasi.NewCommand`, `wasi.NewComponent`, and `wasi.NewHTTPHandler` inspect the binary and select Preview 1, Preview 2, or Preview 3 automatically. All entry points share the same `wasi.Option` helpers.
- **Wago CLI:** install only the provider you need so core-only projects stay lean:

::: code-group

```sh [Preview 1 only]
wago add wago-org/wasi/p1
```

```sh [Preview 2 only]
wago add wago-org/wasi/p2
```

```sh [Preview 3 only]
wago add wago-org/wasi/p3
```

```sh [All previews]
wago add wago-org/wasi
```

:::

Installing `/p2`, `/p3`, or the root bundle pulls in `github.com/wago-org/component-model` automatically. Installing `/p1` keeps the Component Model runtime out of your project.

::: info Manager compatibility on beta.15
On the `v0.1.0-beta.15` manager, `wago-org/wasi@v0.3.2` and `github.com/wago-org/component-model@v0.1.7` fail to build because they depend on post-`beta.15` Wago APIs. For Preview 1 on `beta.15`, pin `wago add 'wago-org/wasi/p1@0.3.1'`. For Go embedding with the simplified `With*` API, fetch `go get github.com/wago-org/wasi@ea16f6b`.
:::

## Supported WASI proposals

Each WASI proposal is enabled by passing its matching `wasi.Option` (in Go) or configuring the provider (in the CLI):

| Proposal | Interfaces | How to enable in Go |
| --- | --- | --- |
| **CLI** | `wasi:cli/*`, `wasi_snapshot_preview1` | `WithArgs`, `WithEnv`, `WithEnvMap`, `WithStdin`, `WithStdout`, `WithStderr`, `WithInheritStdio` |
| **I/O** | `wasi:io/streams`, `wasi:io/poll`, `wasi:io/error` | Wired automatically with stdio, filesystem, sockets, and clocks |
| **Filesystem** | `wasi:filesystem/types`, `wasi:filesystem/preopens` | `WithReadOnlyDir`, `WithReadWriteDir`, `WithMount`, `WithInitialCWD` |
| **Clocks** | `wasi:clocks/wall-clock`, `monotonic-clock`, `timezone` | Defaults to system clocks; override with `WithWallClock`, `WithTimezone` |
| **Random** | `wasi:random/random`, `insecure`, `insecure-seed` | Defaults to `crypto/rand`; override with `WithRandom` |
| **HTTP** | `wasi:http/incoming-handler`, `outgoing-handler`, `handler` | `NewHTTPHandler`, `NewHTTPTransport`, `WithHTTPClient`, `WithHTTPNext` |
| **Sockets & DNS** | `wasi:sockets/tcp`, `udp`, `ip-name-lookup` | `WithAllowTCP`, `WithSocketPolicy`, `WithDNS` |

## Pick a proposal guide

<CardGroup>
  <Card title="Basic WASI commands" href="../wasi" icon="→">
    Build a small guest, pass args and env, reuse compiled code, and read exit statuses.
  </Card>
  <Card title="Filesystem, clocks, and random" href="./filesystem-and-cli" icon="◇">
    Grant confined preopens, inject deterministic clocks and random bytes, and bound quotas.
  </Card>
  <Card title="HTTP and sockets" href="./http-and-sockets" icon="⇄">
    Serve incoming HTTP components, allowlist outbound HTTP, and configure TCP, UDP, and DNS.
  </Card>
  <Card title="Preview 3 and async" href="./preview3-async" icon="⚡">
    Run Preview 3 async streams, HTTP handlers, and custom WASI components with Go host functions.
  </Card>
  <Card title="Core WebAssembly proposals" href="../proposals" icon="⚙">
    Configure SIMD, WasmGC, Exception Handling, Tail Call, Memory64, and other core proposals.
  </Card>
</CardGroup>
