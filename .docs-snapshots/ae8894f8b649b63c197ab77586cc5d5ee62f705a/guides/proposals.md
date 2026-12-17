---
description: Inspect, enable, and configure core WebAssembly proposals in Wago via the CLI, wago.json, and Go build tags.
---

# Core WebAssembly proposals

Wago ships with Core 3 WebAssembly proposals enabled by default on supported targets, and lets you select a narrower Core release or toggle individual proposals per project, per command, or at Go compile time.

## Inspect active proposals

Check which WebAssembly proposals are enabled in your current Wago configuration:

```sh
wago config list
```

Under **WebAssembly features**, Wago reports the effective state (`on` or `off`) of each proposal.

In a Go application that embeds Wago, inspect what the linked library supports at runtime:

```go
fmt.Println(wago.SupportedFeatures())
```

## Supported proposals

<ComparisonTable :columns="['Setting key', 'Default', 'Core release']">
  <ComparisonRow feature="Bulk memory operations" :values="['bulk-memory-operations', 'on', 'Core 2.0']" />
  <ComparisonRow feature="Multi-value" :values="['multi-value', 'on', 'Core 2.0']" />
  <ComparisonRow feature="Mutable globals" :values="['mutable-global', 'on', 'Core 2.0']" />
  <ComparisonRow feature="Non-trapping float-to-int" :values="['nontrapping-float-to-int-conversion', 'on', 'Core 2.0']" />
  <ComparisonRow feature="Reference types" :values="['reference-types', 'on', 'Core 2.0']" />
  <ComparisonRow feature="Sign-extension ops" :values="['sign-extension-ops', 'on', 'Core 2.0']" />
  <ComparisonRow feature="Fixed-width SIMD" :values="['simd', 'on', 'Core 2.0']" />
  <ComparisonRow feature="Extended const expressions" :values="['extended-const-expressions', 'on', 'Core 3.0']" />
  <ComparisonRow feature="Tail call" :values="['tail-call', 'on', 'Core 3.0']" />
  <ComparisonRow feature="Typed function references" :values="['typed-function-references', 'on', 'Core 3.0']" />
  <ComparisonRow feature="WasmGC" :values="['gc', 'on', 'Core 3.0']" />
  <ComparisonRow feature="Exception handling" :values="['exception-handling', 'on', 'Core 3.0']" />
  <ComparisonRow feature="Multi-memory" :values="['multi-memory', 'on', 'Core 3.0']" />
  <ComparisonRow feature="Memory64 & Table64" :values="['memory64 / table64', 'on', 'Core 3.0']" />
  <ComparisonRow feature="Wide arithmetic" :values="['wide-arithmetic', 'on', 'Core 3.0']" />
  <ComparisonRow feature="Compact imports" :values="['compact-imports', 'on', 'Proposal']" />
  <ComparisonRow feature="Relaxed SIMD" :values="['relaxed-simd', 'Core 3.0 build', 'Core 3.0']" />
</ComparisonTable>

Feature availability can vary by target architecture. See the live matrix on [wasm.fyi](https://wasm.fyi/features/?m=m1&lang=Go).

## Toggle proposals in the CLI

### Select a Core release for one command

Pass `--core 2` to enforce the strict WebAssembly Core 2.0 feature set, or `--core 3` for Core 3.0:

```sh
wago run --core 2 module.wasm
wago compile --core 2 module.wasm -o module
```

### Toggle individual proposals in a project

Inside a project initialized with `wago init --run`, toggle any proposal with `wago config set`:

```sh
wago config set features.simd off --local
wago config set features.gc on --local
wago config diff --local
```

This writes sparse overrides to `wago.json`:

```json
{
  "$schema": "https://wago.sh/v1/schema.json",
  "settings": {
    "features": {
      "simd": false,
      "gc": true
    }
  }
}
```

Reset an override to inherit the global or runtime default again:

```sh
wago config reset features.simd --local
```

## Compile smaller binaries with build profiles

When building a standalone executable or embedding Wago in Go, you can strip unused WebAssembly proposals at Go compile time using `settings.build` in `wago.json`:

```json
{
  "$schema": "https://wago.sh/v1/schema.json",
  "settings": {
    "build": {
      "core": "1.0",
      "features": {
        "bulk-memory-operations": true
      }
    }
  }
}
```

`build.core` accepts `"1.0"`, `"2.0"`, `"3.0"`, or `"auto"`. Proposal entries under `build.features` apply on top of the selected Core release.

For a Go application that imports `github.com/wago-org/wago`, pass the generated build tags to `go build`:

```sh
tags=$(wago config build-tags)
go build -trimpath -ldflags="-s -w" -tags "$tags" ./...
```

`wago compile` applies `settings.build` automatically when producing a [standalone executable](./cli/standalone).

## Proposals that live in plugins

Host-level standards and language extensions live outside the core WebAssembly instruction set as plugins:

- **WASI (Preview 1, Preview 2, Preview 3):** [`wago-org/wasi`](./wasi/proposals)
- **Component Model:** [`wago-org/component-model`](./components)
- **Custom instructions & SIMD extensions:** for example [`JairusSW/wide`](https://plugins.wago.sh) or your own plugin via [Custom instructions](./plugins/authoring/custom-instructions)
