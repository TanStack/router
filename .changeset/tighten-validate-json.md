---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
---

Tighten `ValidateJSON` in TanStack Router to mirror TanStack Start's `ValidateSerializable` pattern and prevent union distribution in `StructuralSharingOption`:

- Add a primitive fast path (`string`, `number`, `boolean`, `bigint`, `symbol`, `null`, `undefined`, `void`) and dedicated array handling so recursive types through arrays and records validate without excessive stack depth.
- Replace the bare `'Function is not serializable'` string literal with an exported branded `JSONValidationError<TMessage>` interface that includes actionable `set structuralSharing: false` guidance.
- Reject non-plain built-ins (`Date`, `RegExp`, `Map`/`ReadonlyMap`, `Set`/`ReadonlySet`, `WeakMap`, `WeakSet`, `Promise`/`PromiseLike`, `ArrayBuffer`, `ArrayBufferView`), `unknown`, and bare `object` with concise `JSONValidationError` diagnostics instead of `'Function is not serializable'`, `never`, or expanded per-method mapped errors, and newly reject callable objects with properties, constructors, and classes with only private or protected members.
- Newly accept `any`, `{}` and empty interfaces (including empty route search, params, and `ParsedLocation<{}>`), branded primitives, and recursive JSON unions through arrays and records while continuing to accept phantom-branded objects.
- Fix `StructuralSharingOption` in `@tanstack/react-router` to check `[TSelected] extends [ValidateJSON<TSelected>]` without distributing over unions, so mixed unions containing an invalid member (for example `Date | null` or `string | (() => void)`) constrain `structuralSharing` to `false` (required when `defaultStructuralSharing: true`) instead of allowing `structuralSharing: true`, and `never` does not collapse the options type to `never`.
