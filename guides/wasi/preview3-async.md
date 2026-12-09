---
description: Run WASI Preview 3 async commands, combine WASI with custom WIT host functions, and write async Component Model host imports in Go.
---

# Preview 3 and async components

WASI Preview 3 (`0.3`) builds on the Component Model Async proposal, replacing Preview 2 pollables with native `stream<T>` and `future<T>` handles and asynchronous exports.

Wago's `github.com/wago-org/wasi` and `github.com/wago-org/component-model` packages execute both synchronous and asynchronous components through the same `Run`, `Call`, and `NewHTTPHandler` entry points.

## Run a Preview 3 async command

Download the precompiled Preview 3 stdio component (which reads from a `wasi:cli/stdin@0.3` async stream and writes to `wasi:cli/stdout@0.3`):

```sh
mkdir wasi-p3
cd wasi-p3
go mod init example.com/wasi-p3
go get github.com/wago-org/wasi@ea16f6b
curl -fsSL https://raw.githubusercontent.com/wago-org/wasi/main/p3/testdata/stdio.wasm -o p3-stdio.wasm
```

Save `main.go`:

```go
package main

import (
	"bytes"
	"context"
	"fmt"
	"log"
	"os"
	"strings"

	component "github.com/wago-org/component-model"
	"github.com/wago-org/wago"
	"github.com/wago-org/wasi"
)

func main() {
	ctx := context.Background()
	wasm, err := os.ReadFile("p3-stdio.wasm")
	if err != nil {
		log.Fatal(err)
	}

	wagoRT := wago.NewRuntime()
	defer wagoRT.Close()

	rt, err := component.NewRuntime(ctx, wagoRT)
	if err != nil {
		log.Fatal(err)
	}

	var stdout bytes.Buffer
	err = wasi.Run(ctx, rt, wasm,
		wasi.WithArgs("p3-stdio"),
		wasi.WithStdin(strings.NewReader("hello p3")),
		wasi.WithStdout(&stdout),
	)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println("stdout:", stdout.String())
}
```

Run it:

```sh
go run .
```

Expected output:

```text
stdout: hello p3
```

`wasi.Run` detects `wasi:cli/run@0.3` from the component's exports automatically and wires Preview 3 async streams, clocks, filesystem, and networking.

## Mix WASI with custom WIT host functions

Many real components import WASI interfaces alongside your own application WIT interfaces. Use `wasi.NewComponent` to link WASI automatically and add your Go host functions with `wasi.WithHostFunc` (for one function) or `wasi.WithImports` (for a `component.Imports` bundle).

Download the `report-clock.wasm` fixture, which reads WASI's monotonic clock resolution and reports it back through a custom `app#report-resolution` host import:

```sh
curl -fsSL https://raw.githubusercontent.com/wago-org/wasi/main/testdata/report-clock.wasm -o report-clock.wasm
```

Replace `main.go`:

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
	wasm, err := os.ReadFile("report-clock.wasm")
	if err != nil {
		log.Fatal(err)
	}

	wagoRT := wago.NewRuntime()
	defer wagoRT.Close()

	rt, err := component.NewRuntime(ctx, wagoRT)
	if err != nil {
		log.Fatal(err)
	}

	comp, err := wasi.NewComponent(ctx, rt, wasm,
		wasi.WithHostFunc("app", "report-resolution", func(resolution uint64) {
			fmt.Printf("monotonic clock resolution: %d ns\n", resolution)
		}),
	)
	if err != nil {
		log.Fatal(err)
	}
	defer comp.Close()

	resolution, err := component.Call[uint64](ctx, comp, "report-clock")
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("returned resolution: %d ns\n", resolution)
}
```

Run it:

```sh
go run .
```

Expected output:

```text
monotonic clock resolution: 1 ns
returned resolution: 1 ns
```

## Write async host functions

When a component imports a function that should yield or block on Go I/O without blocking the Component Model scheduler, register a `component.AsyncHostFunc` on `component.NewImports()`:

```go
imports := component.NewImports()
imports.HostFunc("example:app/fetch@0.1.0", "wait", component.AsyncHostFunc(
	func(ctx context.Context, in *component.Instance, args []component.Value) ([]component.Value, error) {
		select {
		case <-time.After(10 * time.Millisecond):
			return []component.Value{uint32(1)}, nil
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	},
))

comp, err := rt.Compile(ctx, wasm, component.WithImports(imports))
```

Respect `ctx.Done()` inside async host functions so guest cancellation and deadlines unwind cleanly.

## Run Preview 3 from the Wago CLI

For CLI projects that run Preview 3 commands directly:

```sh
wago init --run
wago add wago-org/wasi/p3
wago run p3-stdio.wasm
```

Adding `wago-org/wasi/p3` pulls in `github.com/wago-org/component-model` automatically and binds its runtime Contract. See [HTTP and sockets](./http-and-sockets) for Preview 3 HTTP handlers and middleware, or [Core WebAssembly proposals](../proposals) for core Wasm feature flags.
