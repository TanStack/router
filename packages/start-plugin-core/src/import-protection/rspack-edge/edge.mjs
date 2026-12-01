// Rspack's import-protection edge modules and mock runtime are this file with
// a query (`rspackEdgeModuleIds`): the loader builds each one's code from it.
// Its own `package.json` declares no `sideEffects`: an allowed edge's real
// module keeps its effects under an app that declares `sideEffects: false`.
export {}
