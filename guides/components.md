---
description: Compile and call WebAssembly components from Go, bind ordinary Go functions as WIT host imports, and configure limits and security defaults.
---

# Run a WebAssembly component

[`github.com/wago-org/component-model`](https://github.com/wago-org/component-model) is Wago's optional WebAssembly Component Model runtime. It decodes components, links embedded core modules, implements Canonical ABI lift and lower, and executes both synchronous and asynchronous components. Core-only Wago programs do not link it.

## Install

```sh
go get github.com/wago-org/component-model
```

Or add the plugin to a Wago CLI project:

```sh
wago add github.com/wago-org/component-model
```

## Quick start

Start a `Runtime`, compile a `.wasm` component once, and call its exports:

```go
rt, err := component.NewRuntime(ctx)
if err != nil {
    return err
}
defer rt.Close()

comp, err := rt.Compile(ctx, wasm)
if err != nil {
    return err
}
defer comp.Close()

sum, err := component.Call[uint32](ctx, comp, "component:adder/calc#add", uint32(2), uint32(3))
fmt.Printf("add(2, 3) = %d\n", sum)
```

- `comp.Call(ctx, export, args...)` creates a fresh instance per call, reuses the compiled code, and handles both synchronous and asynchronous exports.
- Use `"interface#member"` to call a function exported inside an interface (for example `"component:adder/calc#add"`).
- `component.Call[R](ctx, caller, export, args...)` unwraps a single typed result and works on both `*component.Component` and `*component.Instance`.
- For one-off calls without compiling first, call `rt.Call(ctx, wasm, "add", uint32(2), uint32(3))`.

## Add host functions

Pass ordinary Go functions with `component.Func`. The linker reads the WIT signature directly from the component binary and verifies parameter and return types automatically:

```go
comp, err := rt.Compile(ctx, wasm,
    component.Func("example:host/math@1.0.0", "increment", func(v uint32) uint32 {
        return v + 1
    }),
    component.Func("example:host/log@1.0.0", "write", func(ctx context.Context, msg string) error {
        fmt.Println(msg)
        return nil
    }),
)
```

`component.Func` accepts:

- **Ordinary Go functions** with an optional leading `context.Context`, any number of supported parameters (`bool`, `int8`..`int64`, `uint8`..`uint64`, `float32`, `float64`, `component.Char`, `string`, `[]byte`), and `()`, `error`, `R`, or `(R, error)` returns.
- **Standalone function imports** by passing `""` as the member name: `component.Func("adjust", "", fn)`.
- **Raw handlers** (`component.HostFunc`, `component.InstanceHostFunc`, `component.AsyncHostFunc`) for composite WIT types, streams, futures, or instance state.

Group multiple members of the same interface with `component.Interface`:

```go
mathHost := component.Interface("example:host/math@1.0.0").
    Func("add", func(a, b uint32) uint32 { return a + b }).
    Func("sub", func(a, b uint32) uint32 { return a - b }).
    Build()

comp, err := rt.Compile(ctx, wasm, mathHost)
```

## Multiple calls on one instance

Use `WithInstance` to make multiple calls against the same guest state, pass per-call host imports, or work with returned streams, futures, or resources. The instance closes automatically when the callback returns:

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
    fmt.Println(b)
    return nil
})
```

For interface members inside a hot loop, `in.CallExport(ctx, "component:adder/calc", "add", uint32(2), uint32(3))` avoids string concatenation on each call.

## Inspect a component

Inspect a compiled component's imports and exports without instantiating it:

```go
imports := comp.Imports()             // top-level imports
members := comp.ImportMembers("host") // members of an imported interface
exports := comp.Exports()             // top-level export names
ifaces  := comp.InterfaceExports()    // exported WIT interfaces
```

## Run a Preview 2 command

To run WASI Preview 2 or Preview 3 command components, use [`github.com/wago-org/wasi`](./wasi). It wires the WASI interfaces and auto-detects the preview:

```go
err := wasi.Run(ctx, wasm,
    wasi.Args("command.wasm", "alpha", "beta"),
    wasi.Env("WAGO_FLAVOR", "docs"),
    wasi.InheritStdio(),
)
```

See the [WASI guide](./wasi) for directories, HTTP handlers, networking policies, and custom WASI components.

## Limits and security defaults

The Component Model runtime fails closed by default:

- **Strict host imports:** missing host imports fail before guest code runs. Pass `component.AllowUnboundImports()` only when intentionally instantiating a component with unused imports.
- **Anti-amplification load budget:** Canonical ABI lifts cap materialized host memory at 64 MiB per transfer, preventing aliased-pointer OOM attacks.
- **Handle table limit:** each instance defaults to 4,096 live handles (resources, streams, futures, and subtasks). Override with `component.MaxHandles(n)`.
- **Core instance and memory limits:** cap live core instances and combined declared maximum linear memory on the runtime:

```go
rt, err := component.NewRuntime(ctx,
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

For the underlying dependency and contract lifecycle, read [Contracts and dependencies](./plugins/authoring/contracts).
