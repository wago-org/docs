---
description: Configure WASI filesystem preopens, deterministic clocks and random sources, and per-instance resource limits in Wago.
---

# CLI, filesystem, clocks, and random

Every WASI run starts isolated: no host directories are visible, stdin is EOF, stdout and stderr are discarded, and the environment is empty. This guide walks through granting confined filesystem access, controlling clocks and randomness for deterministic runs, and bounding per-instance resource quotas.

You need [Go 1.22 or newer](https://go.dev/dl/).

## Grant a read-only directory

Download the WASI repository's precompiled read-only preopen command and create a small data file:

```sh
mkdir wasi-fs
cd wasi-fs
go mod init example.com/wasi-fs
go get github.com/wago-org/wasi@ea16f6b
mkdir data
printf 'hello from host\n' > data/message.txt
curl -fsSL https://raw.githubusercontent.com/wago-org/wasi/main/examples/read-only-preopen/command.wasm -o read-only.wasm
```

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
	wasm, err := os.ReadFile("read-only.wasm")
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
		wasi.WithArgs("read-only-preopen"),
		wasi.WithReadOnlyDir("./data", "/data"),
	)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println("Opened /data/message.txt for reading. Write access was denied.")
}
```

Run it:

```sh
go run .
```

Expected output:

```text
Opened /data/message.txt for reading. Write access was denied.
```

The guest opens `/data/message.txt` for reading and verifies that attempting to write under `/data` is rejected.

## Fine-grained mount rights

Choose the mount option that matches the narrowest access your guest needs:

- `wasi.WithReadOnlyDir(hostDir, guestPath)` grants read-only access.
- `wasi.WithReadWriteDir(hostDir, guestPath)` grants read, write, and directory mutation rights.
- `wasi.WithMount(wasi.Preopen{...})` sets `Read`, `Write`, and `MutateDirectory` independently:

```go
err = wasi.Run(ctx, rt, wasm,
	wasi.WithMount(wasi.Preopen{
		HostPath:        "/absolute/path/to/uploads",
		GuestPath:       "/uploads",
		Read:            true,
		Write:           true,
		MutateDirectory: false, // allow overwriting existing files, deny creating/deleting entries
	}),
	wasi.WithInitialCWD("/uploads"),
)
```

`WithReadOnlyDir` and `WithReadWriteDir` resolve relative host paths to absolute paths automatically. `WithMount` expects clean absolute paths for both `HostPath` and `GuestPath`.

Wago confines every lookup inside the mounted root using Linux `openat2`/`RESOLVE_BENEATH`, macOS pinned-parent `O_NOFOLLOW` descriptor walks, and Windows root-relative NT handles. Path `..` traversal and symlinks pointing outside the mount cannot escape.

::: info Go `GOOS=wasip1` guests
Go's `GOOS=wasip1` standard library requests inheriting write rights in `path_open` even for read-only opens. If a Go Preview 1 guest hits `Capabilities insufficient` on a read-only mount, grant `wasi.WithReadWriteDir` or compile the guest for WASI Preview 2.
:::

## Deterministic clocks and random sources

By default, WASI clocks read the host clock (`time.Now`) and WASI random interfaces read from `crypto/rand`. For reproducible tests or sandboxed execution, override them per run:

```go
fixedTime := time.Date(2026, time.January, 15, 12, 0, 0, 0, time.UTC)
deterministicRand := strings.NewReader("0123456789abcdef0123456789abcdef")

err = wasi.Run(ctx, rt, wasm,
	wasi.WithWallClock(func() time.Time { return fixedTime }),
	wasi.WithTimezone(time.UTC),
	wasi.WithRandom(deterministicRand),
	wasi.WithInheritStdio(),
)
```

- `wasi.WithWallClock(fn)` backs `wasi:clocks/wall-clock` (and Preview 1 `clock_time_get` realtime).
- `wasi.WithTimezone(loc)` backs `wasi:clocks/timezone`.
- `wasi.WithRandom(r)` backs `wasi:random/random`, `wasi:random/insecure`, and Preview 1 `random_get`.

## Bound per-instance resource quotas

Wago bounds descriptors, streams, directory streams, pollables, and aggregate buffers by default so a guest cannot exhaust host file descriptors or memory. Tighten or adjust these limits with `wasi.WithLimits` (Preview 2/3) or `wasi.WithPreview1Limits` (Preview 1):

```go
wagoRT := wago.NewRuntime()
defer wagoRT.Close()

rt, err := component.NewRuntime(ctx, wagoRT,
	component.WithMaxInstances(8),
	component.WithMaxMemory(64 << 20), // 64 MiB
)
if err != nil {
	return err
}

err = wasi.Run(ctx, rt, wasm,
	wasi.WithReadOnlyDir("./data", "/data"),
	wasi.WithLimits(wasi.Limits{
		MaxDescriptors:          64,
		MaxStreams:              64,
		MaxDirectoryStreams:     16,
		MaxAggregateBufferBytes: 1 << 20, // 1 MiB
	}),
)
```

For CLI projects, the same filesystem and quota settings can be applied through `wago plugin config github.com/wago-org/wasi/p1` (or `/p2`, `/p3`); see [Run from the Wago CLI](../wasi#run-from-the-wago-cli).

Next, configure [HTTP and sockets](./http-and-sockets) or try [Preview 3 and async components](./preview3-async).
