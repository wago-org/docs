---
description: Run WASI Preview 1, Preview 2, and Preview 3 commands, HTTP handlers, and custom components from Go or the Wago CLI.
---

# Run a WASI command

[Using plugins](../using-plugins) gets a hello-world WASI module running from the CLI. Here you will build a real command, run it from Go with arguments, environment values, and a mounted directory, reuse compiled code across runs, and serve a WASI HTTP component.

You need [Go 1.22 or newer](https://go.dev/dl/). The Go embedding examples do not require the Wago CLI.

## Build a small command

Create a project directory and a small Go guest that prints its arguments, an environment variable, and a file under `/data`:

```sh
mkdir wasi-walkthrough
cd wasi-walkthrough
go mod init example.com/wasi-walkthrough
go get github.com/wago-org/wasi
mkdir guest data
printf 'hello from host\n' > data/message.txt
```

::: info Canary Go API
The unified `wasi.With*` options, `wasi.NewCommand`, `wasi.NewComponent`, and `wasi.NewHTTPHandler` APIs shown in this guide require the simplified WASI API (after `v0.3.2`). Until the next tag is published, fetch it by commit:

```sh
go get github.com/wago-org/wasi@744017d
```
:::

Save `guest/main.go`:

```go
package main

import (
	"fmt"
	"os"
	"strings"
)

func main() {
	fmt.Println("args:", strings.Join(os.Args[1:], ", "))
	fmt.Println("greeting:", os.Getenv("GREETING"))
	msg, err := os.ReadFile("/data/message.txt")
	if err != nil {
		fmt.Fprintln(os.Stderr, "read error:", err)
		os.Exit(1)
	}
	fmt.Print("file: ", string(msg))
}
```

Compile it for WASI Preview 1:

::: code-group

```sh [macOS / Linux]
GOOS=wasip1 GOARCH=wasm go build -o command.wasm ./guest
```

```powershell [Windows]
$env:GOOS = 'wasip1'
$env:GOARCH = 'wasm'
go build -o command.wasm ./guest
Remove-Item Env:GOOS, Env:GOARCH
```

:::

Clear `GOOS` and `GOARCH` before building native Go host programs.

## Run it from Go

Save `main.go`:

```go
package main

import (
	"context"
	"fmt"
	"log"
	"os"

	component "github.com/wago-org/component-model"
	"github.com/wago-org/wago"
	"github.com/wago-org/wasi"
)

func main() {
	ctx := context.Background()
	wasm, err := os.ReadFile("command.wasm")
	if err != nil {
		log.Fatal(err)
	}

	wagoRT := wago.NewRuntime()
	defer wagoRT.Close()

	rt, err := component.NewRuntime(ctx, wagoRT)
	if err != nil {
		log.Fatal(err)
	}

	err = wasi.Run(ctx, rt, wasm,
		wasi.WithArgs("command.wasm", "alpha", "beta"),
		wasi.WithEnv("GREETING", "hello from Wago"),
		wasi.WithStdout(os.Stdout),
		wasi.WithStderr(os.Stderr),
		wasi.WithReadWriteDir("./data", "/data"),
	)
	if err != nil {
		if code, ok := wasi.ExitCode(err); ok {
			fmt.Fprintf(os.Stderr, "guest exited with status %d\n", code)
			os.Exit(int(code))
		}
		log.Fatal(err)
	}
}
```

Run it:

```sh
go run .
```

Expected output:

```text
args: alpha, beta
greeting: hello from Wago
file: hello from host
```

`wasi.Run` requires a caller-owned `*component.Runtime` (built on your own configured `*wago.Runtime`) and detects Preview 1, Preview 2, or Preview 3 from the binary automatically. You retain full control over `wago.RuntimeOption`s, `component.RuntimeOption`s, and runtime lifetime. For core-only Preview 1 modules without a Component Model runtime, pass your `*wago.Runtime` directly to `p1.Run(ctx, wagoRT, wasm, cfg)` or `p1.RunCompiled(ctx, wagoRT, mod, cfg)`.

Everything starts locked down: stdin is EOF, stdout and stderr are discarded, the environment is empty, no directories are visible, and networking is denied. Pass only the options the guest needs:

- Use `wasi.WithInheritStdio()` if you want to attach `os.Stdin`, `os.Stdout`, and `os.Stderr` in one call.
- Use `wasi.WithEnv(key, value)` or `wasi.WithEnvMap(m)` to pass explicit environment variables. The host environment is never inherited implicitly.
- Use `wasi.ExitCode(err)` to read the guest's exit status across all three previews. It returns `(0, true)` when `err == nil`, `(code, true)` for a guest exit, and `(0, false)` when a run fails without an exit status.

## Reuse compiled code across runs

`wasi.Run` compiles the binary on each call. When you run the same command repeatedly, prepare it once on your runtime with `wasi.NewCommand`. Each `Run` gets a fresh, isolated instance while reusing the compiled machine code:

```go
cmd, err := wasi.NewCommand(ctx, rt, wasm,
	wasi.WithReadWriteDir("./data", "/data"),
)
if err != nil {
	return err
}
defer cmd.Close()

for _, name := range []string{"first", "second"} {
	var out bytes.Buffer
	err := cmd.Run(ctx,
		wasi.WithArgs("command.wasm", name),
		wasi.WithEnv("GREETING", "hi "+name),
		wasi.WithStdout(&out),
	)
	if err != nil {
		return err
	}
	fmt.Print(out.String())
}
```

Options passed to `NewCommand` become defaults for every run. Options passed to `cmd.Run` extend or override them for that single run. Closing `cmd` releases compiled code without closing `rt`.

## Core-only Preview 1 without Component Model

If your application only runs Preview 1 core modules and does not need `component-model`, pass your `*wago.Runtime` directly to `github.com/wago-org/wasi/p1`:

```go
rt := wago.NewRuntime(
	wago.WithPolicy(policy),
	wago.WithFunctionWorkers(4),
)
defer rt.Close()

err := p1.Run(ctx, rt, wasm, p1.Config{
	Args:   []string{"command.wasm", "alpha", "beta"},
	Env:    []string{"GREETING=hello from Wago"},
	Stdout: os.Stdout,
	Stderr: os.Stderr,
})
```

For repeated runs or custom instantiation, use `p1.RunCompiled(ctx, rt, mod, cfg)` or `imports, cleanup, err := p1.NewImports(cfg)` with `rt.Instantiate(ctx, mod, wago.WithImports(imports))`.

## Grant a directory

There are no filesystem mounts by default. In Go, choose the mount helper that matches what the guest should be able to do:

- `wasi.WithReadOnlyDir("./data", "/data")` mounts a directory read-only.
- `wasi.WithReadWriteDir("./data", "/data")` grants read, write, and directory-mutation rights.
- `wasi.WithMount(wasi.Preopen{...})` gives fine-grained control over `Read`, `Write`, and `MutateDirectory` individually.

Relative host paths passed to `WithReadOnlyDir` and `WithReadWriteDir` are resolved to absolute paths automatically. The guest cannot escape the mounted directory through `..` traversal or symlinks—Wago confines lookups with Linux `openat2`/`RESOLVE_BENEATH`, macOS pinned-parent `O_NOFOLLOW` descriptor walks, and Windows root-relative NT handles.

::: info Go `GOOS=wasip1` and read-only preopens
Go's `GOOS=wasip1` standard library requests inheriting write rights during `path_open` even when opening a file for reading. On a WASI Preview 1 read-only preopen, Wago's strict capability check returns `Capabilities insufficient` (`ENOTCAPABLE`). Use `wasi.WithReadWriteDir` for Go `wasip1` guests, or target WASI Preview 2 (`WithReadOnlyDir` works directly for Preview 2 components and Preview 1 guests that request read-only rights). See [CLI, filesystem, clocks, and random](./wasi/filesystem-and-cli) for a tested read-only preopen walkthrough.
:::

## Serve a WASI HTTP component

If your component exports a WASI Preview 2 or Preview 3 HTTP handler, wrap it as a standard Go `http.Handler` with `wasi.NewHTTPHandler`:

```go
handler, err := wasi.NewHTTPHandler(ctx, rt, wasm)
if err != nil {
	return err
}
defer handler.Close()

server := &http.Server{
	Addr:              "127.0.0.1:8080",
	Handler:           handler,
	ReadHeaderTimeout: 5 * time.Second,
}
return server.Serve(listener)
```

Each incoming HTTP request runs in a fresh guest instance and reuses the compiled code.

Outbound HTTP and sockets are denied by default. To allow outbound HTTP requests only to specific resolved addresses, create a transport with `wasi.NewHTTPTransport` and pass it via `wasi.WithHTTPClient`:

```go
transport, err := wasi.NewHTTPTransport(
	wasi.WithTransportTCP(netip.MustParseAddrPort("127.0.0.1:9000")),
)
if err != nil {
	return err
}
defer transport.CloseIdleConnections()

handler, err := wasi.NewHTTPHandler(ctx, rt, wasm,
	wasi.WithHTTPClient(transport),
)
```

For Preview 3 middleware components that forward requests upstream through `wasi:http/handler`, pass `wasi.WithHTTPNext(upstreamTransport)`. For raw guest sockets or DNS in a command or component, use `wasi.WithAllowTCP(addrs...)`, `wasi.WithSocketPolicy(fn)`, and `wasi.WithDNS(fn)`.

## Run a custom WASI component

Some components import WASI alongside your own custom WIT host functions. Build your custom imports with `component.NewImports()` (the same pattern as `wago.NewImports()`) and pass them to `wasi.NewComponent` with `wasi.WithImports`:

```go
imports := component.NewImports()
imports.HostFunc("app", "report-resolution", func(resolution uint64) {
	fmt.Printf("monotonic clock resolution: %d ns\n", resolution)
})

comp, err := wasi.NewComponent(ctx, rt, wasm,
	wasi.WithImports(imports),
)
if err != nil {
	return err
}
defer comp.Close()

resolution, err := component.Call[uint64](ctx, comp, "report-clock")
```

For a single host function, `wasi.WithHostFunc(iface, name, fn)` is a shorthand.

Use `comp.WithInstance(ctx, func(in *component.Instance) error { ... }, opts...)` when you need multiple calls on the same guest state or per-call options.

## Run from the Wago CLI

If you are using the Wago CLI instead of embedding in Go, install the WASI provider into a local project:

```sh
wago init --run
wago add wago-org/wasi/p1
```

Adding `wago-org/wasi` without a suffix lets you pick Preview 1, Preview 2, Preview 3, or the full bundle. Core-only Preview 1 projects do not load the Component Model runtime.

Run a Preview 1 command with arguments (use `--` before guest flags):

```sh
wago run command.wasm alpha beta
wago run command.wasm -- --help
```

To configure environment variables or directory mounts for the CLI plugin, save `wasi-config.json` with clean absolute host paths:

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

Apply it and run again:

```sh
wago plugin config github.com/wago-org/wasi/p1 --file wasi-config.json
wago run command.wasm alpha beta
```

::: warning Check startup after a CLI configuration change
`wago plugin config` replaces the entire JSON object. Include every setting you want to keep, and run a small guest afterward to verify startup validation. Commit `wago.json` and `wago-lock.json` so your reviewed provider configuration stays reproducible. Running `wago plugin config <id>` without a value resets it to `{}`.
:::

Preview 1 commands can also be compiled into a [standalone executable](./cli/standalone).

## Where to go next

<CardGroup>
  <Card title="Run a WebAssembly component" href="./components" icon="→">
    Compile and call typed Component Model exports and bind ordinary Go host functions.
  </Card>
  <Card title="WASI previews and proposals" href="./wasi/proposals" icon="◇">
    Compare Preview 1, Preview 2, and Preview 3 and see how to enable each WASI proposal.
  </Card>
  <Card title="Filesystem, clocks, and random" href="./wasi/filesystem-and-cli" icon="✦">
    Configure confined preopens, deterministic clocks and random sources, and per-instance quotas.
  </Card>
  <Card title="HTTP and sockets" href="./wasi/http-and-sockets" icon="⇄">
    Serve WASI HTTP components, allowlist outbound HTTP, and configure socket and DNS policies.
  </Card>
</CardGroup>
