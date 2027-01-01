# @tanstack/react-start-rsc

## 0.2.0-next.0

### Minor Changes

- [#9507](https://github.com/TanStack/router/pull/9507) [`35bb219`](https://github.com/TanStack/router/commit/35bb219ad7a6d797a003a60d62960834d44e7f58) - TanStack Router and TanStack Start v2.

### Patch Changes

- [#9501](https://github.com/TanStack/router/pull/9501) [`fba7683`](https://github.com/TanStack/router/commit/fba76830906cc0eaf9c4bd965736143513d4f7a1) - React no longer logs "This library called use() to suspend in a previous render but did not call use() when it finished" in development when a server component finishes decoding after its first render.

- Updated dependencies [[`778eaf0`](https://github.com/TanStack/router/commit/778eaf0d0d1e4021cb1e270679f150ec0144ca39), [`bc968cd`](https://github.com/TanStack/router/commit/bc968cd060f5dc3239db11be523bbcb1c1078ce8), [`0fdacb5`](https://github.com/TanStack/router/commit/0fdacb55fd4096a38e37b5b753675afa59c3ac46), [`ec91b8b`](https://github.com/TanStack/router/commit/ec91b8b2d62653a589882ce300582c8d967ac2f3), [`4de16eb`](https://github.com/TanStack/router/commit/4de16ebc94e56efe18de6564181f503bcdb27698), [`35bb219`](https://github.com/TanStack/router/commit/35bb219ad7a6d797a003a60d62960834d44e7f58), [`572cb8e`](https://github.com/TanStack/router/commit/572cb8e9e21ce9300aa94124b5f2860899baa796)]:
  - @tanstack/router-core@2.0.0-next.0
  - @tanstack/react-router@2.0.0-next.0
  - @tanstack/start-plugin-core@2.0.0-next.0
  - @tanstack/router-utils@2.0.0-next.0
  - @tanstack/start-client-core@2.0.0-next.0
  - @tanstack/start-fn-stubs@2.0.0-next.0
  - @tanstack/start-storage-context@2.0.0-next.0

## 0.1.72

### Patch Changes

- [#9367](https://github.com/TanStack/router/pull/9367) [`11a074d`](https://github.com/TanStack/router/commit/11a074d83a5bb4dc12ee9e57514fb223427c38f9) - Build with `tsdown` instead of Vite. The public JavaScript and type exports stay the same.

- Updated dependencies [[`11a074d`](https://github.com/TanStack/router/commit/11a074d83a5bb4dc12ee9e57514fb223427c38f9)]:
  - @tanstack/react-router@1.172.1
  - @tanstack/router-core@1.173.1
  - @tanstack/router-utils@1.163.1
  - @tanstack/start-client-core@1.170.42
  - @tanstack/start-fn-stubs@1.162.1
  - @tanstack/start-plugin-core@1.173.3
  - @tanstack/start-storage-context@1.167.44

## 0.1.71

### Patch Changes

- [#9362](https://github.com/TanStack/router/pull/9362) [`037c31f`](https://github.com/TanStack/router/commit/037c31fe5bc6ac4b353dbd362c72ed03755f40a5) - Fix type errors in the published declarations that TypeScript 7.1 reports with `skipLibCheck: false`, and give `renderToReadableStream` from `@tanstack/react-start/rsc` its type instead of `any`.

- Updated dependencies [[`942ccc4`](https://github.com/TanStack/router/commit/942ccc45d5d47ecf383b39fc55904af72eab3056), [`b470189`](https://github.com/TanStack/router/commit/b470189e214885a800f01460f0593b0cbf9b025e), [`08effc9`](https://github.com/TanStack/router/commit/08effc9e63bb8c614be88e602d4b661be9a6d1f6), [`0040662`](https://github.com/TanStack/router/commit/00406620b20b0cbce778da6bedda6bf2421d6bb3), [`3027947`](https://github.com/TanStack/router/commit/302794735f7c67b6d3450b0a41cfe5b45123aef8), [`eab3314`](https://github.com/TanStack/router/commit/eab3314cc3de63f3170ac99f447b0246e2e8766b), [`4bfe764`](https://github.com/TanStack/router/commit/4bfe764d73f402bb4600ce11d662a203159a1428), [`303725d`](https://github.com/TanStack/router/commit/303725d541469e606d594668fa664c202c43ca55), [`cf22d3f`](https://github.com/TanStack/router/commit/cf22d3f18ca52f967a08e1823cdf0612bcf38cf0), [`f6fff0a`](https://github.com/TanStack/router/commit/f6fff0ae3b1ad3a673d707631118da9022810bc2), [`5f653de`](https://github.com/TanStack/router/commit/5f653de7251d27e31737b36735ea93a15af89f85), [`1d19681`](https://github.com/TanStack/router/commit/1d19681b89bbbcfcf21d58e32051f9e0ee523faa), [`1739ee6`](https://github.com/TanStack/router/commit/1739ee61df3194adccca4d48a66b0dfcb45291ed), [`94e806f`](https://github.com/TanStack/router/commit/94e806f27baf390ccce70662980f2119a8fc418b), [`0bd6ca6`](https://github.com/TanStack/router/commit/0bd6ca632bc1b200024c89adc645d24e56d94178), [`3135a49`](https://github.com/TanStack/router/commit/3135a4989a26f8d8bb00d0638ff17f0fbc05f2b6), [`9e73876`](https://github.com/TanStack/router/commit/9e738761fb5c23dd9423ceb4ca5b61fde68e36b2), [`284823d`](https://github.com/TanStack/router/commit/284823d65a419a86b49c8ed8b380c7e91be07c9b), [`7c5faf2`](https://github.com/TanStack/router/commit/7c5faf24591be9a53c68c5c53b27d295a7286271), [`c184cce`](https://github.com/TanStack/router/commit/c184cceb2eba3fdecc6e12fccc419c3e4de065e4), [`546da23`](https://github.com/TanStack/router/commit/546da23625b306888d915f49835b4c8cb5f0084b), [`cf64f1f`](https://github.com/TanStack/router/commit/cf64f1f379040f538526fc582363ac52db935076), [`ede75be`](https://github.com/TanStack/router/commit/ede75be002a6fdf18a056845b77500d45d35d802), [`448832e`](https://github.com/TanStack/router/commit/448832ed3bb8b586debc00acf96529d56e84544c), [`72a6e11`](https://github.com/TanStack/router/commit/72a6e11791cc4fee84f718547ac55a32bbc22ab7), [`e7fc948`](https://github.com/TanStack/router/commit/e7fc948baeb90ee4e1769cb42694ab4e16d6175b), [`dcfb187`](https://github.com/TanStack/router/commit/dcfb187c5ba841fd3404fa56dfb3cfd5b0bb15e6), [`dcfb187`](https://github.com/TanStack/router/commit/dcfb187c5ba841fd3404fa56dfb3cfd5b0bb15e6), [`de38cf9`](https://github.com/TanStack/router/commit/de38cf917638c14319e0707e89adc9b06c3714c0), [`0e69851`](https://github.com/TanStack/router/commit/0e6985197296b7a6a0a66ff5b52e78bff5643be0), [`50f9be6`](https://github.com/TanStack/router/commit/50f9be67b882cf4922cec9e9f0bef099dd237920), [`46f038e`](https://github.com/TanStack/router/commit/46f038ee1c5e6f77e405ab988379bd10e172ef7e), [`3b01780`](https://github.com/TanStack/router/commit/3b01780f2ac1def011fdcc57a46355d5f887b9e3), [`037c31f`](https://github.com/TanStack/router/commit/037c31fe5bc6ac4b353dbd362c72ed03755f40a5), [`68ea0b6`](https://github.com/TanStack/router/commit/68ea0b6e3a8463d1f51433a7529f5f95ee296dd4), [`7c9765c`](https://github.com/TanStack/router/commit/7c9765c3c1f987869afc703b1ccbf5d0cbc7c726), [`f116a07`](https://github.com/TanStack/router/commit/f116a075d0904327097b9cd2d32f8038f5292069), [`d19c5de`](https://github.com/TanStack/router/commit/d19c5de9ed08e2c1f3670e1b169c8e9015c74514), [`592d53f`](https://github.com/TanStack/router/commit/592d53fe1797443fc259e065e520eb6598b1d692), [`4bfb1c1`](https://github.com/TanStack/router/commit/4bfb1c1b6d292ddd9964dcf817f16bb83bcac914), [`aa1564a`](https://github.com/TanStack/router/commit/aa1564ae045938f5796bb3e25ea4b7ee0bf3b93d), [`bb4ea03`](https://github.com/TanStack/router/commit/bb4ea031b7a35eb2b518bdcc4244d05d16f04f0c), [`8ebfa6c`](https://github.com/TanStack/router/commit/8ebfa6cda65e23440933fe59cd405d8eed6d266b), [`ec04b1f`](https://github.com/TanStack/router/commit/ec04b1f65bb3b28ae033d6d8232ec4de90d26eb1), [`55735fc`](https://github.com/TanStack/router/commit/55735fceb7932fb8c5687ac109e701ec965d8630), [`74e7c4d`](https://github.com/TanStack/router/commit/74e7c4d868eac78bdef92142694e01c8daa4e0cf), [`c5c8f59`](https://github.com/TanStack/router/commit/c5c8f596b94e6cf9854bbf1559eac75388627f80), [`6370995`](https://github.com/TanStack/router/commit/6370995947efca35f3e5c5934814f29768da3cad), [`037c31f`](https://github.com/TanStack/router/commit/037c31fe5bc6ac4b353dbd362c72ed03755f40a5), [`0637827`](https://github.com/TanStack/router/commit/06378277c90a3df9fa68e01c3c28289a9a792a8a), [`de1c093`](https://github.com/TanStack/router/commit/de1c093ce4a078fdbfcc5b749c42b60c6c7c849d), [`af05206`](https://github.com/TanStack/router/commit/af05206649cff91d3aaa41819c6a0884cb1b9347)]:
  - @tanstack/router-core@1.173.0
  - @tanstack/react-router@1.172.0
  - @tanstack/start-client-core@1.170.41
  - @tanstack/start-plugin-core@1.173.2
  - @tanstack/start-storage-context@1.167.43

## 0.1.70

### Patch Changes

- [#9030](https://github.com/TanStack/router/pull/9030) [`a47dc36`](https://github.com/TanStack/router/commit/a47dc36d03103e3868b97005bab0905c993875ab) - Declaration files are now emitted to `dist/esm`, next to the JavaScript, instead of `dist/esm/src`. Imports through the package's `exports` resolve as before. Only deep imports of `dist/esm/src/*` are affected.

- Updated dependencies [[`53169f5`](https://github.com/TanStack/router/commit/53169f5942f6b8d4461a95dd34d0f4a73851d078), [`75f1d84`](https://github.com/TanStack/router/commit/75f1d84f17c92f275cc7c16e9a4c004e1229edc6), [`7d3d3ca`](https://github.com/TanStack/router/commit/7d3d3cac8c8d89a117a2c9eb879593e0b73c3fbe)]:
  - @tanstack/react-router@1.171.0
  - @tanstack/router-core@1.172.0
  - @tanstack/start-client-core@1.170.40
  - @tanstack/start-plugin-core@1.173.1
  - @tanstack/start-storage-context@1.167.42

## 0.1.69

### Patch Changes

- Updated dependencies [[`611b364`](https://github.com/TanStack/router/commit/611b364f8ddaa42da11f3506c14c5e2521810ba9), [`611b364`](https://github.com/TanStack/router/commit/611b364f8ddaa42da11f3506c14c5e2521810ba9)]:
  - @tanstack/start-plugin-core@1.173.0

## 0.1.68

### Patch Changes

- [#8919](https://github.com/TanStack/router/pull/8919) [`e7358c3`](https://github.com/TanStack/router/commit/e7358c36d8cde5275fc3c32cd5fd5bbf7ecc30f9) - Raise the minimum RSC bundler peer dependencies to versions with the React Server Components fixes for GHSA-xqc2-xf4c-x3h3 (CVE-2026-126187, unauthenticated RCE) and GHSA-h3gv-c5rc-p453 (server function DoS):
  - `@vitejs/plugin-rsc` to `>=0.5.38` (GHSA-59pf-q495-3c99), which vendors a fixed `react-server-dom-webpack`.
  - `react-server-dom-rspack` to `>=0.1.1`, the first release built from React sources that include the fix.

- Updated dependencies [[`0b6d4f3`](https://github.com/TanStack/router/commit/0b6d4f3f6b42e704555d9ff0014ddbf8b44f8e09), [`c156097`](https://github.com/TanStack/router/commit/c156097786b685db61f535d2779cb2a52a6af8aa), [`f870933`](https://github.com/TanStack/router/commit/f8709334ac3056d007e65bc146d94702e052434b), [`70bbd11`](https://github.com/TanStack/router/commit/70bbd11025143665ab5a391ddb44cb3917e4d2e3), [`df6ac30`](https://github.com/TanStack/router/commit/df6ac3040695ddf2ec2d5e8b4be8f63273a658a6), [`2ebc0f3`](https://github.com/TanStack/router/commit/2ebc0f35866fed7345e567cf7d0925ba3c0bcc65), [`3cc054c`](https://github.com/TanStack/router/commit/3cc054c3741d15e8cb6591b0954b315e0a2327a3)]:
  - @tanstack/start-plugin-core@1.172.0

## 0.1.67

### Patch Changes

- Updated dependencies [[`3f22686`](https://github.com/TanStack/router/commit/3f226869e0af211ff7f1de5d7343e43462dbb101), [`559c7de`](https://github.com/TanStack/router/commit/559c7ded6e2a6eeda3f91c80d8c03f4cfeb9a206)]:
  - @tanstack/start-plugin-core@1.171.57

## 0.1.66

### Patch Changes

- Updated dependencies [[`446ce1b`](https://github.com/TanStack/router/commit/446ce1b30650d85f1fc78f2d1ee42712e40b75c6), [`ff157f0`](https://github.com/TanStack/router/commit/ff157f0079982e90d62be7fdeecfb77e4fdcec69), [`01fab5a`](https://github.com/TanStack/router/commit/01fab5a6c8aed70d61d82c64bc344cbac66c240c), [`c5320d7`](https://github.com/TanStack/router/commit/c5320d7ca23eca82d720ac5629d2bad5cf7d9b02), [`545a8d3`](https://github.com/TanStack/router/commit/545a8d3790989ca502153c3292c6b1e8063257f4), [`da8c28c`](https://github.com/TanStack/router/commit/da8c28c498230a5730ce75b2693baeeb3ef68ac1)]:
  - @tanstack/router-utils@1.163.0
  - @tanstack/start-plugin-core@1.171.56

## 0.1.65

### Patch Changes

- Updated dependencies [[`32a3360`](https://github.com/TanStack/router/commit/32a3360cba0e0f884b3215813a48c63467f5a53c), [`689a7c5`](https://github.com/TanStack/router/commit/689a7c5419de68bce0aaaef72b9a36f115ea1398), [`ed55775`](https://github.com/TanStack/router/commit/ed5577593a749b8c7193cc7b5d945fd084bfac2f), [`63a886d`](https://github.com/TanStack/router/commit/63a886da9040c4b039ea3bf5b3a841771375cddb), [`d9b07e8`](https://github.com/TanStack/router/commit/d9b07e8d3b724cdbfac0aa2fba4c1f7a3a241100)]:
  - @tanstack/react-router@1.170.46
  - @tanstack/router-core@1.171.39
  - @tanstack/start-client-core@1.170.39
  - @tanstack/start-plugin-core@1.171.55
  - @tanstack/start-storage-context@1.167.41

## 0.1.64

### Patch Changes

- Updated dependencies [[`18154b1`](https://github.com/TanStack/router/commit/18154b1c45454a70aa77e9d6d27c8a6e0733d031)]:
  - @tanstack/router-core@1.171.38
  - @tanstack/react-router@1.170.45
  - @tanstack/start-client-core@1.170.38
  - @tanstack/start-plugin-core@1.171.54
  - @tanstack/start-storage-context@1.167.40

## 0.1.63

### Patch Changes

- Updated dependencies [[`fdc10fa`](https://github.com/TanStack/router/commit/fdc10fa13fbac758615f9a3d37075088d1cc1e1f), [`923d98b`](https://github.com/TanStack/router/commit/923d98b18b6cd90b6219591e20e86115dc61048e)]:
  - @tanstack/start-plugin-core@1.171.53
  - @tanstack/router-utils@1.162.4

## 0.1.62

### Patch Changes

- Updated dependencies [[`740b0ce`](https://github.com/TanStack/router/commit/740b0ce17737d1f7398740136acdbeabe80df7d8), [`d6ba115`](https://github.com/TanStack/router/commit/d6ba115d5751c75e20943f0062577cf17b446d82)]:
  - @tanstack/start-storage-context@1.167.39
  - @tanstack/router-core@1.171.37
  - @tanstack/start-plugin-core@1.171.52
  - @tanstack/start-client-core@1.170.37
  - @tanstack/react-router@1.170.44

## 0.1.61

### Patch Changes

- [#8696](https://github.com/TanStack/router/pull/8696) [`f243c61`](https://github.com/TanStack/router/commit/f243c61e95dae64fe04da4499c0c4ec44f26abae) - Require Vite 8 for Vite builds. Vite 7 is no longer supported.

- Updated dependencies [[`94d6d8e`](https://github.com/TanStack/router/commit/94d6d8e49694e225cb07e2a6777633d08aeeb3c5), [`550f478`](https://github.com/TanStack/router/commit/550f47881070c0558a87e1acce7f38fbc85b9549), [`94d6d8e`](https://github.com/TanStack/router/commit/94d6d8e49694e225cb07e2a6777633d08aeeb3c5), [`f3d7ee3`](https://github.com/TanStack/router/commit/f3d7ee3374c660e0fe82a03ac580a90ed2e2fa98), [`4104b8e`](https://github.com/TanStack/router/commit/4104b8ef11498706b5059c5a915f2ae47ffbc5ba), [`f243c61`](https://github.com/TanStack/router/commit/f243c61e95dae64fe04da4499c0c4ec44f26abae), [`19524cc`](https://github.com/TanStack/router/commit/19524ccdd75870ce1db2f324518eeb3f23cc0f97)]:
  - @tanstack/router-core@1.171.36
  - @tanstack/start-storage-context@1.167.38
  - @tanstack/start-client-core@1.170.36
  - @tanstack/start-plugin-core@1.171.51
  - @tanstack/react-router@1.170.43

## 0.1.60

### Patch Changes

- Updated dependencies [[`dfe3dea`](https://github.com/TanStack/router/commit/dfe3dea88a28400db1677111e2b15ae7914782c2), [`2413cc0`](https://github.com/TanStack/router/commit/2413cc009826fba4f97b166a35a8a50a4a8fe4bb), [`4191640`](https://github.com/TanStack/router/commit/41916400b93fdb62189722266ed1d77ba9c26be9), [`efc2042`](https://github.com/TanStack/router/commit/efc2042c2d02a9780c3e7efe81f123d066a869eb), [`efc2042`](https://github.com/TanStack/router/commit/efc2042c2d02a9780c3e7efe81f123d066a869eb), [`dfe3dea`](https://github.com/TanStack/router/commit/dfe3dea88a28400db1677111e2b15ae7914782c2), [`d35aab4`](https://github.com/TanStack/router/commit/d35aab425b07b46e222a507c0f0239644669757b), [`663282b`](https://github.com/TanStack/router/commit/663282b0ebbc494aee3595ed95867ee29d01938e)]:
  - @tanstack/router-core@1.171.35
  - @tanstack/react-router@1.170.42
  - @tanstack/start-plugin-core@1.171.50
  - @tanstack/start-client-core@1.170.35
  - @tanstack/start-storage-context@1.167.37

## 0.1.59

### Patch Changes

- Updated dependencies [[`60b8ad1`](https://github.com/TanStack/router/commit/60b8ad1ad00812bf966a8eeee6be238c37ddad74), [`41ebd28`](https://github.com/TanStack/router/commit/41ebd288677beacb8eb56953f5f8c26e9d33313e), [`614bc27`](https://github.com/TanStack/router/commit/614bc27034c8ec98747bf305ed41d4a619640949), [`05223c2`](https://github.com/TanStack/router/commit/05223c2ada4d48af4b3881f10e3b6261898b2d40), [`d521abd`](https://github.com/TanStack/router/commit/d521abd71c69f1ff010bb3def4d417cb5fa058cb), [`ff66a03`](https://github.com/TanStack/router/commit/ff66a03df4816f44a48a4a37189fc4021b1c8480), [`863c8a7`](https://github.com/TanStack/router/commit/863c8a736b96746c56278a16c50554356f5523d1)]:
  - @tanstack/react-router@1.170.41
  - @tanstack/start-plugin-core@1.171.49
  - @tanstack/router-core@1.171.34
  - @tanstack/start-client-core@1.170.34
  - @tanstack/start-storage-context@1.167.36

## 0.1.58

### Patch Changes

- Updated dependencies [[`f5ffd38`](https://github.com/TanStack/router/commit/f5ffd3884ba26778a2a8ce53b379a5bded231676), [`488d046`](https://github.com/TanStack/router/commit/488d046a907d330429e2c807ef95326dad87480f), [`0c1b5e3`](https://github.com/TanStack/router/commit/0c1b5e38de71b7e81bbf1fd81c73ee0cd68ffe47), [`3cdd1af`](https://github.com/TanStack/router/commit/3cdd1af04b3e2d6f777797ee7bddf285318dd9d2), [`76a7c0b`](https://github.com/TanStack/router/commit/76a7c0bfadb42d5f7fe7b9e1748acc7333178c91)]:
  - @tanstack/react-router@1.170.40
  - @tanstack/router-core@1.171.33
  - @tanstack/start-client-core@1.170.33
  - @tanstack/start-plugin-core@1.171.48
  - @tanstack/start-storage-context@1.167.35

## 0.1.57

### Patch Changes

- Updated dependencies [[`73bfc15`](https://github.com/TanStack/router/commit/73bfc153eef460e9b670556215a5adb2b5cbf542)]:
  - @tanstack/react-router@1.170.39

## 0.1.56

### Patch Changes

- Updated dependencies [[`222300b`](https://github.com/TanStack/router/commit/222300b82fe6f2a5e7e7f460ae21a2e35c6230d7)]:
  - @tanstack/start-plugin-core@1.171.47

## 0.1.55

### Patch Changes

- Updated dependencies [[`cecae54`](https://github.com/TanStack/router/commit/cecae5440b8edaea77c5448fe3d74bbd20fe10a4), [`0103578`](https://github.com/TanStack/router/commit/01035782e53af9b929c784b94ddd64b95efb89c7), [`ce10dcd`](https://github.com/TanStack/router/commit/ce10dcd4d9d3d23738744e453205aad5c6dbd716), [`84936cc`](https://github.com/TanStack/router/commit/84936cc04530bba11059c57b293a794922bbc5aa), [`bbd2336`](https://github.com/TanStack/router/commit/bbd2336b8446de3f7dd85070895e7cf43980183e)]:
  - @tanstack/router-core@1.171.32
  - @tanstack/react-router@1.170.38
  - @tanstack/start-client-core@1.170.32
  - @tanstack/start-plugin-core@1.171.46
  - @tanstack/start-storage-context@1.167.34

## 0.1.54

### Patch Changes

- Updated dependencies [[`bc80866`](https://github.com/TanStack/router/commit/bc80866f6d6eb3e6f152ee3682eb783c96403e83), [`e561fa1`](https://github.com/TanStack/router/commit/e561fa1d7118e3d29267cc3b6ce1130d6581f387), [`cbbfbe3`](https://github.com/TanStack/router/commit/cbbfbe37ab1dbe328c343cb437c5660769cc9f26), [`a1c8d1a`](https://github.com/TanStack/router/commit/a1c8d1aa759c227eae9601a030321ac4c53c24bd), [`cbbfbe3`](https://github.com/TanStack/router/commit/cbbfbe37ab1dbe328c343cb437c5660769cc9f26), [`a0b2ad9`](https://github.com/TanStack/router/commit/a0b2ad99aee64af08d16b0e4ff26b3ba42a99f0a), [`8e164d2`](https://github.com/TanStack/router/commit/8e164d28f9e9eb1a7301109230d7ece9817492a8), [`1ca361b`](https://github.com/TanStack/router/commit/1ca361ba52a627d2f76ab33323bd83d1d0aa65a3)]:
  - @tanstack/router-core@1.171.31
  - @tanstack/react-router@1.170.37
  - @tanstack/start-plugin-core@1.171.45
  - @tanstack/start-client-core@1.170.31
  - @tanstack/start-storage-context@1.167.33

## 0.1.53

### Patch Changes

- Updated dependencies [[`ab99818`](https://github.com/TanStack/router/commit/ab99818225835a1553a9f3513cd2093ff1b257be)]:
  - @tanstack/start-plugin-core@1.171.44

## 0.1.52

### Patch Changes

- Updated dependencies [[`d76a332`](https://github.com/TanStack/router/commit/d76a33284bc0668f7af4c972a6d32bd0f42b22a6), [`b747fb8`](https://github.com/TanStack/router/commit/b747fb8891b3347b1ffdfe0fa81e7d15049cb776), [`6cfb1e8`](https://github.com/TanStack/router/commit/6cfb1e8b564be282584765352250bf61747895ed), [`700a714`](https://github.com/TanStack/router/commit/700a714c5fb64199b4edfaa3273d230c9894e274), [`700a714`](https://github.com/TanStack/router/commit/700a714c5fb64199b4edfaa3273d230c9894e274), [`6387d58`](https://github.com/TanStack/router/commit/6387d581eabc6e6a3acc87a0bc924e5a38d9c8b2), [`7e349c3`](https://github.com/TanStack/router/commit/7e349c3071ef7a346698d320fc0989998ad55734), [`9b2adaf`](https://github.com/TanStack/router/commit/9b2adaf8c3fca905f156c42f6a4fe17a787afcc8), [`873c830`](https://github.com/TanStack/router/commit/873c830ccb2610a864ee697250e10fcc99772ffa), [`7e349c3`](https://github.com/TanStack/router/commit/7e349c3071ef7a346698d320fc0989998ad55734), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef), [`e9396c9`](https://github.com/TanStack/router/commit/e9396c928945d1dd6fd3f3bd8052143794f688b5), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef), [`f151ab0`](https://github.com/TanStack/router/commit/f151ab018eede64ae849b77e68f3cdf31cb95cc5), [`bc57fa3`](https://github.com/TanStack/router/commit/bc57fa3f12450cf34c731450947c7c8f1ea05e58), [`6387d58`](https://github.com/TanStack/router/commit/6387d581eabc6e6a3acc87a0bc924e5a38d9c8b2), [`9872d2a`](https://github.com/TanStack/router/commit/9872d2ac39fc05f4ef6566c0b421f71ceb115244), [`d76a332`](https://github.com/TanStack/router/commit/d76a33284bc0668f7af4c972a6d32bd0f42b22a6), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef), [`7e349c3`](https://github.com/TanStack/router/commit/7e349c3071ef7a346698d320fc0989998ad55734), [`9448caa`](https://github.com/TanStack/router/commit/9448caa03a89076b9770631c356c0cc502802c09), [`e9396c9`](https://github.com/TanStack/router/commit/e9396c928945d1dd6fd3f3bd8052143794f688b5), [`700a714`](https://github.com/TanStack/router/commit/700a714c5fb64199b4edfaa3273d230c9894e274), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef)]:
  - @tanstack/router-core@1.171.30
  - @tanstack/react-router@1.170.36
  - @tanstack/start-client-core@1.170.30
  - @tanstack/start-plugin-core@1.171.43
  - @tanstack/start-storage-context@1.167.32

## 0.1.51

### Patch Changes

- Updated dependencies [[`8c43c71`](https://github.com/TanStack/router/commit/8c43c712523fc63dc3a814f3a19617e270ce8ed1)]:
  - @tanstack/react-router@1.170.35
  - @tanstack/start-plugin-core@1.171.42

## 0.1.50

### Patch Changes

- Updated dependencies [[`f9836f1`](https://github.com/TanStack/router/commit/f9836f16f0e25b0a8495f5e01e3f303b1cbc8725), [`aee42c6`](https://github.com/TanStack/router/commit/aee42c6b641d8e919bfed9e0f04bb1b72092f3a6), [`49bcd4d`](https://github.com/TanStack/router/commit/49bcd4db743dba4a783d5533a42a0f97a5721292), [`9c1871c`](https://github.com/TanStack/router/commit/9c1871ccc88bc1157186b8b460941a304ec740b8), [`9aec5a7`](https://github.com/TanStack/router/commit/9aec5a7012c47e83ec23bb4763494b72a5e68bfc), [`9871c06`](https://github.com/TanStack/router/commit/9871c0625806001d6bf373524821a00303438a91), [`919c397`](https://github.com/TanStack/router/commit/919c3971493374cccc963e75b9b2a4e98ebf878a), [`0654c0a`](https://github.com/TanStack/router/commit/0654c0a1a427db24d9af13c1d6ad1217a588c0c9)]:
  - @tanstack/router-core@1.171.29
  - @tanstack/react-router@1.170.34
  - @tanstack/router-utils@1.162.3
  - @tanstack/start-plugin-core@1.171.41
  - @tanstack/start-client-core@1.170.29
  - @tanstack/start-storage-context@1.167.31

## 0.1.49

### Patch Changes

- Updated dependencies [[`edf0e16`](https://github.com/TanStack/router/commit/edf0e16ebfe82ec6e8f68f403a1fda8de9e28889), [`2f20c00`](https://github.com/TanStack/router/commit/2f20c00224c5ba63467551914e0c37012588c4c2), [`28a5e45`](https://github.com/TanStack/router/commit/28a5e4504e4ea5cb1480667a4bea2588a53e110f), [`08eff50`](https://github.com/TanStack/router/commit/08eff50c447a154a3373909009e9e4375cea17ce), [`216c0c4`](https://github.com/TanStack/router/commit/216c0c48036fd1a33163b70dcabfed2b893808b0), [`2f91503`](https://github.com/TanStack/router/commit/2f9150309bc472f4a75cbe98adcdb50c76b12c7a), [`f0b5eda`](https://github.com/TanStack/router/commit/f0b5eda544606686a8a8d675a686ca1366428b96), [`37877da`](https://github.com/TanStack/router/commit/37877da166fe4ce055c7b85e138b6681ebd7e8b4), [`50eafca`](https://github.com/TanStack/router/commit/50eafcaebbbedb6fde3b2816de7a0ace8cde4832), [`0497cae`](https://github.com/TanStack/router/commit/0497caeef3ff7e1c1c6080eca38bca24e7ec320b), [`0caf6b9`](https://github.com/TanStack/router/commit/0caf6b9a2b7e14b0b146c74cc27cb05c19d700a5), [`ee28348`](https://github.com/TanStack/router/commit/ee283480dfa51150a2e0b096a6eff94a89ff8b3f), [`cf166d1`](https://github.com/TanStack/router/commit/cf166d160e6397007a979bfc7065b45ff69ea543), [`c18e690`](https://github.com/TanStack/router/commit/c18e69081475a7c98f9d40bd0fe6da78ccb84598)]:
  - @tanstack/router-core@1.171.28
  - @tanstack/react-router@1.170.33
  - @tanstack/start-plugin-core@1.171.40
  - @tanstack/start-client-core@1.170.28
  - @tanstack/start-storage-context@1.167.30

## 0.1.48

### Patch Changes

- Updated dependencies [[`fa65287`](https://github.com/TanStack/router/commit/fa652872812c9433ba8b9d9a285e51b535e7367c), [`cb281d7`](https://github.com/TanStack/router/commit/cb281d70c1f5fe780f9d07bc500ea3a284a4e04b), [`a0041bb`](https://github.com/TanStack/router/commit/a0041bb36e700b3263b894e4d1573d924383b56b)]:
  - @tanstack/router-core@1.171.27
  - @tanstack/react-router@1.170.32
  - @tanstack/start-plugin-core@1.171.39
  - @tanstack/start-client-core@1.170.27
  - @tanstack/start-storage-context@1.167.29

## 0.1.47

### Patch Changes

- Updated dependencies [[`3e016ac`](https://github.com/TanStack/router/commit/3e016ac84ffec8119f0c25cfdd1fb17e5292bd34)]:
  - @tanstack/router-core@1.171.26
  - @tanstack/react-router@1.170.31
  - @tanstack/start-client-core@1.170.26
  - @tanstack/start-plugin-core@1.171.38
  - @tanstack/start-storage-context@1.167.28

## 0.1.46

### Patch Changes

- Updated dependencies [[`5d3785d`](https://github.com/TanStack/router/commit/5d3785dcc366b66b1c261b5d01e66af778ff1175), [`63d2cc9`](https://github.com/TanStack/router/commit/63d2cc9155ff5374112f7d067d0b278bafeb8486), [`f75cada`](https://github.com/TanStack/router/commit/f75cada01707e51fb9650dd301bc04f8b2265a2a)]:
  - @tanstack/react-router@1.170.30
  - @tanstack/router-core@1.171.25
  - @tanstack/start-client-core@1.170.25
  - @tanstack/start-plugin-core@1.171.37
  - @tanstack/start-storage-context@1.167.27

## 0.1.45

### Patch Changes

- Updated dependencies [[`4c89b15`](https://github.com/TanStack/router/commit/4c89b15dd2b46491ee5e57985559bae8e31d62c2), [`cf6ab17`](https://github.com/TanStack/router/commit/cf6ab178b39e7628bf784759f384e0f4230e6d9e), [`0fdf9ff`](https://github.com/TanStack/router/commit/0fdf9ff16fc532de9fc131d18df167ebd8038720), [`bdaf73a`](https://github.com/TanStack/router/commit/bdaf73a4063ee2b02e3c9cc105ad10ce82a5a0ff)]:
  - @tanstack/router-core@1.171.24
  - @tanstack/react-router@1.170.29
  - @tanstack/start-client-core@1.170.24
  - @tanstack/start-plugin-core@1.171.36
  - @tanstack/start-storage-context@1.167.26

## 0.1.44

### Patch Changes

- Updated dependencies [[`0c25a7b`](https://github.com/TanStack/router/commit/0c25a7b43b5331ee6ebf94d50e9793002783adab), [`31882c7`](https://github.com/TanStack/router/commit/31882c7fa87debef236228831655cb112c20ce90)]:
  - @tanstack/react-router@1.170.28
  - @tanstack/router-core@1.171.23
  - @tanstack/start-client-core@1.170.23
  - @tanstack/start-plugin-core@1.171.35
  - @tanstack/start-storage-context@1.167.25

## 0.1.43

### Patch Changes

- Updated dependencies [[`b0817f5`](https://github.com/TanStack/router/commit/b0817f50cc639ae50b6c30cd11c5adbf7eed028c)]:
  - @tanstack/react-router@1.170.27

## 0.1.42

### Patch Changes

- Updated dependencies [[`7e93431`](https://github.com/TanStack/router/commit/7e93431ae9ff58c91c3c5ca10ffcb8414c1d0b13), [`f500760`](https://github.com/TanStack/router/commit/f5007607d62e932b8df19de866cdc6bddcff8db3), [`1aafca9`](https://github.com/TanStack/router/commit/1aafca9b45d24f8f0dba78e716fc9582346c6ca1), [`aa10b65`](https://github.com/TanStack/router/commit/aa10b6589eeda215f5a60ea0af95a3101d8c414e)]:
  - @tanstack/router-core@1.171.22
  - @tanstack/react-router@1.170.26
  - @tanstack/start-client-core@1.170.22
  - @tanstack/start-plugin-core@1.171.34
  - @tanstack/start-storage-context@1.167.24

## 0.1.41

### Patch Changes

- Updated dependencies [[`51138a8`](https://github.com/TanStack/router/commit/51138a824cea053738f125c4c95073bd6286ff05)]:
  - @tanstack/router-core@1.171.21
  - @tanstack/react-router@1.170.25
  - @tanstack/start-client-core@1.170.21
  - @tanstack/start-plugin-core@1.171.33
  - @tanstack/start-storage-context@1.167.23

## 0.1.40

### Patch Changes

- Updated dependencies [[`44a8c3e`](https://github.com/TanStack/router/commit/44a8c3e1d2af305064b2363d97fc7847c6f1a246), [`c59788c`](https://github.com/TanStack/router/commit/c59788ca20f2d2e7f264a859ebe01b7646ba3154), [`5253e70`](https://github.com/TanStack/router/commit/5253e70db2083d68a788fb7c9a043bb0c5518f2a)]:
  - @tanstack/router-core@1.171.20
  - @tanstack/start-client-core@1.170.20
  - @tanstack/react-router@1.170.24
  - @tanstack/start-plugin-core@1.171.32
  - @tanstack/start-storage-context@1.167.22

## 0.1.39

### Patch Changes

- Updated dependencies [[`2fbc99f`](https://github.com/TanStack/router/commit/2fbc99f2c262b057cb957e6ebba1ee073c655186), [`95dec51`](https://github.com/TanStack/router/commit/95dec51018d01483949c6f1fe3094b019ccf3b4f), [`6bede65`](https://github.com/TanStack/router/commit/6bede65d7074dcd83455151b66b4574268bc782c)]:
  - @tanstack/start-client-core@1.170.19
  - @tanstack/react-router@1.170.23
  - @tanstack/start-plugin-core@1.171.31

## 0.1.38

### Patch Changes

- Updated dependencies [[`ea3a665`](https://github.com/TanStack/router/commit/ea3a665d81cbb5074c2d77ec953255ab534e7db9)]:
  - @tanstack/react-router@1.170.22
  - @tanstack/router-core@1.171.19
  - @tanstack/start-client-core@1.170.18
  - @tanstack/start-plugin-core@1.171.30
  - @tanstack/start-storage-context@1.167.21

## 0.1.37

### Patch Changes

- Updated dependencies [[`697ebb6`](https://github.com/TanStack/router/commit/697ebb6ddbd433d052b6b4707938a5c595865d58), [`2435885`](https://github.com/TanStack/router/commit/2435885fa8b5e31c8c4b74d93920919f27316ebf), [`84db4a8`](https://github.com/TanStack/router/commit/84db4a842311df3f7e58073f6f12aaf371aeb5c7), [`9cac62a`](https://github.com/TanStack/router/commit/9cac62a5c7f99ef070991ea6f1fa7e42c746d46b), [`86bf510`](https://github.com/TanStack/router/commit/86bf510c2923afb76804223bd04afc2a809b33e7), [`6aefb33`](https://github.com/TanStack/router/commit/6aefb3392595a07a93f89301d7b5e3558ff9190c)]:
  - @tanstack/react-router@1.170.21
  - @tanstack/router-core@1.171.18
  - @tanstack/start-client-core@1.170.17
  - @tanstack/start-plugin-core@1.171.29
  - @tanstack/start-storage-context@1.167.20

## 0.1.36

### Patch Changes

- Updated dependencies [[`b2908c6`](https://github.com/TanStack/router/commit/b2908c642ac09aa08e6d965d2a820d7186e42fd5)]:
  - @tanstack/router-core@1.171.17
  - @tanstack/start-client-core@1.170.16
  - @tanstack/start-plugin-core@1.171.28
  - @tanstack/react-router@1.170.20
  - @tanstack/start-storage-context@1.167.19

## 0.1.35

### Patch Changes

- Updated dependencies [[`45c4ad8`](https://github.com/TanStack/router/commit/45c4ad8d629e291fab70c37900525449e415ffcd)]:
  - @tanstack/router-core@1.171.16
  - @tanstack/react-router@1.170.19
  - @tanstack/start-client-core@1.170.15
  - @tanstack/start-plugin-core@1.171.27
  - @tanstack/start-storage-context@1.167.18

## 0.1.34

### Patch Changes

- [#7944](https://github.com/TanStack/router/pull/7944) [`65f7b7f`](https://github.com/TanStack/router/commit/65f7b7f791272f2ea581a1fe0fcd43183bc01162) - Read request cancellation from the Start storage context so RSC helpers do not pull the Start server barrel into the RSC module graph.

- Updated dependencies [[`65f7b7f`](https://github.com/TanStack/router/commit/65f7b7f791272f2ea581a1fe0fcd43183bc01162)]:
  - @tanstack/start-plugin-core@1.171.26

## 0.1.33

### Patch Changes

- Updated dependencies [[`7592555`](https://github.com/TanStack/router/commit/7592555b86c968efbc8c817ac0cf6fdae60aabe0)]:
  - @tanstack/start-plugin-core@1.171.25

## 0.1.32

### Patch Changes

- [#7900](https://github.com/TanStack/router/pull/7900) [`fc83c03`](https://github.com/TanStack/router/commit/fc83c0383f956c3ca02e5e027666c917d7e8b07a) - Raise the `@vitejs/plugin-rsc` peer range to `>=0.5.30`. Versions in `0.5.20 - 0.5.29` suppress client HMR for a route component co-located with a `createServerFn`, fixed upstream in `@vitejs/plugin-rsc@0.5.30`.

## 0.1.31

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.171.24

## 0.1.30

### Patch Changes

- Updated dependencies [[`ffdd64e`](https://github.com/TanStack/router/commit/ffdd64e842acacbc9d368a4803a9e474e9f0c0ff)]:
  - @tanstack/start-plugin-core@1.171.23

## 0.1.29

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.171.22

## 0.1.28

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.171.21

## 0.1.27

### Patch Changes

- Updated dependencies [[`e2dd204`](https://github.com/TanStack/router/commit/e2dd2049cb42eb219d3b447b8605066d19d9c1fa)]:
  - @tanstack/router-core@1.171.15
  - @tanstack/react-router@1.170.18
  - @tanstack/start-client-core@1.170.14
  - @tanstack/start-plugin-core@1.171.20
  - @tanstack/start-server-core@1.169.17
  - @tanstack/start-storage-context@1.167.17

## 0.1.26

### Patch Changes

- Updated dependencies [[`9809a06`](https://github.com/TanStack/router/commit/9809a0619d4ed3fe8c2a393af5b9eca4b6c7695b), [`ba52d2b`](https://github.com/TanStack/router/commit/ba52d2b8f9e95d6becd1be14c020b35f3231e02c)]:
  - @tanstack/router-core@1.171.14
  - @tanstack/start-client-core@1.170.13
  - @tanstack/react-router@1.170.17
  - @tanstack/start-plugin-core@1.171.19
  - @tanstack/start-server-core@1.169.16
  - @tanstack/start-storage-context@1.167.16

## 0.1.25

### Patch Changes

- Updated dependencies [[`52db703`](https://github.com/TanStack/router/commit/52db7034fd83b17cc45da9ba775ec253f2a9a149), [`4a93cff`](https://github.com/TanStack/router/commit/4a93cffffca34702e419bc47db827f964fd0cb65), [`96eca43`](https://github.com/TanStack/router/commit/96eca43ab8ee21917a8075521bef6dcf15fc7a43), [`f046b06`](https://github.com/TanStack/router/commit/f046b064d32222cad0b7ea061311ca9a474f5990), [`e499164`](https://github.com/TanStack/router/commit/e499164c722841271af4aa2215483476bdb94c94), [`689d88e`](https://github.com/TanStack/router/commit/689d88e04c48ec76a18453ab8b82d8d58f2668b6), [`689c5ab`](https://github.com/TanStack/router/commit/689c5ab32e9bb18d90a5a94c33237b0e418df3e3)]:
  - @tanstack/react-router@1.170.16
  - @tanstack/start-server-core@1.169.15
  - @tanstack/start-plugin-core@1.171.18

## 0.1.24

### Patch Changes

- Updated dependencies [[`9bebf8d`](https://github.com/TanStack/router/commit/9bebf8dc9f2bf74b680c065a5aa63d03b9622825)]:
  - @tanstack/start-client-core@1.170.12
  - @tanstack/start-plugin-core@1.171.17
  - @tanstack/start-server-core@1.169.14

## 0.1.23

### Patch Changes

- Updated dependencies [[`776d8ef`](https://github.com/TanStack/router/commit/776d8ef283e5bd9ffe97d43bc3a7f58064cd7e03)]:
  - @tanstack/router-core@1.171.13
  - @tanstack/react-router@1.170.15
  - @tanstack/start-client-core@1.170.11
  - @tanstack/start-plugin-core@1.171.16
  - @tanstack/start-server-core@1.169.13
  - @tanstack/start-storage-context@1.167.15

## 0.1.22

### Patch Changes

- Updated dependencies [[`df1076c`](https://github.com/TanStack/router/commit/df1076c03ae5a51ab384bebd4d6afda20fb6f107)]:
  - @tanstack/router-core@1.171.12
  - @tanstack/react-router@1.170.14
  - @tanstack/start-client-core@1.170.10
  - @tanstack/start-plugin-core@1.171.15
  - @tanstack/start-server-core@1.169.12
  - @tanstack/start-storage-context@1.167.14

## 0.1.21

### Patch Changes

- Updated dependencies [[`ac10815`](https://github.com/TanStack/router/commit/ac10815f387d25b15163ff711b4049e8f8482d01)]:
  - @tanstack/router-core@1.171.11
  - @tanstack/react-router@1.170.13
  - @tanstack/start-client-core@1.170.9
  - @tanstack/start-plugin-core@1.171.14
  - @tanstack/start-server-core@1.169.11
  - @tanstack/start-storage-context@1.167.13

## 0.1.20

### Patch Changes

- Updated dependencies [[`301f6ba`](https://github.com/TanStack/router/commit/301f6ba4599386edd6fb3b8423938c48eedb501f), [`2cca73c`](https://github.com/TanStack/router/commit/2cca73c92262ffd96dac4e283c9f69fb37f4b43a), [`7a83e67`](https://github.com/TanStack/router/commit/7a83e67e6596fbef21cb0a88a7127f5935bed2ba), [`76b3d3b`](https://github.com/TanStack/router/commit/76b3d3b24522bd3d1d216674c441252c9b8f184c)]:
  - @tanstack/start-plugin-core@1.171.13
  - @tanstack/router-utils@1.162.2
  - @tanstack/router-core@1.171.10
  - @tanstack/react-router@1.170.12
  - @tanstack/start-client-core@1.170.8
  - @tanstack/start-server-core@1.169.10
  - @tanstack/start-storage-context@1.167.12

## 0.1.19

### Patch Changes

- Updated dependencies [[`8091918`](https://github.com/TanStack/router/commit/80919186cbdd0deb948b46fe328881a14a08f414)]:
  - @tanstack/start-plugin-core@1.171.12

## 0.1.18

### Patch Changes

- Updated dependencies [[`b4cd5af`](https://github.com/TanStack/router/commit/b4cd5af8d0f9d4aaa2d29095e6a261b9181bc778)]:
  - @tanstack/router-core@1.171.9
  - @tanstack/react-router@1.170.11
  - @tanstack/react-start-server@1.167.14
  - @tanstack/start-client-core@1.170.7
  - @tanstack/start-plugin-core@1.171.11
  - @tanstack/start-server-core@1.169.9
  - @tanstack/start-storage-context@1.167.11

## 0.1.17

### Patch Changes

- [#7509](https://github.com/TanStack/router/pull/7509) [`9cb7a00`](https://github.com/TanStack/router/commit/9cb7a003e6e5fa3706711870c7b10a5266356e3b) - feat(rsbuild): add RSC support

- Updated dependencies [[`9cb7a00`](https://github.com/TanStack/router/commit/9cb7a003e6e5fa3706711870c7b10a5266356e3b)]:
  - @tanstack/start-plugin-core@1.171.10
  - @tanstack/start-server-core@1.169.8
  - @tanstack/react-start-server@1.167.13

## 0.1.16

### Patch Changes

- Updated dependencies [[`2f53749`](https://github.com/TanStack/router/commit/2f5374945e2138559a51464f45a5152eae67e1dd)]:
  - @tanstack/router-core@1.171.8
  - @tanstack/react-router@1.170.10
  - @tanstack/react-start-server@1.167.12
  - @tanstack/start-client-core@1.170.6
  - @tanstack/start-plugin-core@1.171.9
  - @tanstack/start-server-core@1.169.7
  - @tanstack/start-storage-context@1.167.10

## 0.1.15

### Patch Changes

- Updated dependencies [[`d1997b6`](https://github.com/TanStack/router/commit/d1997b66d7c24c1d64772bb8bab5caf9c6d9cc48)]:
  - @tanstack/start-server-core@1.169.6
  - @tanstack/react-router@1.170.9
  - @tanstack/router-core@1.171.7
  - @tanstack/react-start-server@1.167.11
  - @tanstack/start-plugin-core@1.171.8
  - @tanstack/start-client-core@1.170.5
  - @tanstack/start-storage-context@1.167.9

## 0.1.14

### Patch Changes

- Updated dependencies [[`9c09bca`](https://github.com/TanStack/router/commit/9c09bca59e9613e9a6fd9b7149b0737898e705d6)]:
  - @tanstack/start-plugin-core@1.171.7
  - @tanstack/start-server-core@1.169.5
  - @tanstack/react-start-server@1.167.10

## 0.1.13

### Patch Changes

- Updated dependencies [[`a82cec6`](https://github.com/TanStack/router/commit/a82cec69474c366b36efdb3f43c4efe8311c485a), [`d8be4f8`](https://github.com/TanStack/router/commit/d8be4f8adf912128c96b7f83e9a6c49fb24b5eed)]:
  - @tanstack/start-plugin-core@1.171.6
  - @tanstack/start-client-core@1.170.4
  - @tanstack/start-server-core@1.169.4
  - @tanstack/react-start-server@1.167.9

## 0.1.12

### Patch Changes

- Updated dependencies [[`90adda9`](https://github.com/TanStack/router/commit/90adda91aab7212cbcdb6159176b39d9ed01b827)]:
  - @tanstack/start-plugin-core@1.171.5

## 0.1.11

### Patch Changes

- Updated dependencies [[`51a97a1`](https://github.com/TanStack/router/commit/51a97a167fb3ef1b8ca70fbb63db635158f43509), [`51a97a1`](https://github.com/TanStack/router/commit/51a97a167fb3ef1b8ca70fbb63db635158f43509)]:
  - @tanstack/router-core@1.171.6
  - @tanstack/react-router@1.170.8
  - @tanstack/start-plugin-core@1.171.4
  - @tanstack/start-server-core@1.169.3
  - @tanstack/react-start-server@1.167.8
  - @tanstack/start-client-core@1.170.3
  - @tanstack/start-storage-context@1.167.8

## 0.1.10

### Patch Changes

- Updated dependencies [[`5268ba4`](https://github.com/TanStack/router/commit/5268ba4566233ea58880df85f167ad0401a93a46)]:
  - @tanstack/router-core@1.171.5
  - @tanstack/react-router@1.170.7
  - @tanstack/react-start-server@1.167.7
  - @tanstack/start-client-core@1.170.2
  - @tanstack/start-plugin-core@1.171.3
  - @tanstack/start-server-core@1.169.2
  - @tanstack/start-storage-context@1.167.7

## 0.1.9

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.171.2

## 0.1.8

### Patch Changes

- Updated dependencies [[`0300f87`](https://github.com/TanStack/router/commit/0300f87ec5a7f878ffbe0b181acf84cba9139960), [`0300f87`](https://github.com/TanStack/router/commit/0300f87ec5a7f878ffbe0b181acf84cba9139960)]:
  - @tanstack/router-core@1.171.4
  - @tanstack/react-router@1.170.6
  - @tanstack/react-start-server@1.167.6
  - @tanstack/start-client-core@1.170.1
  - @tanstack/start-plugin-core@1.171.1
  - @tanstack/start-server-core@1.169.1
  - @tanstack/start-storage-context@1.167.6

## 0.1.7

### Patch Changes

- Updated dependencies [[`5fa9e55`](https://github.com/TanStack/router/commit/5fa9e555f3a2edb5e45586623e6bcbfa7f7c7a6b)]:
  - @tanstack/start-client-core@1.170.0
  - @tanstack/start-plugin-core@1.171.0
  - @tanstack/start-server-core@1.169.0
  - @tanstack/router-core@1.171.3
  - @tanstack/router-utils@1.162.1
  - @tanstack/react-start-server@1.167.5
  - @tanstack/react-router@1.170.5
  - @tanstack/start-storage-context@1.167.5

## 0.1.6

### Patch Changes

- Updated dependencies [[`b60eb36`](https://github.com/TanStack/router/commit/b60eb36e59e8a468ee0742cbcf7f47aca1ff1c67)]:
  - @tanstack/router-core@1.171.2
  - @tanstack/react-router@1.170.4
  - @tanstack/react-start-server@1.167.4
  - @tanstack/start-client-core@1.169.4
  - @tanstack/start-plugin-core@1.170.6
  - @tanstack/start-server-core@1.168.4
  - @tanstack/start-storage-context@1.167.4

## 0.1.5

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.170.5

## 0.1.4

### Patch Changes

- Updated dependencies [[`d9cf933`](https://github.com/TanStack/router/commit/d9cf9331b83fcbd2abfee75d839d862f9bb18e6b)]:
  - @tanstack/router-core@1.171.1
  - @tanstack/react-router@1.170.3
  - @tanstack/react-start-server@1.167.3
  - @tanstack/start-client-core@1.169.3
  - @tanstack/start-plugin-core@1.170.4
  - @tanstack/start-server-core@1.168.3
  - @tanstack/start-storage-context@1.167.3

## 0.1.3

### Patch Changes

- Updated dependencies [[`d533f87`](https://github.com/TanStack/router/commit/d533f87976704098a40b48f160b37c28c8182806)]:
  - @tanstack/router-core@1.171.0
  - @tanstack/react-router@1.170.2
  - @tanstack/react-start-server@1.167.2
  - @tanstack/start-client-core@1.169.2
  - @tanstack/start-plugin-core@1.170.3
  - @tanstack/start-server-core@1.168.2
  - @tanstack/start-storage-context@1.167.2

## 0.1.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.170.2

## 0.1.1

### Patch Changes

- Updated dependencies [[`2387a2e`](https://github.com/TanStack/router/commit/2387a2eea0683004cc400b9f71bed5944eb60110)]:
  - @tanstack/router-core@1.170.1
  - @tanstack/start-plugin-core@1.170.1
  - @tanstack/start-server-core@1.168.1
  - @tanstack/react-router@1.170.1
  - @tanstack/react-start-server@1.167.1
  - @tanstack/start-client-core@1.169.1
  - @tanstack/start-storage-context@1.167.1

## 0.1.0

### Minor Changes

- Clean minor bump, fresh start ([#7395](https://github.com/TanStack/router/pull/7395))

### Patch Changes

- Updated dependencies [[`b1c061a`](https://github.com/TanStack/router/commit/b1c061aff9185cdf5fdc08c0136382a9dce0302f), [`201e150`](https://github.com/TanStack/router/commit/201e150bd1412bae2faa9ce53f0fefcb7574ac14), [`5ae2ae5`](https://github.com/TanStack/router/commit/5ae2ae5e0f8ce32e02667a482ea9be52a6150240)]:
  - @tanstack/router-core@1.170.0
  - @tanstack/react-router@1.170.0
  - @tanstack/react-start-server@1.167.0
  - @tanstack/router-utils@1.162.0
  - @tanstack/start-client-core@1.169.0
  - @tanstack/start-fn-stubs@1.162.0
  - @tanstack/start-plugin-core@1.170.0
  - @tanstack/start-server-core@1.168.0
  - @tanstack/start-storage-context@1.167.0

## 0.0.44

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.169.20

## 0.0.43

### Patch Changes

- Updated dependencies [[`35e88f0`](https://github.com/TanStack/router/commit/35e88f04996d71019a1868b7b06ecb4ddbc9df9e)]:
  - @tanstack/router-core@1.169.2
  - @tanstack/start-client-core@1.168.2
  - @tanstack/start-plugin-core@1.169.19
  - @tanstack/start-server-core@1.167.30
  - @tanstack/react-router@1.169.2
  - @tanstack/react-start-server@1.166.52
  - @tanstack/start-storage-context@1.166.35

## 0.0.42

### Patch Changes

- Updated dependencies [[`056337e`](https://github.com/TanStack/router/commit/056337ef02ccbeaf45ec8533a227761be869e8f3)]:
  - @tanstack/router-utils@1.161.8
  - @tanstack/start-plugin-core@1.169.18

## 0.0.41

### Patch Changes

- Updated dependencies [[`afa40ef`](https://github.com/TanStack/router/commit/afa40ef46c273c53646ba33f607fc618a07ffede)]:
  - @tanstack/start-server-core@1.167.29
  - @tanstack/react-start-server@1.166.51
  - @tanstack/start-plugin-core@1.169.17

## 0.0.40

### Patch Changes

- Updated dependencies [[`709627f`](https://github.com/TanStack/router/commit/709627f3dbc6d97daa547a1401ef42a53bc4be32)]:
  - @tanstack/start-server-core@1.167.28
  - @tanstack/react-start-server@1.166.50
  - @tanstack/start-plugin-core@1.169.16

## 0.0.39

### Patch Changes

- Updated dependencies [[`238ea4a`](https://github.com/TanStack/router/commit/238ea4a4998ab3a7fd528b317e1935766ac65df8)]:
  - @tanstack/start-server-core@1.167.27
  - @tanstack/react-start-server@1.166.49
  - @tanstack/start-plugin-core@1.169.15

## 0.0.38

### Patch Changes

- Updated dependencies [[`96818b8`](https://github.com/TanStack/router/commit/96818b8ba5ead6f1f027094841330182aff415b2)]:
  - @tanstack/start-plugin-core@1.169.14

## 0.0.37

### Patch Changes

- Add compiler-driven RSC CSS auto-injection for Start RSC render APIs and wire it into the React Start Vite and Rsbuild adapters. This ensures same-file CSS module dependencies are discovered for `renderServerComponent`, `createCompositeComponent`, and JSX-based `renderToReadableStream` calls. ([#7310](https://github.com/TanStack/router/pull/7310))

  Also add a configurable server function provider module directive hook used by the React Rsbuild RSC adapter to emit `"use server-entry"` only for extracted provider files.

- Updated dependencies [[`ae453b7`](https://github.com/TanStack/router/commit/ae453b78624cac1b574f0d1efbfbf6ca03922c6c)]:
  - @tanstack/start-plugin-core@1.169.13

## 0.0.36

### Patch Changes

- Updated dependencies [[`4a1e63f`](https://github.com/TanStack/router/commit/4a1e63f1d1230b1ed8234609acad4639d8982c13)]:
  - @tanstack/router-core@1.169.1
  - @tanstack/react-router@1.169.1
  - @tanstack/react-start-server@1.166.48
  - @tanstack/start-client-core@1.168.1
  - @tanstack/start-plugin-core@1.169.12
  - @tanstack/start-server-core@1.167.26
  - @tanstack/start-storage-context@1.166.34

## 0.0.35

### Patch Changes

- Updated dependencies [[`82b0613`](https://github.com/TanStack/router/commit/82b06132af776f74603ab27977cc277d6219a845)]:
  - @tanstack/start-client-core@1.168.0
  - @tanstack/react-start-server@1.166.47
  - @tanstack/start-plugin-core@1.169.11
  - @tanstack/start-server-core@1.167.25

## 0.0.34

### Patch Changes

- Updated dependencies [[`c4256c2`](https://github.com/TanStack/router/commit/c4256c2c857f392d2031cf87821e4c36a92d0382)]:
  - @tanstack/start-plugin-core@1.169.10

## 0.0.33

### Patch Changes

- Updated dependencies [[`761fcc0`](https://github.com/TanStack/router/commit/761fcc0c96dd96721b533a1fd9e2c972f222ef94)]:
  - @tanstack/start-plugin-core@1.169.9

## 0.0.32

### Patch Changes

- Updated dependencies [[`c992495`](https://github.com/TanStack/router/commit/c992495bf4010ff4c3597bb1f3b1ba02594e857e)]:
  - @tanstack/router-core@1.169.0
  - @tanstack/react-router@1.169.0
  - @tanstack/react-start-server@1.166.46
  - @tanstack/start-client-core@1.167.22
  - @tanstack/start-plugin-core@1.169.8
  - @tanstack/start-server-core@1.167.24
  - @tanstack/start-storage-context@1.166.33

## 0.0.31

### Patch Changes

- Updated dependencies [[`b5c4183`](https://github.com/TanStack/router/commit/b5c4183ab8b44be8a75647b7f7b588ad7c146ece)]:
  - @tanstack/router-core@1.168.18
  - @tanstack/react-router@1.168.26
  - @tanstack/react-start-server@1.166.45
  - @tanstack/start-client-core@1.167.21
  - @tanstack/start-plugin-core@1.169.7
  - @tanstack/start-server-core@1.167.23
  - @tanstack/start-storage-context@1.166.32

## 0.0.30

### Patch Changes

- Re-export `RenderableServerComponent`, `RenderableServerComponentAttributes`, `RenderableServerComponentBuilder`, and `AnyRenderableServerComponent` from the package's public entries. Without these, consumers with `declaration: true` hit TS2742 on `renderServerComponent` calls and are forced to annotate handlers as `Promise<any>`. ([#7278](https://github.com/TanStack/router/pull/7278))

## 0.0.29

### Patch Changes

- Updated dependencies [[`493148b`](https://github.com/TanStack/router/commit/493148bc5378b7f9de1544d87f6aaa425c12eb34)]:
  - @tanstack/router-core@1.168.17
  - @tanstack/react-router@1.168.25
  - @tanstack/react-start-server@1.166.44
  - @tanstack/start-client-core@1.167.20
  - @tanstack/start-plugin-core@1.169.6
  - @tanstack/start-server-core@1.167.22
  - @tanstack/start-storage-context@1.166.31

## 0.0.28

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.169.5

## 0.0.27

### Patch Changes

- Updated dependencies [[`8b97002`](https://github.com/TanStack/router/commit/8b97002af3f6d15204e60c55d3f5735b78bd7efe)]:
  - @tanstack/start-client-core@1.167.19
  - @tanstack/react-start-server@1.166.43
  - @tanstack/start-plugin-core@1.169.4
  - @tanstack/start-server-core@1.167.21

## 0.0.26

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.169.3

## 0.0.25

### Patch Changes

- Updated dependencies [[`4d864ee`](https://github.com/TanStack/router/commit/4d864eebbd184265eabb563d326ab409c93feb17)]:
  - @tanstack/react-router@1.168.24
  - @tanstack/router-core@1.168.16
  - @tanstack/start-plugin-core@1.169.2
  - @tanstack/start-server-core@1.167.20
  - @tanstack/react-start-server@1.166.42
  - @tanstack/start-client-core@1.167.18
  - @tanstack/start-storage-context@1.166.30

## 0.0.24

### Patch Changes

- Updated dependencies [[`9252206`](https://github.com/TanStack/router/commit/9252206e5aeafe53e31eb7baa491d07a597c4dc6)]:
  - @tanstack/start-plugin-core@1.169.1

## 0.0.23

### Patch Changes

- Split Start plugin core bundler APIs into explicit Vite and Rsbuild subpaths so projects only need the bundler they use. Mark both `vite` and `@rsbuild/core` peers as optional where Start exposes both integrations. ([#7249](https://github.com/TanStack/router/pull/7249))

- Updated dependencies [[`dda463c`](https://github.com/TanStack/router/commit/dda463c8b571519165d3adbc337db7a0b8be1072)]:
  - @tanstack/start-plugin-core@1.169.0

## 0.0.22

### Patch Changes

- rsbuild ([#7228](https://github.com/TanStack/router/pull/7228))

- Updated dependencies [[`91a7089`](https://github.com/TanStack/router/commit/91a708989d00537a21911e74ff60bbfec8266295)]:
  - @tanstack/start-plugin-core@1.168.0
  - @tanstack/router-utils@1.161.7

## 0.0.21

### Patch Changes

- Updated dependencies [[`cd91cee`](https://github.com/TanStack/router/commit/cd91ceebb84b7b752b5ee09ac14e89ad2beb2259)]:
  - @tanstack/react-router@1.168.23
  - @tanstack/react-start-server@1.166.41

## 0.0.20

### Patch Changes

- Updated dependencies [[`f7f0025`](https://github.com/TanStack/router/commit/f7f00250f39cf0276a984558e5d427e9270d9635)]:
  - @tanstack/start-plugin-core@1.167.35

## 0.0.19

### Patch Changes

- Updated dependencies [[`e30814d`](https://github.com/TanStack/router/commit/e30814d949110ff25829de44d729ead47555940a)]:
  - @tanstack/react-router@1.168.22
  - @tanstack/react-start-server@1.166.40

## 0.0.18

### Patch Changes

- Updated dependencies [[`16f6892`](https://github.com/TanStack/router/commit/16f6892d6b7ceadf606677c5a40e743f29163aa6)]:
  - @tanstack/router-core@1.168.15
  - @tanstack/react-router@1.168.21
  - @tanstack/react-start-server@1.166.39
  - @tanstack/start-client-core@1.167.17
  - @tanstack/start-plugin-core@1.167.34
  - @tanstack/start-server-core@1.167.19
  - @tanstack/start-storage-context@1.166.29

## 0.0.17

### Patch Changes

- Updated dependencies [[`c5ad329`](https://github.com/TanStack/router/commit/c5ad32936f6adcca0c56474677b73b212498443b)]:
  - @tanstack/react-router@1.168.20
  - @tanstack/react-start-server@1.166.38

## 0.0.16

### Patch Changes

- Fix Start virtual module resolution in pnpm workspaces by serving the client entry through a real Vite virtual module. ([#7178](https://github.com/TanStack/router/pull/7178))

  Simplify Start virtual module handling by sharing a single `createVirtualModule` helper and collapsing internal `@tanstack/start-plugin-core` imports to the root export surface.

- Updated dependencies [[`a581680`](https://github.com/TanStack/router/commit/a581680a27530469751b8ab419ada9ce66da4ffe)]:
  - @tanstack/start-plugin-core@1.167.33

## 0.0.15

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.167.32

## 0.0.14

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.167.31

## 0.0.13

### Patch Changes

- Updated dependencies [[`105d056`](https://github.com/TanStack/router/commit/105d05691a247779a63e7b688aa1207cce619339)]:
  - @tanstack/react-router@1.168.19
  - @tanstack/start-plugin-core@1.167.30
  - @tanstack/react-start-server@1.166.37

## 0.0.12

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.167.29

## 0.0.11

### Patch Changes

- Updated dependencies [[`0e2c900`](https://github.com/TanStack/router/commit/0e2c9003c18ae07c09969189c028f277ea562a7a)]:
  - @tanstack/start-server-core@1.167.18
  - @tanstack/router-core@1.168.14
  - @tanstack/react-start-server@1.166.36
  - @tanstack/start-plugin-core@1.167.28
  - @tanstack/react-router@1.168.18
  - @tanstack/start-client-core@1.167.16
  - @tanstack/start-storage-context@1.166.28

## 0.0.10

### Patch Changes

- Updated dependencies [[`812792f`](https://github.com/TanStack/router/commit/812792fbda3caf97b300770855cf5641252f413b)]:
  - @tanstack/router-core@1.168.13
  - @tanstack/start-plugin-core@1.167.27
  - @tanstack/start-server-core@1.167.17
  - @tanstack/react-router@1.168.17
  - @tanstack/react-start-server@1.166.35
  - @tanstack/start-client-core@1.167.15
  - @tanstack/start-storage-context@1.166.27

## 0.0.9

### Patch Changes

- Updated dependencies [[`8ec9ca9`](https://github.com/TanStack/router/commit/8ec9ca97b472779de878c2a6510f21deb24d386c)]:
  - @tanstack/router-core@1.168.12
  - @tanstack/react-router@1.168.16
  - @tanstack/react-start-server@1.166.34
  - @tanstack/start-client-core@1.167.14
  - @tanstack/start-plugin-core@1.167.26
  - @tanstack/start-server-core@1.167.16
  - @tanstack/start-storage-context@1.166.26

## 0.0.8

### Patch Changes

- Updated dependencies [[`d3f20fb`](https://github.com/TanStack/router/commit/d3f20fbe7acf69c3bd108c5ddc9748ad47690b04)]:
  - @tanstack/start-plugin-core@1.167.25

## 0.0.7

### Patch Changes

- Updated dependencies [[`6355bb7`](https://github.com/TanStack/router/commit/6355bb75f7637ba77f06a923c18fdaf37720bb48)]:
  - @tanstack/start-server-core@1.167.15
  - @tanstack/react-router@1.168.15
  - @tanstack/router-core@1.168.11
  - @tanstack/react-start-server@1.166.33
  - @tanstack/start-plugin-core@1.167.24
  - @tanstack/start-client-core@1.167.13
  - @tanstack/start-storage-context@1.166.25

## 0.0.6

### Patch Changes

- Updated dependencies [[`459057c`](https://github.com/TanStack/router/commit/459057cd2d90cff20d20e51d4964b0a8c950555e)]:
  - @tanstack/start-client-core@1.167.12
  - @tanstack/start-server-core@1.167.14
  - @tanstack/react-router@1.168.14
  - @tanstack/router-core@1.168.10
  - @tanstack/react-start-server@1.166.32
  - @tanstack/start-plugin-core@1.167.23
  - @tanstack/start-storage-context@1.166.24

## 0.0.5

### Patch Changes

- Updated dependencies [[`f8ac427`](https://github.com/TanStack/router/commit/f8ac427000c3fec99225926e72f9f2fc7a37231f)]:
  - @tanstack/start-server-core@1.167.13
  - @tanstack/start-client-core@1.167.11
  - @tanstack/react-start-server@1.166.31
  - @tanstack/start-plugin-core@1.167.22

## 0.0.4

### Patch Changes

- Updated dependencies [[`2d53c05`](https://github.com/TanStack/router/commit/2d53c056ef0b203de8a28bc92c24e8e604205d52)]:
  - @tanstack/start-server-core@1.167.12
  - @tanstack/start-plugin-core@1.167.21
  - @tanstack/react-start-server@1.166.30

## 0.0.2

### Patch Changes

- Republish the React Start RSC package chain so fresh installs resolve a `start-plugin-core` build that exports the subpaths used by `react-start-rsc`. ([`3384abc`](https://github.com/TanStack/router/commit/3384abcffd98a68eb254b11221834bcbcdebec31))

- Updated dependencies [[`3384abc`](https://github.com/TanStack/router/commit/3384abcffd98a68eb254b11221834bcbcdebec31)]:
  - @tanstack/start-plugin-core@1.167.19

## 0.0.1

### Patch Changes

- Bump the initial release line for `@tanstack/react-start-rsc` and `@tanstack/eslint-plugin-start` to `0.0.1` after the manual `0.0.0` publish. ([#7144](https://github.com/TanStack/router/pull/7144))
