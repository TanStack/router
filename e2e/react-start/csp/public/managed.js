window.recordScript?.(
  new URL(document.currentScript.src).search,
  document.currentScript.nonce,
)
document.currentScript.dataset.executed = ''
