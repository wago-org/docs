---
description: Compile and call WebAssembly components from Go, bind ordinary Go functions as WIT host imports, and bound instance resources.
---

# Run a WebAssembly component

A WebAssembly component wraps one or more core Wasm modules behind typed WIT interfaces. Wago's optional [`github.com/wago-org/component-model`](https://github.com/wago-org/component-model) package decodes components, links their core-module graphs, and handles Canonical ABI lift and lower. Core-only Wago programs do not link it.

Here you will download a compiled component, call its typed export from Go, bind ordinary Go functions as host imports, and configure resource limits. You need [Go 1.22 or newer](https://go.dev/dl/).

## Set up a small project

Create a Go module and download the Component Model repository's small `adder.wasm` fixture:

```sh
mkdir component-walkthrough
cd component-walkthrough
go mod init example.com/component-walkthrough
go get github.com/wago-org/component-model
curl -fsSL https://raw.githubusercontent.com/wago-org/component-model/main/testdata/adder.wasm -o adder.wasm
```

::: info Canary Go API
The simplified `rt.Compile`, `component.Call[T]`, and `component.NewImports()` APIs shown in this guide require the updated Component Model API (after `v0.1.7`). Until the next tag is published, fetch it by commit:

```sh
go get github.com/wago-org/component-model@0203b76
```
:::

The fixture is already compiled. You do not need Rust or `wasm-tools` to run it.

## Compile and call an export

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
)

func main() {
	ctx := context.Background()
	wasm, err := os.ReadFile("adder.wasm")
	if err != nil {
		log.Fatal(err)
	}

	wagoRT := wago.NewRuntime()
	defer wagoRT.Close()

	rt, err := component.NewRuntime(ctx, wagoRT)
	if err != nil {
		log.Fatal(err)
	}

	comp, err := rt.Compile(ctx, wasm)
	if err != nil {
		log.Fatal(err)
	}
	defer comp.Close()

	sum, err := component.Call[uint32](ctx, comp, "component:adder/calc#add", uint32(2), uint32(3))
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("add(2, 3) = %d\n", sum)
}
```

Run it:

```sh
go run .
```

Expected output:

```text
add(2, 3) = 5
```

A few things to notice:

- `rt.Compile(ctx, wasm)` decodes the component once and reuses its compiled core modules across calls. Each `Call` creates a fresh, isolated instance.
- Interface exports use `"interface#member"` (here `"component:adder/calc#add"`). Top-level function exports use just their name (for example `"add"`).
- `component.Call[R](ctx, caller, export, args...)` unwraps a single typed result and works on both `*component.Component` and `*component.Instance`.
- Both synchronous and asynchronous exports use the same `Call` method. For a quick one-off call without compiling first, use `rt.Call(ctx, wasm, export, args...)`.

## Add host functions

When a component imports functions from the host, register ordinary Go functions on `component.NewImports()`—the same pattern used by `wago.NewImports()`. The linker reads the WIT signature straight from the component binary and checks your Go parameter and return types automatically:

```go
imports := component.NewImports()
imports.HostFunc("example:host/math@1.0.0", "increment", func(v uint32) uint32 {
	return v + 1
})
imports.HostFunc("example:host/log@1.0.0", "write", func(ctx context.Context, msg string) error {
	fmt.Println("guest:", msg)
	return nil
})

comp, err := rt.Compile(ctx, wasm, component.WithImports(imports))
```

`HostFunc` (and the single-function option `component.WithHostFunc`) accepts:

- Ordinary Go functions with an optional leading `context.Context`, any number of supported parameters (`bool`, `int8`..`int64`, `uint8`..`uint64`, `float32`, `float64`, `component.Char`, `string`, `[]byte`), and `()`, `error`, `R`, or `(R, error)` returns.
- Standalone function imports by passing `""` as the member name: `imports.HostFunc("adjust", "", fn)`.
- Low-level `component.HostFunc`, `component.InstanceHostFunc`, or `component.AsyncHostFunc` callbacks when you need composite WIT types, streams, futures, or per-instance state.

If an interface has several functions or resources, group them with `imports.Interface`:

```go
imports := component.NewImports()
imports.Interface("example:host/math@1.0.0").
	HostFunc("add", func(a, b uint32) uint32 { return a + b }).
	HostFunc("sub", func(a, b uint32) uint32 { return a - b })

comp, err := rt.Compile(ctx, wasm, component.WithImports(imports))
```

::: info Strict imports by default
Missing host imports fail closed before guest code runs. If you intentionally want to instantiate a component without binding unused imports, pass `component.WithAllowUnboundImports()`.
:::

## Make multiple calls on one instance

`comp.Call` creates a fresh instance every time. When you want multiple calls to share guest state, pass per-call host imports, or work with returned streams, futures, or resources, use `WithInstance`. The instance closes automatically when the callback returns:

```go
err = comp.WithInstance(ctx, func(in *component.Instance) error {
	a, err := component.Call[uint32](ctx, in, "step", uint32(1))
	if err != nil {
		return err
	}
	b, err := component.Call[uint32](ctx, in, "step", a)
	if err != nil {
		return err
	}
	fmt.Println("after two steps:", b)
	return nil
})
```

Inside a tight loop calling an interface member, `in.CallExport(ctx, "component:adder/calc", "add", uint32(2), uint32(3))` avoids concatenating `"interface#member"` on every call.

You can also inspect what a compiled component imports and exports before instantiating it:

```go
fmt.Println("imports:", comp.Imports())
fmt.Println("exports:", comp.Exports())
```

## Run a Preview 2 command

If your component targets WASI Preview 2 or Preview 3, you do not need to wire WASI interfaces by hand. Use [`github.com/wago-org/wasi`](./wasi), which links the WASI world and detects the preview from the binary.

Try it with the WASI repository's precompiled Rust Preview 2 smoke component:

```sh
go get github.com/wago-org/wasi@744017d
curl -fsSL https://raw.githubusercontent.com/wago-org/wasi/main/p2/testdata/rust_smoke.component.wasm -o p2-smoke.wasm
```

Run it from Go:

```go
wasm, err := os.ReadFile("p2-smoke.wasm")
if err != nil {
	log.Fatal(err)
}

err = wasi.Run(ctx, rt, wasm,
	wasi.WithArgs("rust-smoke", "alpha", "beta"),
	wasi.WithEnv("WAGO_FLAVOR", "docs"),
	wasi.WithStdin(strings.NewReader("hello stdin")),
	wasi.WithStdout(os.Stdout),
	wasi.WithStderr(os.Stderr),
)
```

Expected output:

```text
args=alpha,beta;env=docs;stdin=hello stdin;map=2;clock=true
```

Read the [WASI proposals overview](./wasi/proposals) for Preview 2 and Preview 3 capabilities including filesystem confinement, HTTP servers, sockets, and native async streams.

## Bound resources and memory

The Component Model runtime applies conservative limits by default:

- **Core instances and linear memory:** configure runtime-wide ceilings with `component.WithMaxInstances(n)` and `component.WithMaxMemory(bytes)` on `NewRuntime`.
- **Live handles:** each instance defaults to 4,096 live handles (resources, streams, futures, and subtasks). Change it per component or instance with `component.WithMaxHandles(n)`.
- **Canonical ABI transfers:** lifting guest values into Go memory is bounded to 64 MiB per transfer so aliased guest pointers cannot trigger unbounded host allocations.

```go
wagoRT := wago.NewRuntime()
defer wagoRT.Close()

rt, err := component.NewRuntime(ctx, wagoRT,
	component.WithMaxInstances(16),
	component.WithMaxMemory(256 << 20),
)
```

## Consume from another Wago plugin

If you are authoring a Wago plugin rather than embedding directly in Go, declare `component.Contract` in your `PluginDefinition` and lease `component.Service` through `plugin.Require`:

```go
func (p *myPlugin) Register(reg *wago.Registrar) error {
	var err error
	p.components, err = plugin.Require(reg, component.Contract)
	return err
}

func (p *myPlugin) run(ctx context.Context, wasm []byte) error {
	return p.components.With(func(service component.Service) error {
		return service.WithInstance(ctx, wasm, func(in *component.Instance) error {
			_, err := in.Call(ctx, "run")
			return err
		})
	})
}
```

For the underlying dependency and contract lifecycle, continue with [Contracts and dependencies](./plugins/authoring/contracts).

## Where to go next

<CardGroup>
  <Card title="WASI previews and proposals" href="./wasi/proposals" icon="→">
    Choose between Preview 1, Preview 2, and Preview 3 and see every supported WASI proposal.
  </Card>
  <Card title="Preview 3 and async components" href="./wasi/preview3-async" icon="⚡">
    Run Preview 3 async streams, HTTP handlers, and custom WASI components.
  </Card>
  <Card title="HTTP and sockets" href="./wasi/http-and-sockets" icon="⇄">
    Serve WASI HTTP components and configure outbound HTTP, TCP, UDP, and DNS policies.
  </Card>
  <Card title="Core WebAssembly proposals" href="./proposals" icon="⚙">
    Enable and configure SIMD, WasmGC, Exception Handling, Tail Call, Memory64, and more.
  </Card>
</CardGroup>
