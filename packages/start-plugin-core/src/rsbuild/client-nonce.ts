/// <reference types="@rsbuild/core/types" />

// Runs in the browser before the client entry. Rspack's runtime sets this
// nonce on the CSS and scripts of lazy chunks.
const nonce = document.querySelector<HTMLMetaElement>(
  'meta[property="csp-nonce"]',
)?.nonce

if (nonce) {
  import.meta.rspackNonce = nonce
}
