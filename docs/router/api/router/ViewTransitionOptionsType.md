---
id: ViewTransitionOptionsType
title: ViewTransitionOptions type
---

The `ViewTransitionOptions` type is used to define a
[viewTransition type](https://developer.chrome.com/docs/web-platform/view-transitions/same-document#view-transition-types).

```tsx
interface ViewTransitionOptions {
  types:
    | Array<string>
    | ((locationChangeInfo: {
        fromLocation?: ParsedLocation
        toLocation: ParsedLocation
        pathChanged: boolean
        hrefChanged: boolean
        hashChanged: boolean
        action?: HistoryAction
      }) => Array<string> | false)
}
```

## ViewTransitionOptions properties

The `ViewTransitionOptions` type accepts an object with a single property:

### `types` property

- Type: `Array<string> | ((locationChangeInfo: {
  fromLocation?: ParsedLocation
  toLocation: ParsedLocation
  pathChanged: boolean
  hrefChanged: boolean
  hashChanged: boolean
  action?: HistoryAction
}) => (Array<string> | false))`
- Required
- Either one of:
  - An array of strings that will be passed to the `document.startViewTransition({update, types}) call`
  - A function that accepts `locationChangeInfo` object and returns either:
    - An array of strings that will be passed to the `document.startViewTransition({update, types}) call`
    - or `false` to skip the view transition
- `action` is what the history did to get to the page: `'PUSH'`, `'REPLACE'`, `'BACK'`, `'FORWARD'` or `'GO'`. A redirect does not change it. It is `undefined` if the history did nothing, for example for the first page.

The [navigation guide](../../guide/navigation.md#view-transitions) has an example that tells Back from other navigations.
