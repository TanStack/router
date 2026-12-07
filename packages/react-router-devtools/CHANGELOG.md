# @tanstack/react-router-devtools

## 1.167.5

### Patch Changes

- [#9028](https://github.com/TanStack/router/pull/9028) [`982e626`](https://github.com/TanStack/router/commit/982e6263335f362d53d21d86116553e9b22c0589) - Fix the layout of `TanStackRouterDevtoolsPanel` in a fixed-height container. The panel now fills its container, so each column scrolls on its own. Long match IDs, such as cached matches with large `loaderDeps`, wrap instead of overflowing under the age column. The embedded panel no longer shows the floating devtools' close tab above itself, and the search params copy button no longer shows the browser's default button background. At narrow widths, the stacked sections share the panel's height instead of overflowing it. The logo, which closes the panel, now has an accessible name.

- Updated dependencies [[`53169f5`](https://github.com/TanStack/router/commit/53169f5942f6b8d4461a95dd34d0f4a73851d078), [`75f1d84`](https://github.com/TanStack/router/commit/75f1d84f17c92f275cc7c16e9a4c004e1229edc6), [`7d3d3ca`](https://github.com/TanStack/router/commit/7d3d3cac8c8d89a117a2c9eb879593e0b73c3fbe), [`982e626`](https://github.com/TanStack/router/commit/982e6263335f362d53d21d86116553e9b22c0589)]:
  - @tanstack/react-router@1.171.0
  - @tanstack/router-core@1.172.0
  - @tanstack/router-devtools-core@1.168.5

## 1.167.4

### Patch Changes

- [#8959](https://github.com/TanStack/router/pull/8959) [`bb11d90`](https://github.com/TanStack/router/commit/bb11d90332edca7d897174546769622826431ee3) - Add a `trustedTypesPolicy` option, so the devtools render on pages that enforce `require-trusted-types-for 'script'`.

- Updated dependencies [[`30aaa94`](https://github.com/TanStack/router/commit/30aaa94e7c8912d4e510ccb40af8cebaf4d01c39), [`e75f0ff`](https://github.com/TanStack/router/commit/e75f0ffb2de05e6480a1214ee718fde477cd2052), [`bb11d90`](https://github.com/TanStack/router/commit/bb11d90332edca7d897174546769622826431ee3)]:
  - @tanstack/router-devtools-core@1.168.4

## 1.167.3

### Patch Changes

- Updated dependencies [[`bbf9b75`](https://github.com/TanStack/router/commit/bbf9b75808d8eee497a6dd1663f0cf08426512e0)]:
  - @tanstack/router-devtools-core@1.168.3

## 1.167.2

### Patch Changes

- Updated dependencies [[`d76a332`](https://github.com/TanStack/router/commit/d76a33284bc0668f7af4c972a6d32bd0f42b22a6), [`b747fb8`](https://github.com/TanStack/router/commit/b747fb8891b3347b1ffdfe0fa81e7d15049cb776), [`6cfb1e8`](https://github.com/TanStack/router/commit/6cfb1e8b564be282584765352250bf61747895ed), [`700a714`](https://github.com/TanStack/router/commit/700a714c5fb64199b4edfaa3273d230c9894e274), [`700a714`](https://github.com/TanStack/router/commit/700a714c5fb64199b4edfaa3273d230c9894e274), [`6387d58`](https://github.com/TanStack/router/commit/6387d581eabc6e6a3acc87a0bc924e5a38d9c8b2), [`7e349c3`](https://github.com/TanStack/router/commit/7e349c3071ef7a346698d320fc0989998ad55734), [`9b2adaf`](https://github.com/TanStack/router/commit/9b2adaf8c3fca905f156c42f6a4fe17a787afcc8), [`873c830`](https://github.com/TanStack/router/commit/873c830ccb2610a864ee697250e10fcc99772ffa), [`7e349c3`](https://github.com/TanStack/router/commit/7e349c3071ef7a346698d320fc0989998ad55734), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef), [`e9396c9`](https://github.com/TanStack/router/commit/e9396c928945d1dd6fd3f3bd8052143794f688b5), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef), [`f151ab0`](https://github.com/TanStack/router/commit/f151ab018eede64ae849b77e68f3cdf31cb95cc5), [`bc57fa3`](https://github.com/TanStack/router/commit/bc57fa3f12450cf34c731450947c7c8f1ea05e58), [`6387d58`](https://github.com/TanStack/router/commit/6387d581eabc6e6a3acc87a0bc924e5a38d9c8b2), [`9872d2a`](https://github.com/TanStack/router/commit/9872d2ac39fc05f4ef6566c0b421f71ceb115244), [`d76a332`](https://github.com/TanStack/router/commit/d76a33284bc0668f7af4c972a6d32bd0f42b22a6), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef), [`7e349c3`](https://github.com/TanStack/router/commit/7e349c3071ef7a346698d320fc0989998ad55734), [`9448caa`](https://github.com/TanStack/router/commit/9448caa03a89076b9770631c356c0cc502802c09), [`e9396c9`](https://github.com/TanStack/router/commit/e9396c928945d1dd6fd3f3bd8052143794f688b5), [`700a714`](https://github.com/TanStack/router/commit/700a714c5fb64199b4edfaa3273d230c9894e274), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef)]:
  - @tanstack/router-core@1.171.30
  - @tanstack/react-router@1.170.36
  - @tanstack/router-devtools-core@1.168.2

## 1.167.1

### Patch Changes

- Updated dependencies [[`45c4ad8`](https://github.com/TanStack/router/commit/45c4ad8d629e291fab70c37900525449e415ffcd)]:
  - @tanstack/router-core@1.171.16
  - @tanstack/react-router@1.170.19
  - @tanstack/router-devtools-core@1.168.1

## 1.167.0

### Minor Changes

- Clean minor bump, fresh start ([#7395](https://github.com/TanStack/router/pull/7395))

### Patch Changes

- Updated dependencies [[`b1c061a`](https://github.com/TanStack/router/commit/b1c061aff9185cdf5fdc08c0136382a9dce0302f), [`201e150`](https://github.com/TanStack/router/commit/201e150bd1412bae2faa9ce53f0fefcb7574ac14)]:
  - @tanstack/router-core@1.170.0
  - @tanstack/react-router@1.170.0
  - @tanstack/router-devtools-core@1.168.0

## 1.166.13

### Patch Changes

- Updated dependencies [[`6355bb7`](https://github.com/TanStack/router/commit/6355bb75f7637ba77f06a923c18fdaf37720bb48)]:
  - @tanstack/router-devtools-core@1.167.3
  - @tanstack/react-router@1.168.15
  - @tanstack/router-core@1.168.11

## 1.166.12

### Patch Changes

- Updated dependencies [[`459057c`](https://github.com/TanStack/router/commit/459057cd2d90cff20d20e51d4964b0a8c950555e)]:
  - @tanstack/router-devtools-core@1.167.2
  - @tanstack/react-router@1.168.14
  - @tanstack/router-core@1.168.10

## 1.166.11

### Patch Changes

- Updated dependencies [[`c9e1855`](https://github.com/TanStack/router/commit/c9e18555f3a5531e96de8f574cfca9edcdb18e5c)]:
  - @tanstack/router-devtools-core@1.167.1
  - @tanstack/react-router@1.168.2
  - @tanstack/router-core@1.168.2

## 1.166.10

### Patch Changes

- Updated dependencies [[`0545239`](https://github.com/TanStack/router/commit/054523900b2ee19308e5a88417dadfc6923afe30)]:
  - @tanstack/router-devtools-core@1.167.0
  - @tanstack/react-router@1.168.0
  - @tanstack/router-core@1.168.0

## 1.166.9

### Patch Changes

- build: update to vite-config 5.x (rolldown) ([#6926](https://github.com/TanStack/router/pull/6926))

- Updated dependencies [[`838b0eb`](https://github.com/TanStack/router/commit/838b0eb9a8bbbb987a0a6972c1446e01423bbd7b)]:
  - @tanstack/router-devtools-core@1.166.9
  - @tanstack/react-router@1.167.2
  - @tanstack/router-core@1.167.2

## 1.166.8

### Patch Changes

- fix: build with @tanstack/vite-config 0.4.3 ([#6923](https://github.com/TanStack/router/pull/6923))

- Updated dependencies [[`ef9b241`](https://github.com/TanStack/router/commit/ef9b241f3cfe95cee40daa96da669f0ffd4a971a)]:
  - @tanstack/router-devtools-core@1.166.8
  - @tanstack/react-router@1.167.1
  - @tanstack/router-core@1.167.1
