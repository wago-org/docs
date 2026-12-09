---
description: Serve WASI Preview 2 and Preview 3 HTTP components, allowlist outbound HTTP requests, and configure WASI sockets and DNS policies.
---

# HTTP and sockets

All networking in Wago's WASI runtime is **denied by default**: a guest cannot open TCP/UDP sockets, resolve DNS names, or make outbound HTTP requests unless you grant an explicit policy.

This guide shows how to serve an incoming WASI HTTP component with Go's `net/http`, allowlist outbound HTTP requests, chain Preview 3 HTTP middleware, and configure raw socket and DNS policies.

## Serve an incoming WASI HTTP component

`wasi.NewHTTPHandler` wraps a WASI Preview 2 (`wasi:http/incoming-handler@0.2`) or Preview 3 (`wasi:http/handler@0.3`) component as a standard Go `http.Handler`. It compiles the component once and creates a fresh, isolated instance for every request.

Download the precompiled Preview 3 HTTP handler fixture and run a local server:

```sh
mkdir wasi-http
cd wasi-http
go mod init example.com/wasi-http
go get github.com/wago-org/wasi@ea16f6b
curl -fsSL https://raw.githubusercontent.com/wago-org/wasi/main/p3/testdata/http_server.wasm -o http_server.wasm
```

Save `main.go`:

```go
package main

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"net/netip"
	"os"
	"time"

	component "github.com/wago-org/component-model"
	"github.com/wago-org/wago"
	"github.com/wago-org/wasi"
)

func main() {
	ctx := context.Background()
	wasm, err := os.ReadFile("http_server.wasm")
	if err != nil {
		log.Fatal(err)
	}

	wagoRT := wago.NewRuntime()
	defer wagoRT.Close()

	rt, err := component.NewRuntime(ctx, wagoRT)
	if err != nil {
		log.Fatal(err)
	}

	handler, err := wasi.NewHTTPHandler(ctx, rt, wasm)
	if err != nil {
		log.Fatal(err)
	}
	defer handler.Close()

	listener, err := wasi.ListenTCP(netip.MustParseAddrPort("127.0.0.1:8080"))
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("Serving on http://%s\n", listener.Addr())

	server := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
	}
	log.Fatal(server.Serve(listener))
}
```

Start the server and send a request from another terminal:

```sh
go run .
```

```sh
curl -i http://127.0.0.1:8080/hello
```

Expected response body:

```text
hello from Preview 3
```

Always call `handler.Close()` on shutdown: it rejects new requests, waits for in-flight requests to finish, and releases compiled code.

## Allow outbound HTTP requests

Outbound HTTP (`wasi:http/outgoing-handler` in Preview 2 and `wasi:http/client` in Preview 3) is denied until you pass a transport with `wasi.WithHTTPClient`.

Use `wasi.NewHTTPTransport` to build a policy-enforcing `http.RoundTripper` that restricts resolved IP/port targets and DNS lookups:

```go
transport, err := wasi.NewHTTPTransport(
	wasi.WithTransportTCP(netip.MustParseAddrPort("127.0.0.1:9000")),
)
if err != nil {
	log.Fatal(err)
}
defer transport.CloseIdleConnections()

handler, err := wasi.NewHTTPHandler(ctx, rt, wasm,
	wasi.WithHTTPClient(transport),
)
```

For components that resolve hostnames before connecting, supply an allowlisted DNS callback with `wasi.WithTransportDNS`:

```go
transport, err := wasi.NewHTTPTransport(
	wasi.WithTransportDNS(func(ctx context.Context, host string) ([]netip.Addr, error) {
		if host != "api.internal" {
			return nil, fmt.Errorf("host %q not allowed", host)
		}
		return []netip.Addr{netip.MustParseAddr("127.0.0.1")}, nil
	}),
	wasi.WithTransportTCP(netip.MustParseAddrPort("127.0.0.1:9000")),
)
```

`WithHTTPClient` also works with `wasi.Run`, `wasi.NewCommand`, and `wasi.NewComponent` for CLI commands that make outbound HTTP calls.

## Forward upstream in Preview 3 middleware

Preview 3 HTTP middleware components both export `wasi:http/handler@0.3` and import `wasi:http/handler@0.3` to forward requests upstream. Supply the upstream `http.RoundTripper` with `wasi.WithHTTPNext`:

```go
handler, err := wasi.NewHTTPHandler(ctx, rt, middlewareWasm,
	wasi.WithHTTPNext(upstreamTransport),
)
```

Without `WithHTTPNext`, upstream forwarding is denied fail-closed.

## Allow raw sockets and DNS

For guests that use `wasi:sockets/tcp`, `wasi:sockets/udp`, or `wasi:sockets/ip-name-lookup` directly:

- **Allow specific TCP endpoints:** `wasi.WithAllowTCP(addrs...)`
- **Custom TCP/UDP policy:** `wasi.WithSocketPolicy(fn)` to inspect each connect/bind/send operation and return whether it is allowed
- **Explicit DNS resolver:** `wasi.WithDNS(fn)` to resolve allowed hostnames and reject all others

```go
err = wasi.Run(ctx, rt, wasm,
	wasi.WithAllowTCP(netip.MustParseAddrPort("127.0.0.1:6379")),
	wasi.WithDNS(func(ctx context.Context, name string) ([]netip.Addr, error) {
		if name == "cache.local" {
			return []netip.Addr{netip.MustParseAddr("127.0.0.1")}, nil
		}
		return nil, fmt.Errorf("dns denied for %q", name)
	}),
	wasi.WithInheritStdio(),
)
```

::: warning Avoid ambient DNS or wildcard socket policies
Because DNS results can point to loopback or link-local metadata addresses, validate both hostnames (in `WithDNS`) and resolved `netip.AddrPort` targets (in `WithAllowTCP` or `WithSocketPolicy`).
:::

Next, explore [Preview 3 and async components](./preview3-async) or [Core WebAssembly proposals](../proposals).
