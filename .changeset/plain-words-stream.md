---
'@tanstack/router-core': patch
---

Make the HTML of streamed text smaller. When a chunk ended inside a character, the whole chunk was sent as base64. Now only the bytes of that character are. Pages with server components in Chinese, Japanese or Korean get about 16% smaller, or 20 to 25% after gzip.
