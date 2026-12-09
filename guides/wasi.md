---
description: Run WASI Preview 1, Preview 2, and Preview 3 commands, HTTP servers, and custom components from Go or the Wago CLI with secure defaults.
---

# Run a WASI command

[`github.com/wago-org/wasi`](https://github.com/wago-org/wasi) runs WASI Preview 1 core modules and WASI Preview 2 and Preview 3 components on Wago.

Everything is **secure by default**: stdin is EOF, stdout and stderr are discarded, the guest environment is empty, no host directories are visible, and DNS, sockets, and HTTP are denied until you explicitly grant them.

## Embed WASI in Go

Install the package:

```sh
go get github.com/wago-org/wasi
```

### Run a command

`wasi.Run` auto-detects Preview 1, Preview 2, or Preview 3 from the `.wasm` binary:

```go
err := wasi.Run(ctx, wasm,
    wasi.Args("my-app", "--verbose"),
    wasi.Env("MODE", "production"),
    wasi.Stdout(os.Stdout),
    wasi.Stderr(os.Stderr),
    wasi.ReadOnlyDir("./data", "/data"),
)
```

Read the guest exit code across all three previews with `wasi.ExitCode(err)`:

```go
if code, ok := wasi.ExitCode(err); ok {
    fmt.Printf("exited with status %d\n", code)
}
```

`ExitCode` returns `(0, true)` when `err == nil`, `(code, true)` when the guest exited with a status code, and `(0, false)` for host or trap failures.

### Reuse a compiled command

For repeated runs, compile once with `wasi.NewCommand`. Each `Run` gets a fresh guest instance and reuses the compiled code. Options passed to `NewCommand` act as defaults that per-run options can extend or override:

```go
cmd, err := wasi.NewCommand(ctx, wasm,
    wasi.ReadOnlyDir("./data", "/data"),
)
if err != nil {
    return err
}
defer cmd.Close()

var out bytes.Buffer
err = cmd.Run(ctx,
    wasi.Args("my-app", "first"),
    wasi.Stdout(&out),
)
```

### Serve a WASI HTTP component

`wasi.NewHTTPHandler` serves Preview 2 or Preview 3 HTTP components with Go's standard `net/http`. It creates a fresh instance per request and reuses compiled code:

```go
handler, err := wasi.NewHTTPHandler(ctx, wasm)
if err != nil {
    return err
}
defer handler.Close()

http.ListenAndServe(":8080", handler)
```

Outbound HTTP is denied by default. To allow outbound requests only to specific endpoints, create a policy-enforcing transport with `wasi.NewHTTPTransport`:

```go
transport, err := wasi.NewHTTPTransport(
    wasi.WithTransportTCP(netip.MustParseAddrPort("127.0.0.1:9000")),
)
if err != nil {
    return err
}
defer transport.CloseIdleConnections()

handler, err := wasi.NewHTTPHandler(ctx, wasm, wasi.HTTPClient(transport))
```

For Preview 3 middleware components that forward requests upstream through `wasi:http/handler`, pass `wasi.HTTPNext(upstreamTransport)`.

### Run a custom WASI component

Use `wasi.NewComponent` for components that export custom WIT functions or import both WASI and your own host functions. Add Go host functions with `wasi.HostFunc`:

```go
comp, err := wasi.NewComponent(ctx, wasm,
    wasi.HostFunc("app", "report-resolution", func(resolution uint64) {
        fmt.Printf("monotonic clock resolution: %d ns\n", resolution)
    }),
)
if err != nil {
    return err
}
defer comp.Close()

resolution, err := component.Call[uint64](ctx, comp, "report-clock")
```

To make multiple calls on the same instance or supply per-call options, use `comp.WithInstance`:

```go
err = comp.WithInstance(ctx, func(in *component.Instance) error {
    _, err := in.Call(ctx, "step")
    return err
}, wasi.Stdout(&buf))
```

### Options reference

`Run`, `NewCommand`, `NewComponent`, `NewHTTPHandler`, and `WithInstance` all share the same `wasi.Option` type:

| Category | Options |
| --- | --- |
| Stdio | `Stdin(r)`, `Stdout(w)`, `Stderr(w)`, `InheritStdio()` |
| Args & Env | `Args(args...)`, `Env(key, value)`, `EnvMap(m)` |
| Filesystem | `ReadOnlyDir(host, guest)`, `ReadWriteDir(host, guest)`, `Mount(preopen)`, `InitialCWD(path)` |
| Clocks & Random | `WallClock(fn)`, `Timezone(loc)`, `Random(r)` |
| Networking & HTTP | `AllowTCP(addrs...)`, `WithSocketPolicy(fn)`, `DNS(fn)`, `HTTPClient(rt)`, `HTTPNext(rt)` |
| Custom Host Imports | `HostFunc(iface, name, fn)`, `ComponentOptions(opts...)` |
| Resource Limits | `MaxInstances(n)`, `MaxMemory(bytes)`, `WithLimits(l)`, `WithPreview1Limits(l)` |

## Run from the Wago CLI

You can also install WASI as a CLI plugin in a Wago project:

```sh
wago init --run
wago add wago-org/wasi
```

Add a single preview directly with `wago add wago-org/wasi/p1`, `/p2`, or `/p3`. Core-only Preview 1 projects do not load the Component Model runtime.

Build a small Go guest for WASI Preview 1:

::: code-group

```sh [macOS / Linux]
GOOS=wasip1 GOARCH=wasm go build -o command.wasm main.go
```

```powershell [Windows]
$env:GOOS = 'wasip1'
$env:GOARCH = 'wasm'
go build -o command.wasm main.go
Remove-Item Env:GOOS, Env:GOARCH
```

:::

Run it with arguments (use `--` to pass guest flags):

```sh
wago run command.wasm alpha beta
wago run command.wasm -- --help
```

### Grant a directory

In Go, use `wasi.ReadOnlyDir("./data", "/data")` or `wasi.ReadWriteDir("./data", "/data")`. Relative host paths are resolved to absolute paths automatically while keeping traversal confined below the mounted directory.

For the Wago CLI plugin, configure mounts and environment variables via JSON (host paths in JSON must be clean absolute paths):

```json
{
  "env": ["GREETING=hello from Wago"],
  "mounts": [
    {
      "guest": "/data",
      "host": "/absolute/path/to/guest-data",
      "read": true
    }
  ],
  "maxOpenFiles": 256
}
```

Apply the configuration:

```sh
wago plugin config github.com/wago-org/wasi/p1 --file wasi-config.json
```

- `read` permits reads and metadata beneath the mounted directory.
- `write` permits file writes and related metadata changes.
- `mutateDirectory` permits creating, removing, and renaming directory entries.

Preopen confinement uses Linux `openat2`/`RESOLVE_BENEATH`, macOS pinned-parent `O_NOFOLLOW` descriptor walks, and Windows root-relative NT handles. Symlink hops and `..` restarts are strictly bounded so a guest cannot escape its mounted directory.

::: warning Check startup after a CLI configuration change
`wago plugin config` replaces the entire JSON object. Include every setting you want to keep, and run a small guest afterward to verify startup validation. Commit `wago.json` and `wago-lock.json` so your reviewed provider configuration stays reproducible. Running `wago plugin config <id>` with no value resets it to `{}`.
:::

## Security and limits

- **No ambient authority:** environment, filesystem, stdio, DNS, sockets, and HTTP are all denied or empty by default.
- **Per-instance quotas:** descriptors, streams, directory streams, pollables, async clock timers, iovecs, and aggregate buffers are bounded by default and configurable via `WithLimits` / `WithPreview1Limits`.
- **Strict host imports:** missing component imports fail closed before guest code runs.
- **Input validation:** guest arguments and environment entries are validated against NUL bytes and malformed keys; HTTP transports reject zoned IPv6 literals.

Preview 1 commands can also be compiled into a [standalone executable](./cli/standalone). To work directly with non-WASI WebAssembly components and custom WIT interfaces, continue with [Component Model](./components).
