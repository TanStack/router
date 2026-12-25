---
'@tanstack/router-core': patch
'@tanstack/start-plugin-core': patch
'@tanstack/start-server-core': patch
---

Fix streamed pages that ignored clicks in Safari until the whole page had arrived. Safari 27.3 did this on almost every visit, older versions rarely. The app now starts right after the first frame, so cached pages also paint earlier in Chrome and Firefox.
