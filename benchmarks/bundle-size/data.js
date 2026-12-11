window.BENCHMARK_DATA = {
  "lastUpdate": 1796978108368,
  "repoUrl": "https://github.com/TanStack/router",
  "entries": {
    "Benchmark": [
      {
        "commit": {
          "author": {
            "email": "fpellet@ensc.fr",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "d8171c39948fd6c53d16f523868f74c880402583",
          "message": "feat(benchmarks): add file-based bundle-size suite + PR trend reporting (#6723)",
          "timestamp": "2026-02-21T19:28:30+01:00",
          "tree_id": "a456098db589c2174d7a767d50f2b17c44d741f3",
          "url": "https://github.com/TanStack/router/commit/d8171c39948fd6c53d16f523868f74c880402583"
        },
        "date": 1771698651021,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 88842,
            "unit": "bytes",
            "extra": "raw=279268; brotli=77219"
          },
          {
            "name": "react-router.full",
            "value": 92002,
            "unit": "bytes",
            "extra": "raw=289990; brotli=79934"
          },
          {
            "name": "solid-router.minimal",
            "value": 36910,
            "unit": "bytes",
            "extra": "raw=110457; brotli=33208"
          },
          {
            "name": "solid-router.full",
            "value": 41359,
            "unit": "bytes",
            "extra": "raw=123860; brotli=37125"
          },
          {
            "name": "vue-router.minimal",
            "value": 53145,
            "unit": "bytes",
            "extra": "raw=151409; brotli=47735"
          },
          {
            "name": "vue-router.full",
            "value": 58119,
            "unit": "bytes",
            "extra": "raw=167391; brotli=52203"
          },
          {
            "name": "react-start.minimal",
            "value": 101627,
            "unit": "bytes",
            "extra": "raw=319193; brotli=87994"
          },
          {
            "name": "react-start.full",
            "value": 105121,
            "unit": "bytes",
            "extra": "raw=329346; brotli=90841"
          },
          {
            "name": "solid-start.minimal",
            "value": 49439,
            "unit": "bytes",
            "extra": "raw=148787; brotli=43722"
          },
          {
            "name": "solid-start.full",
            "value": 55051,
            "unit": "bytes",
            "extra": "raw=165122; brotli=48473"
          }
        ]
      }
    ],
    "Bundle Size (gzip)": [
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "0ad38a710c94b218005221dad5ff0b1b8b5fd2b7",
          "message": "fix(router): reject superseded Solid and Vue render acknowledgements (#8065)\n\n* fix(router): reject superseded render acknowledgements\n\n* ci: apply automated fixes\n\n---------\n\nCo-authored-by: autofix-ci[bot] <114827586+autofix-ci[bot]@users.noreply.github.com>",
          "timestamp": "2026-08-14T09:38:09+02:00",
          "tree_id": "dfe1cee835a41f990933c27031f5052c2496ba89",
          "url": "https://github.com/TanStack/router/commit/0ad38a710c94b218005221dad5ff0b1b8b5fd2b7"
        },
        "date": 1786693260389,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85854,
            "unit": "bytes",
            "extra": "raw=268782; brotli=74725; initial_gzip=85712"
          },
          {
            "name": "react-router.full",
            "value": 89447,
            "unit": "bytes",
            "extra": "raw=280772; brotli=77795; initial_gzip=89309"
          },
          {
            "name": "solid-router.minimal",
            "value": 33978,
            "unit": "bytes",
            "extra": "raw=98594; brotli=30615; initial_gzip=33850"
          },
          {
            "name": "solid-router.full",
            "value": 38910,
            "unit": "bytes",
            "extra": "raw=113578; brotli=35006; initial_gzip=38784"
          },
          {
            "name": "vue-router.minimal",
            "value": 50767,
            "unit": "bytes",
            "extra": "raw=141754; brotli=45841; initial_gzip=50644"
          },
          {
            "name": "vue-router.full",
            "value": 56523,
            "unit": "bytes",
            "extra": "raw=160399; brotli=50862; initial_gzip=56395"
          },
          {
            "name": "react-start.minimal",
            "value": 98980,
            "unit": "bytes",
            "extra": "raw=312007; brotli=85805; initial_gzip=98839"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99715,
            "unit": "bytes",
            "extra": "raw=313396; brotli=86535; initial_gzip=98858"
          },
          {
            "name": "react-start.full",
            "value": 102230,
            "unit": "bytes",
            "extra": "raw=321960; brotli=88603; initial_gzip=102090"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102365,
            "unit": "bytes",
            "extra": "raw=322672; brotli=88256; initial_gzip=102190"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102779,
            "unit": "bytes",
            "extra": "raw=323631; brotli=88629; initial_gzip=102610"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105765,
            "unit": "bytes",
            "extra": "raw=333006; brotli=91115; initial_gzip=105590"
          },
          {
            "name": "solid-start.minimal",
            "value": 47057,
            "unit": "bytes",
            "extra": "raw=140635; brotli=41899; initial_gzip=46928"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50207,
            "unit": "bytes",
            "extra": "raw=148273; brotli=44683; initial_gzip=46993"
          },
          {
            "name": "solid-start.full",
            "value": 52256,
            "unit": "bytes",
            "extra": "raw=156393; brotli=46282; initial_gzip=52128"
          },
          {
            "name": "vue-start.minimal",
            "value": 67206,
            "unit": "bytes",
            "extra": "raw=193797; brotli=59812; initial_gzip=67077"
          },
          {
            "name": "vue-start.full",
            "value": 71106,
            "unit": "bytes",
            "extra": "raw=206396; brotli=63183; initial_gzip=70979"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "31882c7fa87debef236228831655cb112c20ce90",
          "message": "fix(router): reuse resolved lazy route components (#8054)\n\n* fix(router): reuse resolved lazy route components\n\n* fix vue inconsistency\n\n* fix(router): clear resolved lazy component preload",
          "timestamp": "2026-08-14T13:30:20+02:00",
          "tree_id": "539053121e2576805e16393d761fc5ea412e7756",
          "url": "https://github.com/TanStack/router/commit/31882c7fa87debef236228831655cb112c20ce90"
        },
        "date": 1786707234111,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85856,
            "unit": "bytes",
            "extra": "raw=268799; brotli=74801; initial_gzip=85717"
          },
          {
            "name": "react-router.full",
            "value": 89453,
            "unit": "bytes",
            "extra": "raw=280789; brotli=77732; initial_gzip=89315"
          },
          {
            "name": "solid-router.minimal",
            "value": 33979,
            "unit": "bytes",
            "extra": "raw=98611; brotli=30674; initial_gzip=33853"
          },
          {
            "name": "solid-router.full",
            "value": 38913,
            "unit": "bytes",
            "extra": "raw=113595; brotli=35041; initial_gzip=38787"
          },
          {
            "name": "vue-router.minimal",
            "value": 50780,
            "unit": "bytes",
            "extra": "raw=141794; brotli=45833; initial_gzip=50652"
          },
          {
            "name": "vue-router.full",
            "value": 56524,
            "unit": "bytes",
            "extra": "raw=160439; brotli=50776; initial_gzip=56399"
          },
          {
            "name": "react-start.minimal",
            "value": 98982,
            "unit": "bytes",
            "extra": "raw=312024; brotli=85808; initial_gzip=98844"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99712,
            "unit": "bytes",
            "extra": "raw=313413; brotli=86422; initial_gzip=98863"
          },
          {
            "name": "react-start.full",
            "value": 102238,
            "unit": "bytes",
            "extra": "raw=321977; brotli=88598; initial_gzip=102098"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102370,
            "unit": "bytes",
            "extra": "raw=322689; brotli=88242; initial_gzip=102195"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102784,
            "unit": "bytes",
            "extra": "raw=323648; brotli=88675; initial_gzip=102615"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105770,
            "unit": "bytes",
            "extra": "raw=333023; brotli=91066; initial_gzip=105595"
          },
          {
            "name": "solid-start.minimal",
            "value": 47059,
            "unit": "bytes",
            "extra": "raw=140652; brotli=41902; initial_gzip=46931"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50209,
            "unit": "bytes",
            "extra": "raw=148290; brotli=44748; initial_gzip=46995"
          },
          {
            "name": "solid-start.full",
            "value": 52260,
            "unit": "bytes",
            "extra": "raw=156410; brotli=46257; initial_gzip=52132"
          },
          {
            "name": "vue-start.minimal",
            "value": 67214,
            "unit": "bytes",
            "extra": "raw=193837; brotli=59840; initial_gzip=67087"
          },
          {
            "name": "vue-start.full",
            "value": 71113,
            "unit": "bytes",
            "extra": "raw=206436; brotli=63211; initial_gzip=70985"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "0c25a7b43b5331ee6ebf94d50e9793002783adab",
          "message": "fix(react-router): avoid Suspense above root documents (#8055)\n\n* fix(react-router): avoid suspense above root documents\n\n* test(react-start): cover root document hydration\n\n* test(react-router): remove indirect hydration assertion\n\n* perf(react-router): reduce suspense wrapper bundle size\n\n* test(react-start): isolate root hydration regression\n\n* fix(react-router): preserve root suspense in CSR\n\n* refactor(react-router): simplify root suspense checks\n\n* fix(react-router): preserve functional ssr classification",
          "timestamp": "2026-08-14T13:34:08+02:00",
          "tree_id": "e2aee61e49f4895b065c6372de75edaa50ba9084",
          "url": "https://github.com/TanStack/router/commit/0c25a7b43b5331ee6ebf94d50e9793002783adab"
        },
        "date": 1786707647516,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85910,
            "unit": "bytes",
            "extra": "raw=268957; brotli=74759; initial_gzip=85772"
          },
          {
            "name": "react-router.full",
            "value": 89494,
            "unit": "bytes",
            "extra": "raw=280951; brotli=77959; initial_gzip=89357"
          },
          {
            "name": "solid-router.minimal",
            "value": 33979,
            "unit": "bytes",
            "extra": "raw=98611; brotli=30674; initial_gzip=33853"
          },
          {
            "name": "solid-router.full",
            "value": 38913,
            "unit": "bytes",
            "extra": "raw=113595; brotli=35041; initial_gzip=38787"
          },
          {
            "name": "vue-router.minimal",
            "value": 50780,
            "unit": "bytes",
            "extra": "raw=141794; brotli=45833; initial_gzip=50652"
          },
          {
            "name": "vue-router.full",
            "value": 56524,
            "unit": "bytes",
            "extra": "raw=160439; brotli=50776; initial_gzip=56399"
          },
          {
            "name": "react-start.minimal",
            "value": 99042,
            "unit": "bytes",
            "extra": "raw=312182; brotli=85846; initial_gzip=98902"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99782,
            "unit": "bytes",
            "extra": "raw=313571; brotli=86576; initial_gzip=98920"
          },
          {
            "name": "react-start.full",
            "value": 102291,
            "unit": "bytes",
            "extra": "raw=322132; brotli=88574; initial_gzip=102151"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102431,
            "unit": "bytes",
            "extra": "raw=322847; brotli=88396; initial_gzip=102256"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102846,
            "unit": "bytes",
            "extra": "raw=323806; brotli=88740; initial_gzip=102677"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105832,
            "unit": "bytes",
            "extra": "raw=333181; brotli=91196; initial_gzip=105657"
          },
          {
            "name": "solid-start.minimal",
            "value": 47059,
            "unit": "bytes",
            "extra": "raw=140652; brotli=41902; initial_gzip=46931"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50209,
            "unit": "bytes",
            "extra": "raw=148290; brotli=44748; initial_gzip=46995"
          },
          {
            "name": "solid-start.full",
            "value": 52260,
            "unit": "bytes",
            "extra": "raw=156410; brotli=46257; initial_gzip=52132"
          },
          {
            "name": "vue-start.minimal",
            "value": 67214,
            "unit": "bytes",
            "extra": "raw=193837; brotli=59840; initial_gzip=67087"
          },
          {
            "name": "vue-start.full",
            "value": 71113,
            "unit": "bytes",
            "extra": "raw=206436; brotli=63211; initial_gzip=70985"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "53b63cf6fbec51699dbf2f1800eb72bceac3dce2",
          "message": "ci: Version Packages (#8052)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-08-14T14:05:28+02:00",
          "tree_id": "4636d83ee4e28f8517d2f24263432a7fde16b058",
          "url": "https://github.com/TanStack/router/commit/53b63cf6fbec51699dbf2f1800eb72bceac3dce2"
        },
        "date": 1786709343392,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85910,
            "unit": "bytes",
            "extra": "raw=268957; brotli=74759; initial_gzip=85772"
          },
          {
            "name": "react-router.full",
            "value": 89494,
            "unit": "bytes",
            "extra": "raw=280951; brotli=77959; initial_gzip=89357"
          },
          {
            "name": "solid-router.minimal",
            "value": 33979,
            "unit": "bytes",
            "extra": "raw=98611; brotli=30674; initial_gzip=33853"
          },
          {
            "name": "solid-router.full",
            "value": 38913,
            "unit": "bytes",
            "extra": "raw=113595; brotli=35041; initial_gzip=38787"
          },
          {
            "name": "vue-router.minimal",
            "value": 50780,
            "unit": "bytes",
            "extra": "raw=141794; brotli=45833; initial_gzip=50652"
          },
          {
            "name": "vue-router.full",
            "value": 56524,
            "unit": "bytes",
            "extra": "raw=160439; brotli=50776; initial_gzip=56399"
          },
          {
            "name": "react-start.minimal",
            "value": 99042,
            "unit": "bytes",
            "extra": "raw=312182; brotli=85846; initial_gzip=98902"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99782,
            "unit": "bytes",
            "extra": "raw=313571; brotli=86576; initial_gzip=98920"
          },
          {
            "name": "react-start.full",
            "value": 102291,
            "unit": "bytes",
            "extra": "raw=322132; brotli=88574; initial_gzip=102151"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102431,
            "unit": "bytes",
            "extra": "raw=322847; brotli=88396; initial_gzip=102256"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102846,
            "unit": "bytes",
            "extra": "raw=323806; brotli=88740; initial_gzip=102677"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105832,
            "unit": "bytes",
            "extra": "raw=333181; brotli=91196; initial_gzip=105657"
          },
          {
            "name": "solid-start.minimal",
            "value": 47059,
            "unit": "bytes",
            "extra": "raw=140652; brotli=41902; initial_gzip=46931"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50209,
            "unit": "bytes",
            "extra": "raw=148290; brotli=44748; initial_gzip=46995"
          },
          {
            "name": "solid-start.full",
            "value": 52260,
            "unit": "bytes",
            "extra": "raw=156410; brotli=46257; initial_gzip=52132"
          },
          {
            "name": "vue-start.minimal",
            "value": 67214,
            "unit": "bytes",
            "extra": "raw=193837; brotli=59840; initial_gzip=67087"
          },
          {
            "name": "vue-start.full",
            "value": 71113,
            "unit": "bytes",
            "extra": "raw=206436; brotli=63211; initial_gzip=70985"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "cf6ab178b39e7628bf784759f384e0f4230e6d9e",
          "message": "perf(router-core): inline isFunction utility (#8069)",
          "timestamp": "2026-08-14T21:03:47+02:00",
          "tree_id": "0b0f177eaab4a8bb59a6173b315d1102dfe5c35f",
          "url": "https://github.com/TanStack/router/commit/cf6ab178b39e7628bf784759f384e0f4230e6d9e"
        },
        "date": 1786734639524,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85887,
            "unit": "bytes",
            "extra": "raw=268820; brotli=74761; initial_gzip=85748"
          },
          {
            "name": "react-router.full",
            "value": 89461,
            "unit": "bytes",
            "extra": "raw=280806; brotli=77940; initial_gzip=89321"
          },
          {
            "name": "solid-router.minimal",
            "value": 33948,
            "unit": "bytes",
            "extra": "raw=98480; brotli=30638; initial_gzip=33822"
          },
          {
            "name": "solid-router.full",
            "value": 38887,
            "unit": "bytes",
            "extra": "raw=113468; brotli=35029; initial_gzip=38759"
          },
          {
            "name": "vue-router.minimal",
            "value": 50731,
            "unit": "bytes",
            "extra": "raw=141665; brotli=45785; initial_gzip=50603"
          },
          {
            "name": "vue-router.full",
            "value": 56474,
            "unit": "bytes",
            "extra": "raw=160307; brotli=50864; initial_gzip=56344"
          },
          {
            "name": "react-start.minimal",
            "value": 98994,
            "unit": "bytes",
            "extra": "raw=312055; brotli=85829; initial_gzip=98855"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99744,
            "unit": "bytes",
            "extra": "raw=313443; brotli=86480; initial_gzip=98882"
          },
          {
            "name": "react-start.full",
            "value": 102232,
            "unit": "bytes",
            "extra": "raw=322014; brotli=88544; initial_gzip=102094"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102427,
            "unit": "bytes",
            "extra": "raw=322777; brotli=88414; initial_gzip=102252"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102844,
            "unit": "bytes",
            "extra": "raw=323736; brotli=88679; initial_gzip=102675"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105829,
            "unit": "bytes",
            "extra": "raw=333111; brotli=91208; initial_gzip=105654"
          },
          {
            "name": "solid-start.minimal",
            "value": 47004,
            "unit": "bytes",
            "extra": "raw=140524; brotli=41885; initial_gzip=46873"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50165,
            "unit": "bytes",
            "extra": "raw=148162; brotli=44709; initial_gzip=46951"
          },
          {
            "name": "solid-start.full",
            "value": 52223,
            "unit": "bytes",
            "extra": "raw=156282; brotli=46264; initial_gzip=52095"
          },
          {
            "name": "vue-start.minimal",
            "value": 67176,
            "unit": "bytes",
            "extra": "raw=193705; brotli=59788; initial_gzip=67047"
          },
          {
            "name": "vue-start.full",
            "value": 71077,
            "unit": "bytes",
            "extra": "raw=206304; brotli=63100; initial_gzip=70948"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "bdaf73a4063ee2b02e3c9cc105ad10ce82a5a0ff",
          "message": "perf(router-core): inline buildWithMatches inside buildLocation (#8070)\n\n* perf(router-core): inline buildWithMatches inside buildLocation\n\n* better cleanup",
          "timestamp": "2026-08-14T22:47:45+02:00",
          "tree_id": "3f40ddf649b105593d944a5f7b25083b49784094",
          "url": "https://github.com/TanStack/router/commit/bdaf73a4063ee2b02e3c9cc105ad10ce82a5a0ff"
        },
        "date": 1786740660729,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85852,
            "unit": "bytes",
            "extra": "raw=268771; brotli=74678; initial_gzip=85714"
          },
          {
            "name": "react-router.full",
            "value": 89427,
            "unit": "bytes",
            "extra": "raw=280757; brotli=77831; initial_gzip=89286"
          },
          {
            "name": "solid-router.minimal",
            "value": 33910,
            "unit": "bytes",
            "extra": "raw=98431; brotli=30563; initial_gzip=33785"
          },
          {
            "name": "solid-router.full",
            "value": 38849,
            "unit": "bytes",
            "extra": "raw=113419; brotli=34992; initial_gzip=38723"
          },
          {
            "name": "vue-router.minimal",
            "value": 50691,
            "unit": "bytes",
            "extra": "raw=141616; brotli=45760; initial_gzip=50565"
          },
          {
            "name": "vue-router.full",
            "value": 56436,
            "unit": "bytes",
            "extra": "raw=160258; brotli=50800; initial_gzip=56310"
          },
          {
            "name": "react-start.minimal",
            "value": 98959,
            "unit": "bytes",
            "extra": "raw=312006; brotli=85668; initial_gzip=98818"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99706,
            "unit": "bytes",
            "extra": "raw=313394; brotli=86507; initial_gzip=98847"
          },
          {
            "name": "react-start.full",
            "value": 102196,
            "unit": "bytes",
            "extra": "raw=321965; brotli=88563; initial_gzip=102059"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102378,
            "unit": "bytes",
            "extra": "raw=322635; brotli=88254; initial_gzip=102203"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102793,
            "unit": "bytes",
            "extra": "raw=323594; brotli=88672; initial_gzip=102624"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105777,
            "unit": "bytes",
            "extra": "raw=332969; brotli=91106; initial_gzip=105602"
          },
          {
            "name": "solid-start.minimal",
            "value": 46968,
            "unit": "bytes",
            "extra": "raw=140475; brotli=41819; initial_gzip=46840"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50128,
            "unit": "bytes",
            "extra": "raw=148113; brotli=44651; initial_gzip=46915"
          },
          {
            "name": "solid-start.full",
            "value": 52189,
            "unit": "bytes",
            "extra": "raw=156233; brotli=46270; initial_gzip=52059"
          },
          {
            "name": "vue-start.minimal",
            "value": 67135,
            "unit": "bytes",
            "extra": "raw=193656; brotli=59734; initial_gzip=67008"
          },
          {
            "name": "vue-start.full",
            "value": 71040,
            "unit": "bytes",
            "extra": "raw=206255; brotli=63123; initial_gzip=70916"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "11dfc93669829d6e4312f19af4327de3e0a240b9",
          "message": "ci: Version Packages (#8075)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-08-15T00:08:52+02:00",
          "tree_id": "2cd4c391036bad3cf989f6f5af1f543856b863cf",
          "url": "https://github.com/TanStack/router/commit/11dfc93669829d6e4312f19af4327de3e0a240b9"
        },
        "date": 1786745501112,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85852,
            "unit": "bytes",
            "extra": "raw=268771; brotli=74678; initial_gzip=85714"
          },
          {
            "name": "react-router.full",
            "value": 89427,
            "unit": "bytes",
            "extra": "raw=280757; brotli=77831; initial_gzip=89286"
          },
          {
            "name": "solid-router.minimal",
            "value": 33910,
            "unit": "bytes",
            "extra": "raw=98431; brotli=30563; initial_gzip=33785"
          },
          {
            "name": "solid-router.full",
            "value": 38849,
            "unit": "bytes",
            "extra": "raw=113419; brotli=34992; initial_gzip=38723"
          },
          {
            "name": "vue-router.minimal",
            "value": 50691,
            "unit": "bytes",
            "extra": "raw=141616; brotli=45760; initial_gzip=50565"
          },
          {
            "name": "vue-router.full",
            "value": 56436,
            "unit": "bytes",
            "extra": "raw=160258; brotli=50800; initial_gzip=56310"
          },
          {
            "name": "react-start.minimal",
            "value": 98959,
            "unit": "bytes",
            "extra": "raw=312006; brotli=85668; initial_gzip=98818"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99706,
            "unit": "bytes",
            "extra": "raw=313394; brotli=86507; initial_gzip=98847"
          },
          {
            "name": "react-start.full",
            "value": 102196,
            "unit": "bytes",
            "extra": "raw=321965; brotli=88563; initial_gzip=102059"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102378,
            "unit": "bytes",
            "extra": "raw=322635; brotli=88254; initial_gzip=102203"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102793,
            "unit": "bytes",
            "extra": "raw=323594; brotli=88672; initial_gzip=102624"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105777,
            "unit": "bytes",
            "extra": "raw=332969; brotli=91106; initial_gzip=105602"
          },
          {
            "name": "solid-start.minimal",
            "value": 46968,
            "unit": "bytes",
            "extra": "raw=140475; brotli=41819; initial_gzip=46840"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50128,
            "unit": "bytes",
            "extra": "raw=148113; brotli=44651; initial_gzip=46915"
          },
          {
            "name": "solid-start.full",
            "value": 52189,
            "unit": "bytes",
            "extra": "raw=156233; brotli=46270; initial_gzip=52059"
          },
          {
            "name": "vue-start.minimal",
            "value": 67135,
            "unit": "bytes",
            "extra": "raw=193656; brotli=59734; initial_gzip=67008"
          },
          {
            "name": "vue-start.full",
            "value": 71040,
            "unit": "bytes",
            "extra": "raw=206255; brotli=63123; initial_gzip=70916"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "f75cada01707e51fb9650dd301bc04f8b2265a2a",
          "message": "perf(react-router): direct export of CatchBoundary class component, remove function wrapper (#8068)\n\nbundle(react-router): direct export of CatchBoundary class component, remove function wrapper",
          "timestamp": "2026-08-15T08:52:06+02:00",
          "tree_id": "ff5350b4d44a96b14f38eedeef28ed4f37f87326",
          "url": "https://github.com/TanStack/router/commit/f75cada01707e51fb9650dd301bc04f8b2265a2a"
        },
        "date": 1786776921476,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85840,
            "unit": "bytes",
            "extra": "raw=268722; brotli=74672; initial_gzip=85700"
          },
          {
            "name": "react-router.full",
            "value": 89417,
            "unit": "bytes",
            "extra": "raw=280712; brotli=77673; initial_gzip=89276"
          },
          {
            "name": "solid-router.minimal",
            "value": 33910,
            "unit": "bytes",
            "extra": "raw=98431; brotli=30563; initial_gzip=33785"
          },
          {
            "name": "solid-router.full",
            "value": 38849,
            "unit": "bytes",
            "extra": "raw=113419; brotli=34992; initial_gzip=38723"
          },
          {
            "name": "vue-router.minimal",
            "value": 50691,
            "unit": "bytes",
            "extra": "raw=141616; brotli=45760; initial_gzip=50565"
          },
          {
            "name": "vue-router.full",
            "value": 56436,
            "unit": "bytes",
            "extra": "raw=160258; brotli=50800; initial_gzip=56310"
          },
          {
            "name": "react-start.minimal",
            "value": 98940,
            "unit": "bytes",
            "extra": "raw=311965; brotli=85737; initial_gzip=98800"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99682,
            "unit": "bytes",
            "extra": "raw=313354; brotli=86375; initial_gzip=98822"
          },
          {
            "name": "react-start.full",
            "value": 102198,
            "unit": "bytes",
            "extra": "raw=321916; brotli=88587; initial_gzip=102057"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102363,
            "unit": "bytes",
            "extra": "raw=322593; brotli=88310; initial_gzip=102188"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102779,
            "unit": "bytes",
            "extra": "raw=323552; brotli=88659; initial_gzip=102610"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105766,
            "unit": "bytes",
            "extra": "raw=332927; brotli=91074; initial_gzip=105591"
          },
          {
            "name": "solid-start.minimal",
            "value": 46968,
            "unit": "bytes",
            "extra": "raw=140475; brotli=41819; initial_gzip=46840"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50128,
            "unit": "bytes",
            "extra": "raw=148113; brotli=44651; initial_gzip=46915"
          },
          {
            "name": "solid-start.full",
            "value": 52189,
            "unit": "bytes",
            "extra": "raw=156233; brotli=46270; initial_gzip=52059"
          },
          {
            "name": "vue-start.minimal",
            "value": 67135,
            "unit": "bytes",
            "extra": "raw=193656; brotli=59734; initial_gzip=67008"
          },
          {
            "name": "vue-start.full",
            "value": 71040,
            "unit": "bytes",
            "extra": "raw=206255; brotli=63123; initial_gzip=70916"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "f97188fdb4c3964bd47b556a904cd85e3142d06e",
          "message": "chore: localize package dependencies (#8078)",
          "timestamp": "2026-08-15T13:42:24+02:00",
          "tree_id": "570e6b43644a57a9a5ebb5f7abd94266a96164e3",
          "url": "https://github.com/TanStack/router/commit/f97188fdb4c3964bd47b556a904cd85e3142d06e"
        },
        "date": 1786794330897,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85840,
            "unit": "bytes",
            "extra": "raw=268722; brotli=74672; initial_gzip=85700"
          },
          {
            "name": "react-router.full",
            "value": 89417,
            "unit": "bytes",
            "extra": "raw=280712; brotli=77673; initial_gzip=89276"
          },
          {
            "name": "solid-router.minimal",
            "value": 33910,
            "unit": "bytes",
            "extra": "raw=98431; brotli=30563; initial_gzip=33785"
          },
          {
            "name": "solid-router.full",
            "value": 38849,
            "unit": "bytes",
            "extra": "raw=113419; brotli=34992; initial_gzip=38723"
          },
          {
            "name": "vue-router.minimal",
            "value": 50691,
            "unit": "bytes",
            "extra": "raw=141616; brotli=45760; initial_gzip=50565"
          },
          {
            "name": "vue-router.full",
            "value": 56436,
            "unit": "bytes",
            "extra": "raw=160258; brotli=50800; initial_gzip=56310"
          },
          {
            "name": "react-start.minimal",
            "value": 98940,
            "unit": "bytes",
            "extra": "raw=311965; brotli=85737; initial_gzip=98800"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99682,
            "unit": "bytes",
            "extra": "raw=313354; brotli=86375; initial_gzip=98822"
          },
          {
            "name": "react-start.full",
            "value": 102198,
            "unit": "bytes",
            "extra": "raw=321916; brotli=88587; initial_gzip=102057"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102363,
            "unit": "bytes",
            "extra": "raw=322593; brotli=88310; initial_gzip=102188"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102779,
            "unit": "bytes",
            "extra": "raw=323552; brotli=88659; initial_gzip=102610"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105766,
            "unit": "bytes",
            "extra": "raw=332927; brotli=91074; initial_gzip=105591"
          },
          {
            "name": "solid-start.minimal",
            "value": 46968,
            "unit": "bytes",
            "extra": "raw=140475; brotli=41819; initial_gzip=46840"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50128,
            "unit": "bytes",
            "extra": "raw=148113; brotli=44651; initial_gzip=46915"
          },
          {
            "name": "solid-start.full",
            "value": 52189,
            "unit": "bytes",
            "extra": "raw=156233; brotli=46270; initial_gzip=52059"
          },
          {
            "name": "vue-start.minimal",
            "value": 67135,
            "unit": "bytes",
            "extra": "raw=193656; brotli=59734; initial_gzip=67008"
          },
          {
            "name": "vue-start.full",
            "value": 71040,
            "unit": "bytes",
            "extra": "raw=206255; brotli=63123; initial_gzip=70916"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "63d2cc9155ff5374112f7d067d0b278bafeb8486",
          "message": "fix(router-core): remove navigation rollback (#8092)\n\n* fix(router-core): remove navigation rollback\n\n* test(react-start): update failed HMR refresh expectation",
          "timestamp": "2026-08-18T14:09:37+02:00",
          "tree_id": "ac342932b5c3727baab667575782b53324d53c1c",
          "url": "https://github.com/TanStack/router/commit/63d2cc9155ff5374112f7d067d0b278bafeb8486"
        },
        "date": 1787055164017,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85828,
            "unit": "bytes",
            "extra": "raw=268920; brotli=74750; initial_gzip=85688"
          },
          {
            "name": "react-router.full",
            "value": 89409,
            "unit": "bytes",
            "extra": "raw=280915; brotli=77788; initial_gzip=89271"
          },
          {
            "name": "solid-router.minimal",
            "value": 33973,
            "unit": "bytes",
            "extra": "raw=98798; brotli=30714; initial_gzip=33849"
          },
          {
            "name": "solid-router.full",
            "value": 38931,
            "unit": "bytes",
            "extra": "raw=113790; brotli=35048; initial_gzip=38804"
          },
          {
            "name": "vue-router.minimal",
            "value": 50694,
            "unit": "bytes",
            "extra": "raw=141845; brotli=45844; initial_gzip=50569"
          },
          {
            "name": "vue-router.full",
            "value": 56439,
            "unit": "bytes",
            "extra": "raw=160487; brotli=50733; initial_gzip=56311"
          },
          {
            "name": "react-start.minimal",
            "value": 99021,
            "unit": "bytes",
            "extra": "raw=312192; brotli=85836; initial_gzip=98883"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99763,
            "unit": "bytes",
            "extra": "raw=313581; brotli=86444; initial_gzip=98903"
          },
          {
            "name": "react-start.full",
            "value": 102259,
            "unit": "bytes",
            "extra": "raw=322163; brotli=88637; initial_gzip=102119"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102419,
            "unit": "bytes",
            "extra": "raw=322792; brotli=88324; initial_gzip=102244"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102832,
            "unit": "bytes",
            "extra": "raw=323751; brotli=88775; initial_gzip=102663"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105817,
            "unit": "bytes",
            "extra": "raw=333126; brotli=91209; initial_gzip=105642"
          },
          {
            "name": "solid-start.minimal",
            "value": 47115,
            "unit": "bytes",
            "extra": "raw=140879; brotli=41941; initial_gzip=46987"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50270,
            "unit": "bytes",
            "extra": "raw=148519; brotli=44785; initial_gzip=47060"
          },
          {
            "name": "solid-start.full",
            "value": 52313,
            "unit": "bytes",
            "extra": "raw=156633; brotli=46437; initial_gzip=52183"
          },
          {
            "name": "vue-start.minimal",
            "value": 67226,
            "unit": "bytes",
            "extra": "raw=193909; brotli=59737; initial_gzip=67096"
          },
          {
            "name": "vue-start.full",
            "value": 71139,
            "unit": "bytes",
            "extra": "raw=206508; brotli=63173; initial_gzip=71013"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "a78f2af5b49ba21d50398611f55fa4195cb83e67",
          "message": "ci: Version Packages (#8079)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-08-18T17:12:28+02:00",
          "tree_id": "14a0e8769aa63331b93c91754e091096026105bb",
          "url": "https://github.com/TanStack/router/commit/a78f2af5b49ba21d50398611f55fa4195cb83e67"
        },
        "date": 1787066144806,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85828,
            "unit": "bytes",
            "extra": "raw=268920; brotli=74750; initial_gzip=85688"
          },
          {
            "name": "react-router.full",
            "value": 89409,
            "unit": "bytes",
            "extra": "raw=280915; brotli=77788; initial_gzip=89271"
          },
          {
            "name": "solid-router.minimal",
            "value": 33973,
            "unit": "bytes",
            "extra": "raw=98798; brotli=30714; initial_gzip=33849"
          },
          {
            "name": "solid-router.full",
            "value": 38931,
            "unit": "bytes",
            "extra": "raw=113790; brotli=35048; initial_gzip=38804"
          },
          {
            "name": "vue-router.minimal",
            "value": 50694,
            "unit": "bytes",
            "extra": "raw=141845; brotli=45844; initial_gzip=50569"
          },
          {
            "name": "vue-router.full",
            "value": 56439,
            "unit": "bytes",
            "extra": "raw=160487; brotli=50733; initial_gzip=56311"
          },
          {
            "name": "react-start.minimal",
            "value": 99021,
            "unit": "bytes",
            "extra": "raw=312192; brotli=85836; initial_gzip=98883"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99763,
            "unit": "bytes",
            "extra": "raw=313581; brotli=86444; initial_gzip=98903"
          },
          {
            "name": "react-start.full",
            "value": 102259,
            "unit": "bytes",
            "extra": "raw=322163; brotli=88637; initial_gzip=102119"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102419,
            "unit": "bytes",
            "extra": "raw=322792; brotli=88324; initial_gzip=102244"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102832,
            "unit": "bytes",
            "extra": "raw=323751; brotli=88775; initial_gzip=102663"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105817,
            "unit": "bytes",
            "extra": "raw=333126; brotli=91209; initial_gzip=105642"
          },
          {
            "name": "solid-start.minimal",
            "value": 47115,
            "unit": "bytes",
            "extra": "raw=140879; brotli=41941; initial_gzip=46987"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50270,
            "unit": "bytes",
            "extra": "raw=148519; brotli=44785; initial_gzip=47060"
          },
          {
            "name": "solid-start.full",
            "value": 52313,
            "unit": "bytes",
            "extra": "raw=156633; brotli=46437; initial_gzip=52183"
          },
          {
            "name": "vue-start.minimal",
            "value": 67226,
            "unit": "bytes",
            "extra": "raw=193909; brotli=59737; initial_gzip=67096"
          },
          {
            "name": "vue-start.full",
            "value": 71139,
            "unit": "bytes",
            "extra": "raw=206508; brotli=63173; initial_gzip=71013"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "92749aba6e91835c236f4eefe85cf965e328d25c",
          "message": "perf(router-core): cache route mask misses (#8111)\n\n* perf(router-core): cache route mask misses\n\n* test(router-core): restore route mask cache spy",
          "timestamp": "2026-08-19T11:24:35+02:00",
          "tree_id": "2a32c50727bd2bc47d456484eabdec484efef723",
          "url": "https://github.com/TanStack/router/commit/92749aba6e91835c236f4eefe85cf965e328d25c"
        },
        "date": 1787131895693,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85850,
            "unit": "bytes",
            "extra": "raw=269069; brotli=74725; initial_gzip=85711"
          },
          {
            "name": "react-router.full",
            "value": 89441,
            "unit": "bytes",
            "extra": "raw=281064; brotli=77890; initial_gzip=89301"
          },
          {
            "name": "solid-router.minimal",
            "value": 33988,
            "unit": "bytes",
            "extra": "raw=98947; brotli=30737; initial_gzip=33862"
          },
          {
            "name": "solid-router.full",
            "value": 38955,
            "unit": "bytes",
            "extra": "raw=113939; brotli=35065; initial_gzip=38828"
          },
          {
            "name": "vue-router.minimal",
            "value": 50727,
            "unit": "bytes",
            "extra": "raw=141994; brotli=45827; initial_gzip=50598"
          },
          {
            "name": "vue-router.full",
            "value": 56471,
            "unit": "bytes",
            "extra": "raw=160636; brotli=50834; initial_gzip=56344"
          },
          {
            "name": "react-start.minimal",
            "value": 99057,
            "unit": "bytes",
            "extra": "raw=312341; brotli=85844; initial_gzip=98917"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99798,
            "unit": "bytes",
            "extra": "raw=313730; brotli=86525; initial_gzip=98938"
          },
          {
            "name": "react-start.full",
            "value": 102291,
            "unit": "bytes",
            "extra": "raw=322312; brotli=88608; initial_gzip=102152"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102477,
            "unit": "bytes",
            "extra": "raw=322949; brotli=88395; initial_gzip=102302"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102891,
            "unit": "bytes",
            "extra": "raw=323908; brotli=88830; initial_gzip=102722"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105875,
            "unit": "bytes",
            "extra": "raw=333283; brotli=91221; initial_gzip=105700"
          },
          {
            "name": "solid-start.minimal",
            "value": 47142,
            "unit": "bytes",
            "extra": "raw=141028; brotli=41997; initial_gzip=47011"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50287,
            "unit": "bytes",
            "extra": "raw=148668; brotli=44768; initial_gzip=47079"
          },
          {
            "name": "solid-start.full",
            "value": 52332,
            "unit": "bytes",
            "extra": "raw=156782; brotli=46436; initial_gzip=52203"
          },
          {
            "name": "vue-start.minimal",
            "value": 67254,
            "unit": "bytes",
            "extra": "raw=194058; brotli=59848; initial_gzip=67129"
          },
          {
            "name": "vue-start.full",
            "value": 71173,
            "unit": "bytes",
            "extra": "raw=206657; brotli=63221; initial_gzip=71044"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "4fcbcde90d1c356baa741a98f3947b36b821ecc6",
          "message": "ci: Version Packages (#8119)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-08-19T13:22:14+02:00",
          "tree_id": "4ec1be60cac0a81bfa34c22d533748b5d4e35aaf",
          "url": "https://github.com/TanStack/router/commit/4fcbcde90d1c356baa741a98f3947b36b821ecc6"
        },
        "date": 1787138921649,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85850,
            "unit": "bytes",
            "extra": "raw=269069; brotli=74725; initial_gzip=85711"
          },
          {
            "name": "react-router.full",
            "value": 89441,
            "unit": "bytes",
            "extra": "raw=281064; brotli=77890; initial_gzip=89301"
          },
          {
            "name": "solid-router.minimal",
            "value": 33988,
            "unit": "bytes",
            "extra": "raw=98947; brotli=30737; initial_gzip=33862"
          },
          {
            "name": "solid-router.full",
            "value": 38955,
            "unit": "bytes",
            "extra": "raw=113939; brotli=35065; initial_gzip=38828"
          },
          {
            "name": "vue-router.minimal",
            "value": 50727,
            "unit": "bytes",
            "extra": "raw=141994; brotli=45827; initial_gzip=50598"
          },
          {
            "name": "vue-router.full",
            "value": 56471,
            "unit": "bytes",
            "extra": "raw=160636; brotli=50834; initial_gzip=56344"
          },
          {
            "name": "react-start.minimal",
            "value": 99057,
            "unit": "bytes",
            "extra": "raw=312341; brotli=85844; initial_gzip=98917"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99798,
            "unit": "bytes",
            "extra": "raw=313730; brotli=86525; initial_gzip=98938"
          },
          {
            "name": "react-start.full",
            "value": 102291,
            "unit": "bytes",
            "extra": "raw=322312; brotli=88608; initial_gzip=102152"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102477,
            "unit": "bytes",
            "extra": "raw=322949; brotli=88395; initial_gzip=102302"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102891,
            "unit": "bytes",
            "extra": "raw=323908; brotli=88830; initial_gzip=102722"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105875,
            "unit": "bytes",
            "extra": "raw=333283; brotli=91221; initial_gzip=105700"
          },
          {
            "name": "solid-start.minimal",
            "value": 47142,
            "unit": "bytes",
            "extra": "raw=141028; brotli=41997; initial_gzip=47011"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50287,
            "unit": "bytes",
            "extra": "raw=148668; brotli=44768; initial_gzip=47079"
          },
          {
            "name": "solid-start.full",
            "value": 52332,
            "unit": "bytes",
            "extra": "raw=156782; brotli=46436; initial_gzip=52203"
          },
          {
            "name": "vue-start.minimal",
            "value": 67254,
            "unit": "bytes",
            "extra": "raw=194058; brotli=59848; initial_gzip=67129"
          },
          {
            "name": "vue-start.full",
            "value": 71173,
            "unit": "bytes",
            "extra": "raw=206657; brotli=63221; initial_gzip=71044"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "7557415669ca5401b4e8af03314655aab5303767",
          "message": "test(router-core): assert state structural sharing (#8121)",
          "timestamp": "2026-08-19T13:48:51+02:00",
          "tree_id": "01ee3225a7932b1f42f00cf3af78810049fc4205",
          "url": "https://github.com/TanStack/router/commit/7557415669ca5401b4e8af03314655aab5303767"
        },
        "date": 1787140550518,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85850,
            "unit": "bytes",
            "extra": "raw=269069; brotli=74725; initial_gzip=85711"
          },
          {
            "name": "react-router.full",
            "value": 89441,
            "unit": "bytes",
            "extra": "raw=281064; brotli=77890; initial_gzip=89301"
          },
          {
            "name": "solid-router.minimal",
            "value": 33988,
            "unit": "bytes",
            "extra": "raw=98947; brotli=30737; initial_gzip=33862"
          },
          {
            "name": "solid-router.full",
            "value": 38955,
            "unit": "bytes",
            "extra": "raw=113939; brotli=35065; initial_gzip=38828"
          },
          {
            "name": "vue-router.minimal",
            "value": 50727,
            "unit": "bytes",
            "extra": "raw=141994; brotli=45827; initial_gzip=50598"
          },
          {
            "name": "vue-router.full",
            "value": 56471,
            "unit": "bytes",
            "extra": "raw=160636; brotli=50834; initial_gzip=56344"
          },
          {
            "name": "react-start.minimal",
            "value": 99057,
            "unit": "bytes",
            "extra": "raw=312341; brotli=85844; initial_gzip=98917"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99798,
            "unit": "bytes",
            "extra": "raw=313730; brotli=86525; initial_gzip=98938"
          },
          {
            "name": "react-start.full",
            "value": 102291,
            "unit": "bytes",
            "extra": "raw=322312; brotli=88608; initial_gzip=102152"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102477,
            "unit": "bytes",
            "extra": "raw=322949; brotli=88395; initial_gzip=102302"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102891,
            "unit": "bytes",
            "extra": "raw=323908; brotli=88830; initial_gzip=102722"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105875,
            "unit": "bytes",
            "extra": "raw=333283; brotli=91221; initial_gzip=105700"
          },
          {
            "name": "solid-start.minimal",
            "value": 47142,
            "unit": "bytes",
            "extra": "raw=141028; brotli=41997; initial_gzip=47011"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50287,
            "unit": "bytes",
            "extra": "raw=148668; brotli=44768; initial_gzip=47079"
          },
          {
            "name": "solid-start.full",
            "value": 52332,
            "unit": "bytes",
            "extra": "raw=156782; brotli=46436; initial_gzip=52203"
          },
          {
            "name": "vue-start.minimal",
            "value": 67254,
            "unit": "bytes",
            "extra": "raw=194058; brotli=59848; initial_gzip=67129"
          },
          {
            "name": "vue-start.full",
            "value": 71173,
            "unit": "bytes",
            "extra": "raw=206657; brotli=63221; initial_gzip=71044"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "fa652872812c9433ba8b9d9a285e51b535e7367c",
          "message": "perf(router): remove prebuilt preload locations (#8132)",
          "timestamp": "2026-08-20T23:17:16+02:00",
          "tree_id": "25ec10bc580807aa1415de6953ffc1078938acd1",
          "url": "https://github.com/TanStack/router/commit/fa652872812c9433ba8b9d9a285e51b535e7367c"
        },
        "date": 1787260823103,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85838,
            "unit": "bytes",
            "extra": "raw=269033; brotli=74629; initial_gzip=85698"
          },
          {
            "name": "react-router.full",
            "value": 89423,
            "unit": "bytes",
            "extra": "raw=281028; brotli=77961; initial_gzip=89283"
          },
          {
            "name": "solid-router.minimal",
            "value": 33983,
            "unit": "bytes",
            "extra": "raw=98908; brotli=30641; initial_gzip=33857"
          },
          {
            "name": "solid-router.full",
            "value": 38936,
            "unit": "bytes",
            "extra": "raw=113900; brotli=35105; initial_gzip=38809"
          },
          {
            "name": "vue-router.minimal",
            "value": 50706,
            "unit": "bytes",
            "extra": "raw=141951; brotli=45797; initial_gzip=50581"
          },
          {
            "name": "vue-router.full",
            "value": 56450,
            "unit": "bytes",
            "extra": "raw=160593; brotli=50806; initial_gzip=56324"
          },
          {
            "name": "react-start.minimal",
            "value": 99038,
            "unit": "bytes",
            "extra": "raw=312305; brotli=85721; initial_gzip=98899"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99784,
            "unit": "bytes",
            "extra": "raw=313694; brotli=86429; initial_gzip=98920"
          },
          {
            "name": "react-start.full",
            "value": 102273,
            "unit": "bytes",
            "extra": "raw=322276; brotli=88540; initial_gzip=102134"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102440,
            "unit": "bytes",
            "extra": "raw=322820; brotli=88411; initial_gzip=102265"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102854,
            "unit": "bytes",
            "extra": "raw=323779; brotli=88707; initial_gzip=102685"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105846,
            "unit": "bytes",
            "extra": "raw=333154; brotli=91296; initial_gzip=105671"
          },
          {
            "name": "solid-start.minimal",
            "value": 47121,
            "unit": "bytes",
            "extra": "raw=140991; brotli=41863; initial_gzip=46992"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50263,
            "unit": "bytes",
            "extra": "raw=148627; brotli=44889; initial_gzip=47055"
          },
          {
            "name": "solid-start.full",
            "value": 52327,
            "unit": "bytes",
            "extra": "raw=156747; brotli=46364; initial_gzip=52199"
          },
          {
            "name": "vue-start.minimal",
            "value": 67234,
            "unit": "bytes",
            "extra": "raw=194015; brotli=59763; initial_gzip=67109"
          },
          {
            "name": "vue-start.full",
            "value": 71151,
            "unit": "bytes",
            "extra": "raw=206614; brotli=63124; initial_gzip=71024"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "cb281d70c1f5fe780f9d07bc500ea3a284a4e04b",
          "message": "fix(router-core): preserve context during reloads (#8130)\n\n* fix(router-core): preserve context during reloads\n\n* ci: apply automated fixes\n\n* test(router): consolidate issue 8115 coverage\n\n* fix(vue-router): react to provider context changes\n\n* fix(router-core): refine context reconstruction\n\n* bytes\n\n* type fixes\n\n* context + immediate UI on load\n\n* coderabbit is happy\n\n* no context in pending/error/notFound components\n\n* changesets\n\n---------\n\nCo-authored-by: autofix-ci[bot] <114827586+autofix-ci[bot]@users.noreply.github.com>",
          "timestamp": "2026-08-20T23:34:06+02:00",
          "tree_id": "ec26d80e10f7026904d5624311b0aed06beb10c0",
          "url": "https://github.com/TanStack/router/commit/cb281d70c1f5fe780f9d07bc500ea3a284a4e04b"
        },
        "date": 1787261837211,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85864,
            "unit": "bytes",
            "extra": "raw=269091; brotli=74780; initial_gzip=85723"
          },
          {
            "name": "react-router.full",
            "value": 89444,
            "unit": "bytes",
            "extra": "raw=281086; brotli=77847; initial_gzip=89305"
          },
          {
            "name": "solid-router.minimal",
            "value": 33994,
            "unit": "bytes",
            "extra": "raw=98957; brotli=30680; initial_gzip=33866"
          },
          {
            "name": "solid-router.full",
            "value": 38943,
            "unit": "bytes",
            "extra": "raw=113949; brotli=35098; initial_gzip=38818"
          },
          {
            "name": "vue-router.minimal",
            "value": 50724,
            "unit": "bytes",
            "extra": "raw=142000; brotli=45758; initial_gzip=50596"
          },
          {
            "name": "vue-router.full",
            "value": 56466,
            "unit": "bytes",
            "extra": "raw=160642; brotli=50837; initial_gzip=56339"
          },
          {
            "name": "react-start.minimal",
            "value": 99067,
            "unit": "bytes",
            "extra": "raw=312382; brotli=85821; initial_gzip=98928"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99807,
            "unit": "bytes",
            "extra": "raw=313771; brotli=86512; initial_gzip=98948"
          },
          {
            "name": "react-start.full",
            "value": 102308,
            "unit": "bytes",
            "extra": "raw=322353; brotli=88605; initial_gzip=102169"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102455,
            "unit": "bytes",
            "extra": "raw=322899; brotli=88482; initial_gzip=102280"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102872,
            "unit": "bytes",
            "extra": "raw=323858; brotli=88751; initial_gzip=102703"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105858,
            "unit": "bytes",
            "extra": "raw=333233; brotli=91120; initial_gzip=105683"
          },
          {
            "name": "solid-start.minimal",
            "value": 47145,
            "unit": "bytes",
            "extra": "raw=141059; brotli=41946; initial_gzip=47015"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50293,
            "unit": "bytes",
            "extra": "raw=148695; brotli=44780; initial_gzip=47080"
          },
          {
            "name": "solid-start.full",
            "value": 52349,
            "unit": "bytes",
            "extra": "raw=156815; brotli=46394; initial_gzip=52220"
          },
          {
            "name": "vue-start.minimal",
            "value": 67256,
            "unit": "bytes",
            "extra": "raw=194083; brotli=59895; initial_gzip=67128"
          },
          {
            "name": "vue-start.full",
            "value": 71175,
            "unit": "bytes",
            "extra": "raw=206682; brotli=63236; initial_gzip=71051"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "d83a8964c25072b72c3144dfceadabba974b225e",
          "message": "ci: improve bundle size PR table (#8148)",
          "timestamp": "2026-08-22T05:45:16+02:00",
          "tree_id": "d21647f00851951bd8ca19f7cdf8add833ed1497",
          "url": "https://github.com/TanStack/router/commit/d83a8964c25072b72c3144dfceadabba974b225e"
        },
        "date": 1787370512987,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85864,
            "unit": "bytes",
            "extra": "raw=269091; brotli=74780; initial_gzip=85723"
          },
          {
            "name": "react-router.full",
            "value": 89444,
            "unit": "bytes",
            "extra": "raw=281086; brotli=77847; initial_gzip=89305"
          },
          {
            "name": "solid-router.minimal",
            "value": 33994,
            "unit": "bytes",
            "extra": "raw=98957; brotli=30680; initial_gzip=33866"
          },
          {
            "name": "solid-router.full",
            "value": 38943,
            "unit": "bytes",
            "extra": "raw=113949; brotli=35098; initial_gzip=38818"
          },
          {
            "name": "vue-router.minimal",
            "value": 50724,
            "unit": "bytes",
            "extra": "raw=142000; brotli=45758; initial_gzip=50596"
          },
          {
            "name": "vue-router.full",
            "value": 56466,
            "unit": "bytes",
            "extra": "raw=160642; brotli=50837; initial_gzip=56339"
          },
          {
            "name": "react-start.minimal",
            "value": 99067,
            "unit": "bytes",
            "extra": "raw=312382; brotli=85821; initial_gzip=98928"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99807,
            "unit": "bytes",
            "extra": "raw=313771; brotli=86512; initial_gzip=98948"
          },
          {
            "name": "react-start.full",
            "value": 102308,
            "unit": "bytes",
            "extra": "raw=322353; brotli=88605; initial_gzip=102169"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102455,
            "unit": "bytes",
            "extra": "raw=322899; brotli=88482; initial_gzip=102280"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102872,
            "unit": "bytes",
            "extra": "raw=323858; brotli=88751; initial_gzip=102703"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105858,
            "unit": "bytes",
            "extra": "raw=333233; brotli=91120; initial_gzip=105683"
          },
          {
            "name": "solid-start.minimal",
            "value": 47145,
            "unit": "bytes",
            "extra": "raw=141059; brotli=41946; initial_gzip=47015"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50293,
            "unit": "bytes",
            "extra": "raw=148695; brotli=44780; initial_gzip=47080"
          },
          {
            "name": "solid-start.full",
            "value": 52349,
            "unit": "bytes",
            "extra": "raw=156815; brotli=46394; initial_gzip=52220"
          },
          {
            "name": "vue-start.minimal",
            "value": 67256,
            "unit": "bytes",
            "extra": "raw=194083; brotli=59895; initial_gzip=67128"
          },
          {
            "name": "vue-start.full",
            "value": 71175,
            "unit": "bytes",
            "extra": "raw=206682; brotli=63236; initial_gzip=71051"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "chenjiahan.jait@bytedance.com",
            "name": "Jiahan Chen",
            "username": "chenjiahan"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "aab01dec7592430bdd66cec426c2747cac9bd4ca",
          "message": "chore(start): remove redundant splitChunks config from React plugin (#8136)",
          "timestamp": "2026-08-22T09:48:38+02:00",
          "tree_id": "db0eb617fa2425466a6df561eebad97d5208ba18",
          "url": "https://github.com/TanStack/router/commit/aab01dec7592430bdd66cec426c2747cac9bd4ca"
        },
        "date": 1787385121782,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85864,
            "unit": "bytes",
            "extra": "raw=269091; brotli=74780; initial_gzip=85723"
          },
          {
            "name": "react-router.full",
            "value": 89444,
            "unit": "bytes",
            "extra": "raw=281086; brotli=77847; initial_gzip=89305"
          },
          {
            "name": "solid-router.minimal",
            "value": 33994,
            "unit": "bytes",
            "extra": "raw=98957; brotli=30680; initial_gzip=33866"
          },
          {
            "name": "solid-router.full",
            "value": 38943,
            "unit": "bytes",
            "extra": "raw=113949; brotli=35098; initial_gzip=38818"
          },
          {
            "name": "vue-router.minimal",
            "value": 50724,
            "unit": "bytes",
            "extra": "raw=142000; brotli=45758; initial_gzip=50596"
          },
          {
            "name": "vue-router.full",
            "value": 56466,
            "unit": "bytes",
            "extra": "raw=160642; brotli=50837; initial_gzip=56339"
          },
          {
            "name": "react-start.minimal",
            "value": 99067,
            "unit": "bytes",
            "extra": "raw=312382; brotli=85821; initial_gzip=98928"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99807,
            "unit": "bytes",
            "extra": "raw=313771; brotli=86512; initial_gzip=98948"
          },
          {
            "name": "react-start.full",
            "value": 102308,
            "unit": "bytes",
            "extra": "raw=322353; brotli=88605; initial_gzip=102169"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102455,
            "unit": "bytes",
            "extra": "raw=322899; brotli=88482; initial_gzip=102280"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102872,
            "unit": "bytes",
            "extra": "raw=323858; brotli=88751; initial_gzip=102703"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105858,
            "unit": "bytes",
            "extra": "raw=333233; brotli=91120; initial_gzip=105683"
          },
          {
            "name": "solid-start.minimal",
            "value": 47145,
            "unit": "bytes",
            "extra": "raw=141059; brotli=41946; initial_gzip=47015"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50293,
            "unit": "bytes",
            "extra": "raw=148695; brotli=44780; initial_gzip=47080"
          },
          {
            "name": "solid-start.full",
            "value": 52349,
            "unit": "bytes",
            "extra": "raw=156815; brotli=46394; initial_gzip=52220"
          },
          {
            "name": "vue-start.minimal",
            "value": 67256,
            "unit": "bytes",
            "extra": "raw=194083; brotli=59895; initial_gzip=67128"
          },
          {
            "name": "vue-start.full",
            "value": 71175,
            "unit": "bytes",
            "extra": "raw=206682; brotli=63236; initial_gzip=71051"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "81e4a79da2612cf74096cd21cb4f11db2bb0743d",
          "message": "perf(router-core): reduce client loader bundle size (#8150)\n\n* perf(router-core): reduce client loader bundle size\n\n* ci: apply automated fixes\n\n---------\n\nCo-authored-by: autofix-ci[bot] <114827586+autofix-ci[bot]@users.noreply.github.com>",
          "timestamp": "2026-08-22T17:42:10+02:00",
          "tree_id": "383a678b4375aea5a1091c27c97481f1fba6bb46",
          "url": "https://github.com/TanStack/router/commit/81e4a79da2612cf74096cd21cb4f11db2bb0743d"
        },
        "date": 1787413526691,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85811,
            "unit": "bytes",
            "extra": "raw=268731; brotli=74634; initial_gzip=85671"
          },
          {
            "name": "react-router.full",
            "value": 89396,
            "unit": "bytes",
            "extra": "raw=280724; brotli=77777; initial_gzip=89256"
          },
          {
            "name": "solid-router.minimal",
            "value": 33935,
            "unit": "bytes",
            "extra": "raw=98590; brotli=30690; initial_gzip=33809"
          },
          {
            "name": "solid-router.full",
            "value": 38885,
            "unit": "bytes",
            "extra": "raw=113580; brotli=35006; initial_gzip=38761"
          },
          {
            "name": "vue-router.minimal",
            "value": 50666,
            "unit": "bytes",
            "extra": "raw=141633; brotli=45766; initial_gzip=50543"
          },
          {
            "name": "vue-router.full",
            "value": 56425,
            "unit": "bytes",
            "extra": "raw=160278; brotli=50774; initial_gzip=56298"
          },
          {
            "name": "react-start.minimal",
            "value": 99024,
            "unit": "bytes",
            "extra": "raw=312014; brotli=85780; initial_gzip=98884"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99769,
            "unit": "bytes",
            "extra": "raw=313403; brotli=86491; initial_gzip=98907"
          },
          {
            "name": "react-start.full",
            "value": 102262,
            "unit": "bytes",
            "extra": "raw=321980; brotli=88633; initial_gzip=102122"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102404,
            "unit": "bytes",
            "extra": "raw=322589; brotli=88228; initial_gzip=102229"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102822,
            "unit": "bytes",
            "extra": "raw=323548; brotli=88708; initial_gzip=102653"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105807,
            "unit": "bytes",
            "extra": "raw=332923; brotli=91068; initial_gzip=105632"
          },
          {
            "name": "solid-start.minimal",
            "value": 47095,
            "unit": "bytes",
            "extra": "raw=140684; brotli=41839; initial_gzip=46965"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50247,
            "unit": "bytes",
            "extra": "raw=148324; brotli=44736; initial_gzip=47037"
          },
          {
            "name": "solid-start.full",
            "value": 52300,
            "unit": "bytes",
            "extra": "raw=156439; brotli=46370; initial_gzip=52171"
          },
          {
            "name": "vue-start.minimal",
            "value": 67208,
            "unit": "bytes",
            "extra": "raw=193709; brotli=59823; initial_gzip=67086"
          },
          {
            "name": "vue-start.full",
            "value": 71124,
            "unit": "bytes",
            "extra": "raw=206314; brotli=63224; initial_gzip=70998"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "eb9ddac3e2c80a0a58a451bebd9f05cbe025b172",
          "message": "test(router-core): document U+0130 affix limitation (#8149)\n\n* fix(router-core): match Unicode wildcard suffixes\n\n* ci: apply automated fixes\n\n* refactor(router-core): clarify wildcard suffix boundaries\n\n* fix(router-core): handle Unicode parameter affixes\n\n* test(router-core): document U+0130 affix limitation\n\n---------\n\nCo-authored-by: autofix-ci[bot] <114827586+autofix-ci[bot]@users.noreply.github.com>",
          "timestamp": "2026-08-22T18:16:43+02:00",
          "tree_id": "184b1815d0e98bcf3d5deb30ff238b6b89d760cc",
          "url": "https://github.com/TanStack/router/commit/eb9ddac3e2c80a0a58a451bebd9f05cbe025b172"
        },
        "date": 1787415593554,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85811,
            "unit": "bytes",
            "extra": "raw=268731; brotli=74634; initial_gzip=85671"
          },
          {
            "name": "react-router.full",
            "value": 89396,
            "unit": "bytes",
            "extra": "raw=280724; brotli=77777; initial_gzip=89256"
          },
          {
            "name": "solid-router.minimal",
            "value": 33935,
            "unit": "bytes",
            "extra": "raw=98590; brotli=30690; initial_gzip=33809"
          },
          {
            "name": "solid-router.full",
            "value": 38885,
            "unit": "bytes",
            "extra": "raw=113580; brotli=35006; initial_gzip=38761"
          },
          {
            "name": "vue-router.minimal",
            "value": 50666,
            "unit": "bytes",
            "extra": "raw=141633; brotli=45766; initial_gzip=50543"
          },
          {
            "name": "vue-router.full",
            "value": 56425,
            "unit": "bytes",
            "extra": "raw=160278; brotli=50774; initial_gzip=56298"
          },
          {
            "name": "react-start.minimal",
            "value": 99024,
            "unit": "bytes",
            "extra": "raw=312014; brotli=85780; initial_gzip=98884"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99769,
            "unit": "bytes",
            "extra": "raw=313403; brotli=86491; initial_gzip=98907"
          },
          {
            "name": "react-start.full",
            "value": 102262,
            "unit": "bytes",
            "extra": "raw=321980; brotli=88633; initial_gzip=102122"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102404,
            "unit": "bytes",
            "extra": "raw=322589; brotli=88228; initial_gzip=102229"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102822,
            "unit": "bytes",
            "extra": "raw=323548; brotli=88708; initial_gzip=102653"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105807,
            "unit": "bytes",
            "extra": "raw=332923; brotli=91068; initial_gzip=105632"
          },
          {
            "name": "solid-start.minimal",
            "value": 47095,
            "unit": "bytes",
            "extra": "raw=140684; brotli=41839; initial_gzip=46965"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50247,
            "unit": "bytes",
            "extra": "raw=148324; brotli=44736; initial_gzip=47037"
          },
          {
            "name": "solid-start.full",
            "value": 52300,
            "unit": "bytes",
            "extra": "raw=156439; brotli=46370; initial_gzip=52171"
          },
          {
            "name": "vue-start.minimal",
            "value": 67208,
            "unit": "bytes",
            "extra": "raw=193709; brotli=59823; initial_gzip=67086"
          },
          {
            "name": "vue-start.full",
            "value": 71124,
            "unit": "bytes",
            "extra": "raw=206314; brotli=63224; initial_gzip=70998"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "0eb45738c07f53ce618d486aac1aa709f4d725ca",
          "message": "fix(router-core): reject overlapping parameter affixes (#8154)\n\n* fix(router-core): reject overlapping parameter affixes\n\n* perf(router-core): reduce affix overlap check size\n\n* test(router-core): assert affix match parameters\n\n* ci: apply automated fixes\n\n* perf(router-core): normalize route affixes\n\n* ci: apply automated fixes\n\n* add test case\n\n---------\n\nCo-authored-by: autofix-ci[bot] <114827586+autofix-ci[bot]@users.noreply.github.com>",
          "timestamp": "2026-08-22T21:47:42+02:00",
          "tree_id": "e0a1b60635732bd3d1cf74138a42dced870942ca",
          "url": "https://github.com/TanStack/router/commit/0eb45738c07f53ce618d486aac1aa709f4d725ca"
        },
        "date": 1787428248285,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85816,
            "unit": "bytes",
            "extra": "raw=268768; brotli=74712; initial_gzip=85678"
          },
          {
            "name": "react-router.full",
            "value": 89400,
            "unit": "bytes",
            "extra": "raw=280761; brotli=77752; initial_gzip=89261"
          },
          {
            "name": "solid-router.minimal",
            "value": 33938,
            "unit": "bytes",
            "extra": "raw=98627; brotli=30620; initial_gzip=33812"
          },
          {
            "name": "solid-router.full",
            "value": 38890,
            "unit": "bytes",
            "extra": "raw=113617; brotli=35010; initial_gzip=38762"
          },
          {
            "name": "vue-router.minimal",
            "value": 50671,
            "unit": "bytes",
            "extra": "raw=141670; brotli=45704; initial_gzip=50544"
          },
          {
            "name": "vue-router.full",
            "value": 56432,
            "unit": "bytes",
            "extra": "raw=160315; brotli=50714; initial_gzip=56306"
          },
          {
            "name": "react-start.minimal",
            "value": 99036,
            "unit": "bytes",
            "extra": "raw=312051; brotli=85747; initial_gzip=98897"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99774,
            "unit": "bytes",
            "extra": "raw=313440; brotli=86490; initial_gzip=98916"
          },
          {
            "name": "react-start.full",
            "value": 102268,
            "unit": "bytes",
            "extra": "raw=322017; brotli=88668; initial_gzip=102128"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102409,
            "unit": "bytes",
            "extra": "raw=322626; brotli=88342; initial_gzip=102234"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102826,
            "unit": "bytes",
            "extra": "raw=323585; brotli=88751; initial_gzip=102657"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105810,
            "unit": "bytes",
            "extra": "raw=332960; brotli=91156; initial_gzip=105635"
          },
          {
            "name": "solid-start.minimal",
            "value": 47094,
            "unit": "bytes",
            "extra": "raw=140721; brotli=41917; initial_gzip=46965"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50251,
            "unit": "bytes",
            "extra": "raw=148361; brotli=44736; initial_gzip=47039"
          },
          {
            "name": "solid-start.full",
            "value": 52303,
            "unit": "bytes",
            "extra": "raw=156476; brotli=46379; initial_gzip=52173"
          },
          {
            "name": "vue-start.minimal",
            "value": 67219,
            "unit": "bytes",
            "extra": "raw=193746; brotli=59816; initial_gzip=67091"
          },
          {
            "name": "vue-start.full",
            "value": 71136,
            "unit": "bytes",
            "extra": "raw=206351; brotli=63129; initial_gzip=71008"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "a5a5bacc8fdf30b7823caf0a94908c3e0db27aa2",
          "message": "ci: Version Packages (#8133)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-08-23T00:53:08+02:00",
          "tree_id": "bcafbeedbfacaebf2fa183f172814443175e1214",
          "url": "https://github.com/TanStack/router/commit/a5a5bacc8fdf30b7823caf0a94908c3e0db27aa2"
        },
        "date": 1787439383852,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85816,
            "unit": "bytes",
            "extra": "raw=268768; brotli=74712; initial_gzip=85678"
          },
          {
            "name": "react-router.full",
            "value": 89400,
            "unit": "bytes",
            "extra": "raw=280761; brotli=77752; initial_gzip=89261"
          },
          {
            "name": "solid-router.minimal",
            "value": 33938,
            "unit": "bytes",
            "extra": "raw=98627; brotli=30620; initial_gzip=33812"
          },
          {
            "name": "solid-router.full",
            "value": 38890,
            "unit": "bytes",
            "extra": "raw=113617; brotli=35010; initial_gzip=38762"
          },
          {
            "name": "vue-router.minimal",
            "value": 50671,
            "unit": "bytes",
            "extra": "raw=141670; brotli=45704; initial_gzip=50544"
          },
          {
            "name": "vue-router.full",
            "value": 56432,
            "unit": "bytes",
            "extra": "raw=160315; brotli=50714; initial_gzip=56306"
          },
          {
            "name": "react-start.minimal",
            "value": 99036,
            "unit": "bytes",
            "extra": "raw=312051; brotli=85747; initial_gzip=98897"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99774,
            "unit": "bytes",
            "extra": "raw=313440; brotli=86490; initial_gzip=98916"
          },
          {
            "name": "react-start.full",
            "value": 102268,
            "unit": "bytes",
            "extra": "raw=322017; brotli=88668; initial_gzip=102128"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102409,
            "unit": "bytes",
            "extra": "raw=322626; brotli=88342; initial_gzip=102234"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102826,
            "unit": "bytes",
            "extra": "raw=323585; brotli=88751; initial_gzip=102657"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105810,
            "unit": "bytes",
            "extra": "raw=332960; brotli=91156; initial_gzip=105635"
          },
          {
            "name": "solid-start.minimal",
            "value": 47094,
            "unit": "bytes",
            "extra": "raw=140721; brotli=41917; initial_gzip=46965"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50251,
            "unit": "bytes",
            "extra": "raw=148361; brotli=44736; initial_gzip=47039"
          },
          {
            "name": "solid-start.full",
            "value": 52303,
            "unit": "bytes",
            "extra": "raw=156476; brotli=46379; initial_gzip=52173"
          },
          {
            "name": "vue-start.minimal",
            "value": 67219,
            "unit": "bytes",
            "extra": "raw=193746; brotli=59816; initial_gzip=67091"
          },
          {
            "name": "vue-start.full",
            "value": 71136,
            "unit": "bytes",
            "extra": "raw=206351; brotli=63129; initial_gzip=71008"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "9f8990b5150338695c8870cbe443edadf2b7b825",
          "message": "test(router-core): assert sequential asset projection (#8152)",
          "timestamp": "2026-08-23T11:43:22+02:00",
          "tree_id": "a68849321264c962d3456eac7073d09e1ae79141",
          "url": "https://github.com/TanStack/router/commit/9f8990b5150338695c8870cbe443edadf2b7b825"
        },
        "date": 1787478395420,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85816,
            "unit": "bytes",
            "extra": "raw=268768; brotli=74712; initial_gzip=85678"
          },
          {
            "name": "react-router.full",
            "value": 89400,
            "unit": "bytes",
            "extra": "raw=280761; brotli=77752; initial_gzip=89261"
          },
          {
            "name": "solid-router.minimal",
            "value": 33938,
            "unit": "bytes",
            "extra": "raw=98627; brotli=30620; initial_gzip=33812"
          },
          {
            "name": "solid-router.full",
            "value": 38890,
            "unit": "bytes",
            "extra": "raw=113617; brotli=35010; initial_gzip=38762"
          },
          {
            "name": "vue-router.minimal",
            "value": 50671,
            "unit": "bytes",
            "extra": "raw=141670; brotli=45704; initial_gzip=50544"
          },
          {
            "name": "vue-router.full",
            "value": 56432,
            "unit": "bytes",
            "extra": "raw=160315; brotli=50714; initial_gzip=56306"
          },
          {
            "name": "react-start.minimal",
            "value": 99036,
            "unit": "bytes",
            "extra": "raw=312051; brotli=85747; initial_gzip=98897"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99774,
            "unit": "bytes",
            "extra": "raw=313440; brotli=86490; initial_gzip=98916"
          },
          {
            "name": "react-start.full",
            "value": 102268,
            "unit": "bytes",
            "extra": "raw=322017; brotli=88668; initial_gzip=102128"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102409,
            "unit": "bytes",
            "extra": "raw=322626; brotli=88342; initial_gzip=102234"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102826,
            "unit": "bytes",
            "extra": "raw=323585; brotli=88751; initial_gzip=102657"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105810,
            "unit": "bytes",
            "extra": "raw=332960; brotli=91156; initial_gzip=105635"
          },
          {
            "name": "solid-start.minimal",
            "value": 47094,
            "unit": "bytes",
            "extra": "raw=140721; brotli=41917; initial_gzip=46965"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50251,
            "unit": "bytes",
            "extra": "raw=148361; brotli=44736; initial_gzip=47039"
          },
          {
            "name": "solid-start.full",
            "value": 52303,
            "unit": "bytes",
            "extra": "raw=156476; brotli=46379; initial_gzip=52173"
          },
          {
            "name": "vue-start.minimal",
            "value": 67219,
            "unit": "bytes",
            "extra": "raw=193746; brotli=59816; initial_gzip=67091"
          },
          {
            "name": "vue-start.full",
            "value": 71136,
            "unit": "bytes",
            "extra": "raw=206351; brotli=63129; initial_gzip=71008"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "ebf13ed51725d6b472546e26fce7ae1e36d0c9cd",
          "message": "add react-start-query-integration bundlesize benchmark scenario (#8153)\n\n* add react-start-query-integration bundlesize benchmark scenario\n\n* bump query",
          "timestamp": "2026-08-25T19:43:21+02:00",
          "tree_id": "f367ed82e9e0c6fb84559156f7d3b5150062d455",
          "url": "https://github.com/TanStack/router/commit/ebf13ed51725d6b472546e26fce7ae1e36d0c9cd"
        },
        "date": 1787679973203,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85816,
            "unit": "bytes",
            "extra": "raw=268768; brotli=74712; initial_gzip=85678"
          },
          {
            "name": "react-router.full",
            "value": 89400,
            "unit": "bytes",
            "extra": "raw=280761; brotli=77752; initial_gzip=89261"
          },
          {
            "name": "solid-router.minimal",
            "value": 33938,
            "unit": "bytes",
            "extra": "raw=98627; brotli=30620; initial_gzip=33812"
          },
          {
            "name": "solid-router.full",
            "value": 38890,
            "unit": "bytes",
            "extra": "raw=113617; brotli=35010; initial_gzip=38762"
          },
          {
            "name": "vue-router.minimal",
            "value": 50671,
            "unit": "bytes",
            "extra": "raw=141670; brotli=45704; initial_gzip=50544"
          },
          {
            "name": "vue-router.full",
            "value": 56432,
            "unit": "bytes",
            "extra": "raw=160315; brotli=50714; initial_gzip=56306"
          },
          {
            "name": "react-start.minimal",
            "value": 99036,
            "unit": "bytes",
            "extra": "raw=312051; brotli=85747; initial_gzip=98897"
          },
          {
            "name": "react-start.query-integration",
            "value": 106550,
            "unit": "bytes",
            "extra": "raw=339212; brotli=92295; initial_gzip=106410"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99774,
            "unit": "bytes",
            "extra": "raw=313440; brotli=86490; initial_gzip=98916"
          },
          {
            "name": "react-start.full",
            "value": 102268,
            "unit": "bytes",
            "extra": "raw=322017; brotli=88668; initial_gzip=102128"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102409,
            "unit": "bytes",
            "extra": "raw=322626; brotli=88342; initial_gzip=102234"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102826,
            "unit": "bytes",
            "extra": "raw=323585; brotli=88751; initial_gzip=102657"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105810,
            "unit": "bytes",
            "extra": "raw=332960; brotli=91156; initial_gzip=105635"
          },
          {
            "name": "solid-start.minimal",
            "value": 47094,
            "unit": "bytes",
            "extra": "raw=140721; brotli=41917; initial_gzip=46965"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50251,
            "unit": "bytes",
            "extra": "raw=148361; brotli=44736; initial_gzip=47039"
          },
          {
            "name": "solid-start.full",
            "value": 52303,
            "unit": "bytes",
            "extra": "raw=156476; brotli=46379; initial_gzip=52173"
          },
          {
            "name": "vue-start.minimal",
            "value": 67219,
            "unit": "bytes",
            "extra": "raw=193746; brotli=59816; initial_gzip=67091"
          },
          {
            "name": "vue-start.full",
            "value": 71136,
            "unit": "bytes",
            "extra": "raw=206351; brotli=63129; initial_gzip=71008"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "79e35335b4bb1c3b5e2275a8df5181aa05036628",
          "message": "optimize query integration (#8175)\n\n* optimize query integration\n\n* fix",
          "timestamp": "2026-08-27T01:28:24+02:00",
          "tree_id": "e21eb28e97b2d1bbe29edf3c1c2429f5de8994f6",
          "url": "https://github.com/TanStack/router/commit/79e35335b4bb1c3b5e2275a8df5181aa05036628"
        },
        "date": 1787787097148,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85816,
            "unit": "bytes",
            "extra": "raw=268768; brotli=74712; initial_gzip=85678"
          },
          {
            "name": "react-router.full",
            "value": 89400,
            "unit": "bytes",
            "extra": "raw=280761; brotli=77752; initial_gzip=89261"
          },
          {
            "name": "solid-router.minimal",
            "value": 33938,
            "unit": "bytes",
            "extra": "raw=98627; brotli=30620; initial_gzip=33812"
          },
          {
            "name": "solid-router.full",
            "value": 38890,
            "unit": "bytes",
            "extra": "raw=113617; brotli=35010; initial_gzip=38762"
          },
          {
            "name": "vue-router.minimal",
            "value": 50671,
            "unit": "bytes",
            "extra": "raw=141670; brotli=45704; initial_gzip=50544"
          },
          {
            "name": "vue-router.full",
            "value": 56432,
            "unit": "bytes",
            "extra": "raw=160315; brotli=50714; initial_gzip=56306"
          },
          {
            "name": "react-start.minimal",
            "value": 99036,
            "unit": "bytes",
            "extra": "raw=312051; brotli=85747; initial_gzip=98897"
          },
          {
            "name": "react-start.query-integration",
            "value": 106553,
            "unit": "bytes",
            "extra": "raw=339186; brotli=92402; initial_gzip=106413"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99774,
            "unit": "bytes",
            "extra": "raw=313440; brotli=86490; initial_gzip=98916"
          },
          {
            "name": "react-start.full",
            "value": 102268,
            "unit": "bytes",
            "extra": "raw=322017; brotli=88668; initial_gzip=102128"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102409,
            "unit": "bytes",
            "extra": "raw=322626; brotli=88342; initial_gzip=102234"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102826,
            "unit": "bytes",
            "extra": "raw=323585; brotli=88751; initial_gzip=102657"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105810,
            "unit": "bytes",
            "extra": "raw=332960; brotli=91156; initial_gzip=105635"
          },
          {
            "name": "solid-start.minimal",
            "value": 47094,
            "unit": "bytes",
            "extra": "raw=140721; brotli=41917; initial_gzip=46965"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50251,
            "unit": "bytes",
            "extra": "raw=148361; brotli=44736; initial_gzip=47039"
          },
          {
            "name": "solid-start.full",
            "value": 52303,
            "unit": "bytes",
            "extra": "raw=156476; brotli=46379; initial_gzip=52173"
          },
          {
            "name": "vue-start.minimal",
            "value": 67219,
            "unit": "bytes",
            "extra": "raw=193746; brotli=59816; initial_gzip=67091"
          },
          {
            "name": "vue-start.full",
            "value": 71136,
            "unit": "bytes",
            "extra": "raw=206351; brotli=63129; initial_gzip=71008"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "0dbb77f7260b4919786c2c3d594b8c262de43a9e",
          "message": "ci: Version Packages (#8177)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-08-27T01:33:18+02:00",
          "tree_id": "582903878da305fa3910ec9a07f78eaa779d73d6",
          "url": "https://github.com/TanStack/router/commit/0dbb77f7260b4919786c2c3d594b8c262de43a9e"
        },
        "date": 1787787396390,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85816,
            "unit": "bytes",
            "extra": "raw=268768; brotli=74712; initial_gzip=85678"
          },
          {
            "name": "react-router.full",
            "value": 89400,
            "unit": "bytes",
            "extra": "raw=280761; brotli=77752; initial_gzip=89261"
          },
          {
            "name": "solid-router.minimal",
            "value": 33938,
            "unit": "bytes",
            "extra": "raw=98627; brotli=30620; initial_gzip=33812"
          },
          {
            "name": "solid-router.full",
            "value": 38890,
            "unit": "bytes",
            "extra": "raw=113617; brotli=35010; initial_gzip=38762"
          },
          {
            "name": "vue-router.minimal",
            "value": 50671,
            "unit": "bytes",
            "extra": "raw=141670; brotli=45704; initial_gzip=50544"
          },
          {
            "name": "vue-router.full",
            "value": 56432,
            "unit": "bytes",
            "extra": "raw=160315; brotli=50714; initial_gzip=56306"
          },
          {
            "name": "react-start.minimal",
            "value": 99036,
            "unit": "bytes",
            "extra": "raw=312051; brotli=85747; initial_gzip=98897"
          },
          {
            "name": "react-start.query-integration",
            "value": 106553,
            "unit": "bytes",
            "extra": "raw=339186; brotli=92402; initial_gzip=106413"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99774,
            "unit": "bytes",
            "extra": "raw=313440; brotli=86490; initial_gzip=98916"
          },
          {
            "name": "react-start.full",
            "value": 102268,
            "unit": "bytes",
            "extra": "raw=322017; brotli=88668; initial_gzip=102128"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102409,
            "unit": "bytes",
            "extra": "raw=322626; brotli=88342; initial_gzip=102234"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102826,
            "unit": "bytes",
            "extra": "raw=323585; brotli=88751; initial_gzip=102657"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105810,
            "unit": "bytes",
            "extra": "raw=332960; brotli=91156; initial_gzip=105635"
          },
          {
            "name": "solid-start.minimal",
            "value": 47094,
            "unit": "bytes",
            "extra": "raw=140721; brotli=41917; initial_gzip=46965"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50251,
            "unit": "bytes",
            "extra": "raw=148361; brotli=44736; initial_gzip=47039"
          },
          {
            "name": "solid-start.full",
            "value": 52303,
            "unit": "bytes",
            "extra": "raw=156476; brotli=46379; initial_gzip=52173"
          },
          {
            "name": "vue-start.minimal",
            "value": 67219,
            "unit": "bytes",
            "extra": "raw=193746; brotli=59816; initial_gzip=67091"
          },
          {
            "name": "vue-start.full",
            "value": 71136,
            "unit": "bytes",
            "extra": "raw=206351; brotli=63129; initial_gzip=71008"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "146413878+mizukendesu@users.noreply.github.com",
            "name": "Kenji Mizuguchi",
            "username": "mizukendesu"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "0caf6b9a2b7e14b0b146c74cc27cb05c19d700a5",
          "message": "fix: preserve shouldThrow in route-scoped hooks (#8169)\n\n* fix(react-router): forward shouldThrow in Route.useMatch\n\nCo-authored-by: Cursor <cursoragent@cursor.com>\n\n* ci: apply automated fixes\n\n* fix(react-router,solid-router,vue-router): preserve shouldThrow in route-scoped hooks\n\nCo-authored-by: Cursor <cursoragent@cursor.com>\n\n* test: simplify route-scoped shouldThrow coverage\n\n---------\n\nCo-authored-by: Cursor <cursoragent@cursor.com>\nCo-authored-by: autofix-ci[bot] <114827586+autofix-ci[bot]@users.noreply.github.com>\nCo-authored-by: Sheraff <me@florianpellet.com>",
          "timestamp": "2026-08-27T23:54:34+02:00",
          "tree_id": "18d4d23fc79ec26c53da2ee6c489f2394b002c9a",
          "url": "https://github.com/TanStack/router/commit/0caf6b9a2b7e14b0b146c74cc27cb05c19d700a5"
        },
        "date": 1787867860789,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85791,
            "unit": "bytes",
            "extra": "raw=268462; brotli=74724; initial_gzip=85651"
          },
          {
            "name": "react-router.full",
            "value": 89376,
            "unit": "bytes",
            "extra": "raw=280455; brotli=77814; initial_gzip=89239"
          },
          {
            "name": "solid-router.minimal",
            "value": 33926,
            "unit": "bytes",
            "extra": "raw=98555; brotli=30634; initial_gzip=33799"
          },
          {
            "name": "solid-router.full",
            "value": 38874,
            "unit": "bytes",
            "extra": "raw=113545; brotli=34976; initial_gzip=38751"
          },
          {
            "name": "vue-router.minimal",
            "value": 50661,
            "unit": "bytes",
            "extra": "raw=141598; brotli=45709; initial_gzip=50536"
          },
          {
            "name": "vue-router.full",
            "value": 56424,
            "unit": "bytes",
            "extra": "raw=160243; brotli=50752; initial_gzip=56297"
          },
          {
            "name": "react-start.minimal",
            "value": 99007,
            "unit": "bytes",
            "extra": "raw=311745; brotli=85799; initial_gzip=98868"
          },
          {
            "name": "react-start.query-integration",
            "value": 106523,
            "unit": "bytes",
            "extra": "raw=338880; brotli=92268; initial_gzip=106385"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99750,
            "unit": "bytes",
            "extra": "raw=313134; brotli=86469; initial_gzip=98889"
          },
          {
            "name": "react-start.full",
            "value": 102237,
            "unit": "bytes",
            "extra": "raw=321711; brotli=88603; initial_gzip=102098"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102380,
            "unit": "bytes",
            "extra": "raw=322320; brotli=88316; initial_gzip=102205"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102797,
            "unit": "bytes",
            "extra": "raw=323279; brotli=88758; initial_gzip=102628"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105789,
            "unit": "bytes",
            "extra": "raw=332654; brotli=91092; initial_gzip=105614"
          },
          {
            "name": "solid-start.minimal",
            "value": 47081,
            "unit": "bytes",
            "extra": "raw=140649; brotli=41901; initial_gzip=46954"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50242,
            "unit": "bytes",
            "extra": "raw=148289; brotli=44738; initial_gzip=47029"
          },
          {
            "name": "solid-start.full",
            "value": 52294,
            "unit": "bytes",
            "extra": "raw=156404; brotli=46480; initial_gzip=52164"
          },
          {
            "name": "vue-start.minimal",
            "value": 67205,
            "unit": "bytes",
            "extra": "raw=193674; brotli=59749; initial_gzip=67081"
          },
          {
            "name": "vue-start.full",
            "value": 71121,
            "unit": "bytes",
            "extra": "raw=206279; brotli=63212; initial_gzip=70996"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "567105+nstepien@users.noreply.github.com",
            "name": "Nicolas Stepien",
            "username": "nstepien"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "3c6c959e56483535303341ae22ba11505e197752",
          "message": "Tweak a few NODE_ENV placements (#8196)",
          "timestamp": "2026-08-31T01:34:24+02:00",
          "tree_id": "ce4dc405f8f4dcce0278a16a8934db26f1090128",
          "url": "https://github.com/TanStack/router/commit/3c6c959e56483535303341ae22ba11505e197752"
        },
        "date": 1788133060763,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85786,
            "unit": "bytes",
            "extra": "raw=268451; brotli=74635; initial_gzip=85646"
          },
          {
            "name": "react-router.full",
            "value": 89377,
            "unit": "bytes",
            "extra": "raw=280444; brotli=77785; initial_gzip=89235"
          },
          {
            "name": "solid-router.minimal",
            "value": 33925,
            "unit": "bytes",
            "extra": "raw=98544; brotli=30587; initial_gzip=33797"
          },
          {
            "name": "solid-router.full",
            "value": 38877,
            "unit": "bytes",
            "extra": "raw=113534; brotli=35054; initial_gzip=38748"
          },
          {
            "name": "vue-router.minimal",
            "value": 50658,
            "unit": "bytes",
            "extra": "raw=141587; brotli=45753; initial_gzip=50533"
          },
          {
            "name": "vue-router.full",
            "value": 56419,
            "unit": "bytes",
            "extra": "raw=160232; brotli=50710; initial_gzip=56293"
          },
          {
            "name": "react-start.minimal",
            "value": 99002,
            "unit": "bytes",
            "extra": "raw=311734; brotli=85627; initial_gzip=98866"
          },
          {
            "name": "react-start.query-integration",
            "value": 106522,
            "unit": "bytes",
            "extra": "raw=338869; brotli=92357; initial_gzip=106382"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99744,
            "unit": "bytes",
            "extra": "raw=313123; brotli=86511; initial_gzip=98887"
          },
          {
            "name": "react-start.full",
            "value": 102234,
            "unit": "bytes",
            "extra": "raw=321700; brotli=88632; initial_gzip=102096"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102377,
            "unit": "bytes",
            "extra": "raw=322309; brotli=88375; initial_gzip=102202"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102793,
            "unit": "bytes",
            "extra": "raw=323268; brotli=88698; initial_gzip=102624"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105786,
            "unit": "bytes",
            "extra": "raw=332643; brotli=91214; initial_gzip=105611"
          },
          {
            "name": "solid-start.minimal",
            "value": 47081,
            "unit": "bytes",
            "extra": "raw=140638; brotli=41932; initial_gzip=46952"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50234,
            "unit": "bytes",
            "extra": "raw=148278; brotli=44755; initial_gzip=47024"
          },
          {
            "name": "solid-start.full",
            "value": 52291,
            "unit": "bytes",
            "extra": "raw=156393; brotli=46365; initial_gzip=52161"
          },
          {
            "name": "vue-start.minimal",
            "value": 67208,
            "unit": "bytes",
            "extra": "raw=193663; brotli=59753; initial_gzip=67079"
          },
          {
            "name": "vue-start.full",
            "value": 71120,
            "unit": "bytes",
            "extra": "raw=206268; brotli=63166; initial_gzip=70993"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "dacongsama@live.com",
            "name": "Cong-Cong Pan",
            "username": "SyMind"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "37877da166fe4ce055c7b85e138b6681ebd7e8b4",
          "message": "perf(start): optimize Rsbuild import protection reporting (#8164)\n\n* perf(start): avoid parsing original source in Rsbuild import protection\n\n* perf(start): avoid filesystem reads in Rsbuild import protection reporting\n\n* perf(start): remove redundant module survival checks\n\n* perf(start): ignore inactive Rspack import connections\n\n* perf(start): lazily build Rsbuild import protection diagnostics\n\n* chore: remove test case\n\n* add changeset\n\n* fix(start): persist Rsbuild import protection markers in buildInfo\n\n* fix: normalize file path in getModuleResource\n\n* fix(start): restore Rsbuild diagnostics for inactive imports\n\n* fix(start): improve Rsbuild import protection diagnostics\n\n* refactor(start): clarify Rsbuild violation scanner state\n\n* update readme\n\n* fix(start-plugin-core): avoid dependency locations in Rsbuild diagnostics\n\n* fix(start): respect importer scope for Rsbuild markers\n\n* refactor(start): move Rsbuild import protection transform to loader\n\n* test(start): type Rsbuild import protection mocks\n\n* fix(start): close Rsbuild import protection reporting gaps\n\n* fix(start): skip errored Rsbuild import protection modules",
          "timestamp": "2026-08-31T18:48:41+02:00",
          "tree_id": "13ff92c24a52128ae8d24ee1faa607f617f6873d",
          "url": "https://github.com/TanStack/router/commit/37877da166fe4ce055c7b85e138b6681ebd7e8b4"
        },
        "date": 1788195118131,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85786,
            "unit": "bytes",
            "extra": "raw=268451; brotli=74635; initial_gzip=85646"
          },
          {
            "name": "react-router.full",
            "value": 89377,
            "unit": "bytes",
            "extra": "raw=280444; brotli=77785; initial_gzip=89235"
          },
          {
            "name": "solid-router.minimal",
            "value": 33925,
            "unit": "bytes",
            "extra": "raw=98544; brotli=30587; initial_gzip=33797"
          },
          {
            "name": "solid-router.full",
            "value": 38877,
            "unit": "bytes",
            "extra": "raw=113534; brotli=35054; initial_gzip=38748"
          },
          {
            "name": "vue-router.minimal",
            "value": 50658,
            "unit": "bytes",
            "extra": "raw=141587; brotli=45753; initial_gzip=50533"
          },
          {
            "name": "vue-router.full",
            "value": 56419,
            "unit": "bytes",
            "extra": "raw=160232; brotli=50710; initial_gzip=56293"
          },
          {
            "name": "react-start.minimal",
            "value": 99002,
            "unit": "bytes",
            "extra": "raw=311734; brotli=85627; initial_gzip=98866"
          },
          {
            "name": "react-start.query-integration",
            "value": 106522,
            "unit": "bytes",
            "extra": "raw=338869; brotli=92357; initial_gzip=106382"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99744,
            "unit": "bytes",
            "extra": "raw=313123; brotli=86511; initial_gzip=98887"
          },
          {
            "name": "react-start.full",
            "value": 102234,
            "unit": "bytes",
            "extra": "raw=321700; brotli=88632; initial_gzip=102096"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102377,
            "unit": "bytes",
            "extra": "raw=322309; brotli=88305; initial_gzip=102202"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102791,
            "unit": "bytes",
            "extra": "raw=323268; brotli=88556; initial_gzip=102622"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105779,
            "unit": "bytes",
            "extra": "raw=332641; brotli=91205; initial_gzip=105604"
          },
          {
            "name": "solid-start.minimal",
            "value": 47081,
            "unit": "bytes",
            "extra": "raw=140638; brotli=41932; initial_gzip=46952"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50234,
            "unit": "bytes",
            "extra": "raw=148278; brotli=44755; initial_gzip=47024"
          },
          {
            "name": "solid-start.full",
            "value": 52291,
            "unit": "bytes",
            "extra": "raw=156393; brotli=46365; initial_gzip=52161"
          },
          {
            "name": "vue-start.minimal",
            "value": 67208,
            "unit": "bytes",
            "extra": "raw=193663; brotli=59753; initial_gzip=67079"
          },
          {
            "name": "vue-start.full",
            "value": 71120,
            "unit": "bytes",
            "extra": "raw=206268; brotli=63166; initial_gzip=70993"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "edf0e16ebfe82ec6e8f68f403a1fda8de9e28889",
          "message": "perf(router-core): share settle chain between superseded navigation waiters (#8222)\n\nperf(router-core): make superseded navigation waiters share one settle chain\n\n`awaitCurrent` looped `await current.done` and re-read `router._tx` after\neach completion. Under back-to-back navigations (anything that starts the\nnext navigation in the same tick as `onRendered`, including the client-nav\nbenchmarks) every superseded waiter woke on every successor, so a burst of\nN navigations cost N²/2 microtask iterations and kept every superseded\ntransaction alive until the router went idle.\n\nEach transaction's `done` promise now follows its current successor, so\nevery waiter on a transaction shares the same chain instead of polling\nsuccessors independently. A waiter still resolves once the router has\nsettled on a transaction other than its owner.\n\nMeasured in benchmarks/client-nav (react, navigations per 10s, jsdom):\nbaseline 15.4K -> 43K, route-tree-scale 17.9K -> 98K,\nsearch-params 16.5K -> 55K. The instrumented baseline run showed\n125.8M loop iterations for 15,867 navigations before the change.\nBundle: react-router.minimal -1 B gzip vs main.\n\n\nClaude-Session: https://claude.ai/code/session_01C1tX2n8xegVBsZqoJPu7iv\n\nCo-authored-by: Claude Fable 5.1 <noreply@anthropic.com>",
          "timestamp": "2026-09-03T15:10:53+02:00",
          "tree_id": "819f770a7e862d86890f5b02431a1f79510345bc",
          "url": "https://github.com/TanStack/router/commit/edf0e16ebfe82ec6e8f68f403a1fda8de9e28889"
        },
        "date": 1788441301894,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85785,
            "unit": "bytes",
            "extra": "raw=268440; brotli=74654; initial_gzip=85650"
          },
          {
            "name": "react-router.full",
            "value": 89380,
            "unit": "bytes",
            "extra": "raw=280433; brotli=77820; initial_gzip=89240"
          },
          {
            "name": "solid-router.minimal",
            "value": 33924,
            "unit": "bytes",
            "extra": "raw=98533; brotli=30644; initial_gzip=33798"
          },
          {
            "name": "solid-router.full",
            "value": 38874,
            "unit": "bytes",
            "extra": "raw=113523; brotli=35047; initial_gzip=38750"
          },
          {
            "name": "vue-router.minimal",
            "value": 50659,
            "unit": "bytes",
            "extra": "raw=141576; brotli=45727; initial_gzip=50533"
          },
          {
            "name": "vue-router.full",
            "value": 56424,
            "unit": "bytes",
            "extra": "raw=160221; brotli=50847; initial_gzip=56297"
          },
          {
            "name": "react-start.minimal",
            "value": 99006,
            "unit": "bytes",
            "extra": "raw=311723; brotli=85669; initial_gzip=98869"
          },
          {
            "name": "react-start.query-integration",
            "value": 106524,
            "unit": "bytes",
            "extra": "raw=338858; brotli=92333; initial_gzip=106386"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99751,
            "unit": "bytes",
            "extra": "raw=313112; brotli=86536; initial_gzip=98888"
          },
          {
            "name": "react-start.full",
            "value": 102237,
            "unit": "bytes",
            "extra": "raw=321689; brotli=88689; initial_gzip=102100"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102379,
            "unit": "bytes",
            "extra": "raw=322298; brotli=88332; initial_gzip=102204"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102793,
            "unit": "bytes",
            "extra": "raw=323257; brotli=88662; initial_gzip=102624"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105781,
            "unit": "bytes",
            "extra": "raw=332630; brotli=90961; initial_gzip=105606"
          },
          {
            "name": "solid-start.minimal",
            "value": 47083,
            "unit": "bytes",
            "extra": "raw=140627; brotli=41926; initial_gzip=46956"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50241,
            "unit": "bytes",
            "extra": "raw=148267; brotli=44727; initial_gzip=47031"
          },
          {
            "name": "solid-start.full",
            "value": 52296,
            "unit": "bytes",
            "extra": "raw=156382; brotli=46412; initial_gzip=52166"
          },
          {
            "name": "vue-start.minimal",
            "value": 67208,
            "unit": "bytes",
            "extra": "raw=193652; brotli=59780; initial_gzip=67081"
          },
          {
            "name": "vue-start.full",
            "value": 71125,
            "unit": "bytes",
            "extra": "raw=206257; brotli=63177; initial_gzip=70997"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "ee283480dfa51150a2e0b096a6eff94a89ff8b3f",
          "message": "perf(router-core): replace the LRU cache with a trimmed SIEVE cache (#8230)\n\n* perf(router-core): replace the LRU cache with a trimmed SIEVE cache\n\nThe hand-rolled doubly-linked LRU relinked the hit entry to the newest\nposition on every `get`. Every cache in the router (resolvePathCache,\nthe route tree's matchCache/singleCache/flatCache, the SSR manifest\ncache) is hit-dominated: a page of links re-resolves the same handful\nof paths on every navigation, so the relink was pure overhead.\n\nSIEVE (https://cachemon.github.io/SIEVE-website/) keeps a FIFO list and\na visited bit per entry; a hit only sets the bit, and eviction sweeps a\nhand from the oldest entry, clearing bits and dropping the first\nunvisited one. Same API as before (`get`/`set`/`clear`, fixed `max`),\nno dependency, and the old implementation's stale-`oldest` eviction\nedge case is gone.\n\nMicrobenchmark (ns/op, Node 25): get-hit 17.0 -> 13.9, set-insert\n64.9 -> 50.8, set-evict 79.9 -> 79.9, scan-then-return 41.0 -> 34.8,\nget-miss 16.2 -> 19.3. Hit ratios on the links and route-tree-scale\nclient-nav traces are identical (working sets of 3-9 keys never evict).\n\nBundle gzip: react-router.minimal -8 B, react-router.full -15 B.\n\nCo-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>\nClaude-Session: https://claude.ai/code/session_01C1tX2n8xegVBsZqoJPu7iv\n\n* perf(router-core): trim SIEVE cache nodes\n\n---------\n\nCo-authored-by: Claude Fable 5.1 <noreply@anthropic.com>",
          "timestamp": "2026-09-04T20:56:39+02:00",
          "tree_id": "1ab9fab30c08601edbe94d898e0d1b8de9eefe5a",
          "url": "https://github.com/TanStack/router/commit/ee283480dfa51150a2e0b096a6eff94a89ff8b3f"
        },
        "date": 1788548394945,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85752,
            "unit": "bytes",
            "extra": "raw=268295; brotli=74687; initial_gzip=85611"
          },
          {
            "name": "react-router.full",
            "value": 89340,
            "unit": "bytes",
            "extra": "raw=280288; brotli=77793; initial_gzip=89202"
          },
          {
            "name": "solid-router.minimal",
            "value": 33888,
            "unit": "bytes",
            "extra": "raw=98388; brotli=30561; initial_gzip=33763"
          },
          {
            "name": "solid-router.full",
            "value": 38847,
            "unit": "bytes",
            "extra": "raw=113378; brotli=34981; initial_gzip=38719"
          },
          {
            "name": "vue-router.minimal",
            "value": 50613,
            "unit": "bytes",
            "extra": "raw=141431; brotli=45654; initial_gzip=50486"
          },
          {
            "name": "vue-router.full",
            "value": 56373,
            "unit": "bytes",
            "extra": "raw=160076; brotli=50742; initial_gzip=56247"
          },
          {
            "name": "react-start.minimal",
            "value": 98967,
            "unit": "bytes",
            "extra": "raw=311578; brotli=85699; initial_gzip=98827"
          },
          {
            "name": "react-start.query-integration",
            "value": 106486,
            "unit": "bytes",
            "extra": "raw=338713; brotli=92268; initial_gzip=106344"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99714,
            "unit": "bytes",
            "extra": "raw=312967; brotli=86456; initial_gzip=98850"
          },
          {
            "name": "react-start.full",
            "value": 102202,
            "unit": "bytes",
            "extra": "raw=321544; brotli=88532; initial_gzip=102064"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102338,
            "unit": "bytes",
            "extra": "raw=322150; brotli=88315; initial_gzip=102163"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102752,
            "unit": "bytes",
            "extra": "raw=323109; brotli=88568; initial_gzip=102583"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105741,
            "unit": "bytes",
            "extra": "raw=332482; brotli=91101; initial_gzip=105566"
          },
          {
            "name": "solid-start.minimal",
            "value": 47050,
            "unit": "bytes",
            "extra": "raw=140482; brotli=41881; initial_gzip=46922"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50211,
            "unit": "bytes",
            "extra": "raw=148122; brotli=44727; initial_gzip=46997"
          },
          {
            "name": "solid-start.full",
            "value": 52262,
            "unit": "bytes",
            "extra": "raw=156237; brotli=46408; initial_gzip=52132"
          },
          {
            "name": "vue-start.minimal",
            "value": 67163,
            "unit": "bytes",
            "extra": "raw=193507; brotli=59681; initial_gzip=67036"
          },
          {
            "name": "vue-start.full",
            "value": 71072,
            "unit": "bytes",
            "extra": "raw=206112; brotli=63189; initial_gzip=70945"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "50eafcaebbbedb6fde3b2816de7a0ace8cde4832",
          "message": "perf(router-core): gate JSON.parse attempts behind jsonStart guard in parseSearchWith (#8142)\n\n* perf(router-core): gate JSON.parse attempts behind jsonStart guard in parseSearchWith\n\n* test(router-core): strengthen search parsing regression coverage\n\n* chore(router-core): add search parsing changeset and refresh measurements\n\n* docs: use a shell-safe parsing benchmark output path\n\n* chore: keep search parsing measurements out of the PR",
          "timestamp": "2026-09-04T22:43:10+02:00",
          "tree_id": "8e1b4385e7cade5af8cc729a9f71fa6c24273ec9",
          "url": "https://github.com/TanStack/router/commit/50eafcaebbbedb6fde3b2816de7a0ace8cde4832"
        },
        "date": 1788554782048,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85769,
            "unit": "bytes",
            "extra": "raw=268345; brotli=74653; initial_gzip=85630"
          },
          {
            "name": "react-router.full",
            "value": 89363,
            "unit": "bytes",
            "extra": "raw=280338; brotli=77834; initial_gzip=89222"
          },
          {
            "name": "solid-router.minimal",
            "value": 33922,
            "unit": "bytes",
            "extra": "raw=98438; brotli=30623; initial_gzip=33794"
          },
          {
            "name": "solid-router.full",
            "value": 38863,
            "unit": "bytes",
            "extra": "raw=113428; brotli=34958; initial_gzip=38739"
          },
          {
            "name": "vue-router.minimal",
            "value": 50631,
            "unit": "bytes",
            "extra": "raw=141481; brotli=45718; initial_gzip=50505"
          },
          {
            "name": "vue-router.full",
            "value": 56391,
            "unit": "bytes",
            "extra": "raw=160126; brotli=50683; initial_gzip=56265"
          },
          {
            "name": "react-start.minimal",
            "value": 98991,
            "unit": "bytes",
            "extra": "raw=311628; brotli=85765; initial_gzip=98852"
          },
          {
            "name": "react-start.query-integration",
            "value": 106508,
            "unit": "bytes",
            "extra": "raw=338763; brotli=92387; initial_gzip=106368"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99725,
            "unit": "bytes",
            "extra": "raw=313017; brotli=86401; initial_gzip=98870"
          },
          {
            "name": "react-start.full",
            "value": 102224,
            "unit": "bytes",
            "extra": "raw=321594; brotli=88578; initial_gzip=102086"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102353,
            "unit": "bytes",
            "extra": "raw=322203; brotli=88239; initial_gzip=102178"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102765,
            "unit": "bytes",
            "extra": "raw=323162; brotli=88671; initial_gzip=102596"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105753,
            "unit": "bytes",
            "extra": "raw=332534; brotli=91170; initial_gzip=105578"
          },
          {
            "name": "solid-start.minimal",
            "value": 47071,
            "unit": "bytes",
            "extra": "raw=140532; brotli=41826; initial_gzip=46944"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50235,
            "unit": "bytes",
            "extra": "raw=148172; brotli=44758; initial_gzip=47023"
          },
          {
            "name": "solid-start.full",
            "value": 52278,
            "unit": "bytes",
            "extra": "raw=156287; brotli=46334; initial_gzip=52149"
          },
          {
            "name": "vue-start.minimal",
            "value": 67179,
            "unit": "bytes",
            "extra": "raw=193557; brotli=59751; initial_gzip=67053"
          },
          {
            "name": "vue-start.full",
            "value": 71089,
            "unit": "bytes",
            "extra": "raw=206162; brotli=63165; initial_gzip=70963"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "2f9150309bc472f4a75cbe98adcdb50c76b12c7a",
          "message": "perf(router-core): avoid quadratic cache resource handoff (#8240)\n\n* test(router-core): cover cache commit ownership and scaling\n\n* perf(router-core): avoid quadratic cache resource handoff",
          "timestamp": "2026-09-04T22:55:02+02:00",
          "tree_id": "6613956d0a421b930f6a3f987f8fddfe860496dc",
          "url": "https://github.com/TanStack/router/commit/2f9150309bc472f4a75cbe98adcdb50c76b12c7a"
        },
        "date": 1788555573288,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85772,
            "unit": "bytes",
            "extra": "raw=268364; brotli=74638; initial_gzip=85631"
          },
          {
            "name": "react-router.full",
            "value": 89362,
            "unit": "bytes",
            "extra": "raw=280357; brotli=77810; initial_gzip=89222"
          },
          {
            "name": "solid-router.minimal",
            "value": 33926,
            "unit": "bytes",
            "extra": "raw=98457; brotli=30679; initial_gzip=33798"
          },
          {
            "name": "solid-router.full",
            "value": 38868,
            "unit": "bytes",
            "extra": "raw=113447; brotli=34924; initial_gzip=38743"
          },
          {
            "name": "vue-router.minimal",
            "value": 50635,
            "unit": "bytes",
            "extra": "raw=141500; brotli=45735; initial_gzip=50508"
          },
          {
            "name": "vue-router.full",
            "value": 56396,
            "unit": "bytes",
            "extra": "raw=160145; brotli=50756; initial_gzip=56268"
          },
          {
            "name": "react-start.minimal",
            "value": 99000,
            "unit": "bytes",
            "extra": "raw=311647; brotli=85745; initial_gzip=98858"
          },
          {
            "name": "react-start.query-integration",
            "value": 106513,
            "unit": "bytes",
            "extra": "raw=338782; brotli=92351; initial_gzip=106373"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99743,
            "unit": "bytes",
            "extra": "raw=313036; brotli=86583; initial_gzip=98878"
          },
          {
            "name": "react-start.full",
            "value": 102230,
            "unit": "bytes",
            "extra": "raw=321613; brotli=88502; initial_gzip=102091"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102351,
            "unit": "bytes",
            "extra": "raw=322222; brotli=88282; initial_gzip=102176"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102762,
            "unit": "bytes",
            "extra": "raw=323181; brotli=88682; initial_gzip=102593"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105749,
            "unit": "bytes",
            "extra": "raw=332553; brotli=90994; initial_gzip=105574"
          },
          {
            "name": "solid-start.minimal",
            "value": 47074,
            "unit": "bytes",
            "extra": "raw=140551; brotli=41807; initial_gzip=46949"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50241,
            "unit": "bytes",
            "extra": "raw=148191; brotli=44757; initial_gzip=47030"
          },
          {
            "name": "solid-start.full",
            "value": 52282,
            "unit": "bytes",
            "extra": "raw=156306; brotli=46395; initial_gzip=52154"
          },
          {
            "name": "vue-start.minimal",
            "value": 67186,
            "unit": "bytes",
            "extra": "raw=193576; brotli=59760; initial_gzip=67058"
          },
          {
            "name": "vue-start.full",
            "value": 71095,
            "unit": "bytes",
            "extra": "raw=206181; brotli=63164; initial_gzip=70967"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "f0b5eda544606686a8a8d675a686ca1366428b96",
          "message": "fix(router-core): retain not-found boundary during navigation (#8161)\n\n* fix(router-core): retain not-found boundary during navigation\n\n* chore: add changeset for not-found boundary fix\n\n* test(react-router): cover overlapping not-found retention boundaries",
          "timestamp": "2026-09-05T09:51:56+02:00",
          "tree_id": "4b8509104212642bc0d12c3ec7fb30ffbced2058",
          "url": "https://github.com/TanStack/router/commit/f0b5eda544606686a8a8d675a686ca1366428b96"
        },
        "date": 1788594917632,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85771,
            "unit": "bytes",
            "extra": "raw=268366; brotli=74741; initial_gzip=85634"
          },
          {
            "name": "react-router.full",
            "value": 89364,
            "unit": "bytes",
            "extra": "raw=280359; brotli=77820; initial_gzip=89224"
          },
          {
            "name": "solid-router.minimal",
            "value": 33927,
            "unit": "bytes",
            "extra": "raw=98459; brotli=30589; initial_gzip=33799"
          },
          {
            "name": "solid-router.full",
            "value": 38869,
            "unit": "bytes",
            "extra": "raw=113449; brotli=35004; initial_gzip=38744"
          },
          {
            "name": "vue-router.minimal",
            "value": 50639,
            "unit": "bytes",
            "extra": "raw=141502; brotli=45777; initial_gzip=50512"
          },
          {
            "name": "vue-router.full",
            "value": 56397,
            "unit": "bytes",
            "extra": "raw=160147; brotli=50713; initial_gzip=56270"
          },
          {
            "name": "react-start.minimal",
            "value": 98997,
            "unit": "bytes",
            "extra": "raw=311649; brotli=85728; initial_gzip=98859"
          },
          {
            "name": "react-start.query-integration",
            "value": 106513,
            "unit": "bytes",
            "extra": "raw=338784; brotli=92346; initial_gzip=106373"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99739,
            "unit": "bytes",
            "extra": "raw=313038; brotli=86418; initial_gzip=98878"
          },
          {
            "name": "react-start.full",
            "value": 102232,
            "unit": "bytes",
            "extra": "raw=321615; brotli=88533; initial_gzip=102093"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102351,
            "unit": "bytes",
            "extra": "raw=322224; brotli=88250; initial_gzip=102176"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102764,
            "unit": "bytes",
            "extra": "raw=323183; brotli=88682; initial_gzip=102595"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105751,
            "unit": "bytes",
            "extra": "raw=332555; brotli=91141; initial_gzip=105576"
          },
          {
            "name": "solid-start.minimal",
            "value": 47082,
            "unit": "bytes",
            "extra": "raw=140553; brotli=41844; initial_gzip=46952"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50244,
            "unit": "bytes",
            "extra": "raw=148193; brotli=44670; initial_gzip=47031"
          },
          {
            "name": "solid-start.full",
            "value": 52282,
            "unit": "bytes",
            "extra": "raw=156308; brotli=46337; initial_gzip=52155"
          },
          {
            "name": "vue-start.minimal",
            "value": 67184,
            "unit": "bytes",
            "extra": "raw=193578; brotli=59711; initial_gzip=67058"
          },
          {
            "name": "vue-start.full",
            "value": 71095,
            "unit": "bytes",
            "extra": "raw=206183; brotli=63167; initial_gzip=70968"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "c18e69081475a7c98f9d40bd0fe6da78ccb84598",
          "message": "perf(router-core): avoid redundant promises for ready routes (#8244)\n\n* test(router-core): add ready-route performance controls\n\n* test(router-core): type throwing thenable getter explicitly\n\n* perf(router-core): avoid redundant promises for ready routes\n\n* test(router-core): restrict preload coverage to supported behavior\n\n* docs(router-core): record immediate preload scheduling experiment\n\n* perf(router-core): keep the simpler immediate chunk wrapper\n\n* chore: remove ready-route benchmark artifacts",
          "timestamp": "2026-09-05T11:24:18+02:00",
          "tree_id": "12b0631c6fa7719c42a05ad1edf09650810575fc",
          "url": "https://github.com/TanStack/router/commit/c18e69081475a7c98f9d40bd0fe6da78ccb84598"
        },
        "date": 1788600449226,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85772,
            "unit": "bytes",
            "extra": "raw=268336; brotli=74649; initial_gzip=85631"
          },
          {
            "name": "react-router.full",
            "value": 89366,
            "unit": "bytes",
            "extra": "raw=280329; brotli=77791; initial_gzip=89225"
          },
          {
            "name": "solid-router.minimal",
            "value": 33930,
            "unit": "bytes",
            "extra": "raw=98429; brotli=30609; initial_gzip=33801"
          },
          {
            "name": "solid-router.full",
            "value": 38868,
            "unit": "bytes",
            "extra": "raw=113419; brotli=34988; initial_gzip=38745"
          },
          {
            "name": "vue-router.minimal",
            "value": 50635,
            "unit": "bytes",
            "extra": "raw=141472; brotli=45775; initial_gzip=50507"
          },
          {
            "name": "vue-router.full",
            "value": 56393,
            "unit": "bytes",
            "extra": "raw=160117; brotli=50694; initial_gzip=56265"
          },
          {
            "name": "react-start.minimal",
            "value": 98992,
            "unit": "bytes",
            "extra": "raw=311619; brotli=85862; initial_gzip=98855"
          },
          {
            "name": "react-start.query-integration",
            "value": 106512,
            "unit": "bytes",
            "extra": "raw=338754; brotli=92287; initial_gzip=106372"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99733,
            "unit": "bytes",
            "extra": "raw=313008; brotli=86520; initial_gzip=98876"
          },
          {
            "name": "react-start.full",
            "value": 102226,
            "unit": "bytes",
            "extra": "raw=321585; brotli=88565; initial_gzip=102089"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102345,
            "unit": "bytes",
            "extra": "raw=322193; brotli=88258; initial_gzip=102170"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102757,
            "unit": "bytes",
            "extra": "raw=323152; brotli=88605; initial_gzip=102588"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105744,
            "unit": "bytes",
            "extra": "raw=332524; brotli=91211; initial_gzip=105569"
          },
          {
            "name": "solid-start.minimal",
            "value": 47080,
            "unit": "bytes",
            "extra": "raw=140523; brotli=41897; initial_gzip=46951"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50243,
            "unit": "bytes",
            "extra": "raw=148163; brotli=44763; initial_gzip=47030"
          },
          {
            "name": "solid-start.full",
            "value": 52283,
            "unit": "bytes",
            "extra": "raw=156278; brotli=46312; initial_gzip=52155"
          },
          {
            "name": "vue-start.minimal",
            "value": 67186,
            "unit": "bytes",
            "extra": "raw=193548; brotli=59756; initial_gzip=67059"
          },
          {
            "name": "vue-start.full",
            "value": 71097,
            "unit": "bytes",
            "extra": "raw=206153; brotli=63175; initial_gzip=70969"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "28a5e4504e4ea5cb1480667a4bea2588a53e110f",
          "message": "fix(router): handle unknown error boundary values (#8209)\n\n* fix(router): handle unknown error boundary values\n\n* fix(router): complete unknown boundary error migration\n\n* docs(router): keep boundary examples within skill limits\n\n* fix(router): restore minimal boundary error display\n\n* fix(solid-router): unify boundary errors across SSR and client",
          "timestamp": "2026-09-05T14:48:44+02:00",
          "tree_id": "8293808d9ed4ba6597775b2f8d827fa15ed28012",
          "url": "https://github.com/TanStack/router/commit/28a5e4504e4ea5cb1480667a4bea2588a53e110f"
        },
        "date": 1788612691331,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85778,
            "unit": "bytes",
            "extra": "raw=268333; brotli=74674; initial_gzip=85638"
          },
          {
            "name": "react-router.full",
            "value": 89367,
            "unit": "bytes",
            "extra": "raw=280326; brotli=77721; initial_gzip=89231"
          },
          {
            "name": "solid-router.minimal",
            "value": 33930,
            "unit": "bytes",
            "extra": "raw=98429; brotli=30609; initial_gzip=33801"
          },
          {
            "name": "solid-router.full",
            "value": 38868,
            "unit": "bytes",
            "extra": "raw=113419; brotli=34988; initial_gzip=38745"
          },
          {
            "name": "vue-router.minimal",
            "value": 50633,
            "unit": "bytes",
            "extra": "raw=141460; brotli=45689; initial_gzip=50505"
          },
          {
            "name": "vue-router.full",
            "value": 56393,
            "unit": "bytes",
            "extra": "raw=160106; brotli=50727; initial_gzip=56266"
          },
          {
            "name": "react-start.minimal",
            "value": 98999,
            "unit": "bytes",
            "extra": "raw=311616; brotli=85746; initial_gzip=98860"
          },
          {
            "name": "react-start.query-integration",
            "value": 106515,
            "unit": "bytes",
            "extra": "raw=338751; brotli=92365; initial_gzip=106376"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99738,
            "unit": "bytes",
            "extra": "raw=313005; brotli=86540; initial_gzip=98879"
          },
          {
            "name": "react-start.full",
            "value": 102231,
            "unit": "bytes",
            "extra": "raw=321582; brotli=88529; initial_gzip=102091"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102350,
            "unit": "bytes",
            "extra": "raw=322190; brotli=88380; initial_gzip=102175"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102766,
            "unit": "bytes",
            "extra": "raw=323149; brotli=88763; initial_gzip=102597"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105751,
            "unit": "bytes",
            "extra": "raw=332521; brotli=91146; initial_gzip=105576"
          },
          {
            "name": "solid-start.minimal",
            "value": 47080,
            "unit": "bytes",
            "extra": "raw=140523; brotli=41897; initial_gzip=46951"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50243,
            "unit": "bytes",
            "extra": "raw=148163; brotli=44763; initial_gzip=47030"
          },
          {
            "name": "solid-start.full",
            "value": 52283,
            "unit": "bytes",
            "extra": "raw=156278; brotli=46312; initial_gzip=52155"
          },
          {
            "name": "vue-start.minimal",
            "value": 67180,
            "unit": "bytes",
            "extra": "raw=193536; brotli=59738; initial_gzip=67053"
          },
          {
            "name": "vue-start.full",
            "value": 71090,
            "unit": "bytes",
            "extra": "raw=206142; brotli=63138; initial_gzip=70963"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "af2f9d1c44a4b4d5966e7be5d1b4b1a6f4336223",
          "message": "chore: simplify bundle optimization commands (#8253)\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-09-05T20:46:34+02:00",
          "tree_id": "764cf362ef4e02705d208a8c4812fa71e9e4bd93",
          "url": "https://github.com/TanStack/router/commit/af2f9d1c44a4b4d5966e7be5d1b4b1a6f4336223"
        },
        "date": 1788634188432,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85778,
            "unit": "bytes",
            "extra": "raw=268333; brotli=74674; initial_gzip=85638"
          },
          {
            "name": "react-router.full",
            "value": 89367,
            "unit": "bytes",
            "extra": "raw=280326; brotli=77721; initial_gzip=89231"
          },
          {
            "name": "solid-router.minimal",
            "value": 33930,
            "unit": "bytes",
            "extra": "raw=98429; brotli=30609; initial_gzip=33801"
          },
          {
            "name": "solid-router.full",
            "value": 38868,
            "unit": "bytes",
            "extra": "raw=113419; brotli=34988; initial_gzip=38745"
          },
          {
            "name": "vue-router.minimal",
            "value": 50633,
            "unit": "bytes",
            "extra": "raw=141460; brotli=45689; initial_gzip=50505"
          },
          {
            "name": "vue-router.full",
            "value": 56393,
            "unit": "bytes",
            "extra": "raw=160106; brotli=50727; initial_gzip=56266"
          },
          {
            "name": "react-start.minimal",
            "value": 98999,
            "unit": "bytes",
            "extra": "raw=311616; brotli=85746; initial_gzip=98860"
          },
          {
            "name": "react-start.query-integration",
            "value": 106515,
            "unit": "bytes",
            "extra": "raw=338751; brotli=92365; initial_gzip=106376"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99738,
            "unit": "bytes",
            "extra": "raw=313005; brotli=86540; initial_gzip=98879"
          },
          {
            "name": "react-start.full",
            "value": 102231,
            "unit": "bytes",
            "extra": "raw=321582; brotli=88529; initial_gzip=102091"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102350,
            "unit": "bytes",
            "extra": "raw=322190; brotli=88380; initial_gzip=102175"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102766,
            "unit": "bytes",
            "extra": "raw=323149; brotli=88763; initial_gzip=102597"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105751,
            "unit": "bytes",
            "extra": "raw=332521; brotli=91146; initial_gzip=105576"
          },
          {
            "name": "solid-start.minimal",
            "value": 47080,
            "unit": "bytes",
            "extra": "raw=140523; brotli=41897; initial_gzip=46951"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50243,
            "unit": "bytes",
            "extra": "raw=148163; brotli=44763; initial_gzip=47030"
          },
          {
            "name": "solid-start.full",
            "value": 52283,
            "unit": "bytes",
            "extra": "raw=156278; brotli=46312; initial_gzip=52155"
          },
          {
            "name": "vue-start.minimal",
            "value": 67180,
            "unit": "bytes",
            "extra": "raw=193536; brotli=59738; initial_gzip=67053"
          },
          {
            "name": "vue-start.full",
            "value": 71090,
            "unit": "bytes",
            "extra": "raw=206142; brotli=63138; initial_gzip=70963"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "09da9325752518b4703e06bcf7424ad367ed3ca1",
          "message": "test: stabilize CPU simulation with isolated SSR workers and explicit V8 settings (#8248)\n\n* test: disable Maglev in CPU simulation benchmarks\n\n* test: track shared CPU simulation flags in benchmark checks\n\n* test: disable scheduled minor GC in CPU simulation\n\n* test: keep incremental marking allocation-driven in CPU simulation\n\n* test: release streamed benchmark data on counted task turns\n\n* test: fix the initial heap budget for CPU simulation\n\n* test: use eager baseline compilation in CPU simulation\n\n* test: isolate each SSR workload in a fresh benchmark worker\n\n* test: remove unnecessary marking override after runtime comparisons\n\n* test: simplify benchmark setup after review",
          "timestamp": "2026-09-05T20:54:53+02:00",
          "tree_id": "55b6163e8b5cfed56f01106daa4e4961d8955b67",
          "url": "https://github.com/TanStack/router/commit/09da9325752518b4703e06bcf7424ad367ed3ca1"
        },
        "date": 1788634684812,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85778,
            "unit": "bytes",
            "extra": "raw=268333; brotli=74674; initial_gzip=85638"
          },
          {
            "name": "react-router.full",
            "value": 89367,
            "unit": "bytes",
            "extra": "raw=280326; brotli=77721; initial_gzip=89231"
          },
          {
            "name": "solid-router.minimal",
            "value": 33930,
            "unit": "bytes",
            "extra": "raw=98429; brotli=30609; initial_gzip=33801"
          },
          {
            "name": "solid-router.full",
            "value": 38868,
            "unit": "bytes",
            "extra": "raw=113419; brotli=34988; initial_gzip=38745"
          },
          {
            "name": "vue-router.minimal",
            "value": 50633,
            "unit": "bytes",
            "extra": "raw=141460; brotli=45689; initial_gzip=50505"
          },
          {
            "name": "vue-router.full",
            "value": 56393,
            "unit": "bytes",
            "extra": "raw=160106; brotli=50727; initial_gzip=56266"
          },
          {
            "name": "react-start.minimal",
            "value": 98999,
            "unit": "bytes",
            "extra": "raw=311616; brotli=85746; initial_gzip=98860"
          },
          {
            "name": "react-start.query-integration",
            "value": 106515,
            "unit": "bytes",
            "extra": "raw=338751; brotli=92365; initial_gzip=106376"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99738,
            "unit": "bytes",
            "extra": "raw=313005; brotli=86540; initial_gzip=98879"
          },
          {
            "name": "react-start.full",
            "value": 102231,
            "unit": "bytes",
            "extra": "raw=321582; brotli=88529; initial_gzip=102091"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102350,
            "unit": "bytes",
            "extra": "raw=322190; brotli=88380; initial_gzip=102175"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102766,
            "unit": "bytes",
            "extra": "raw=323149; brotli=88763; initial_gzip=102597"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105751,
            "unit": "bytes",
            "extra": "raw=332521; brotli=91146; initial_gzip=105576"
          },
          {
            "name": "solid-start.minimal",
            "value": 47080,
            "unit": "bytes",
            "extra": "raw=140523; brotli=41897; initial_gzip=46951"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50243,
            "unit": "bytes",
            "extra": "raw=148163; brotli=44763; initial_gzip=47030"
          },
          {
            "name": "solid-start.full",
            "value": 52283,
            "unit": "bytes",
            "extra": "raw=156278; brotli=46312; initial_gzip=52155"
          },
          {
            "name": "vue-start.minimal",
            "value": 67180,
            "unit": "bytes",
            "extra": "raw=193536; brotli=59738; initial_gzip=67053"
          },
          {
            "name": "vue-start.full",
            "value": 71090,
            "unit": "bytes",
            "extra": "raw=206142; brotli=63138; initial_gzip=70963"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "0497caeef3ff7e1c1c6080eca38bca24e7ec320b",
          "message": "perf(router): use URL.canParse for absolute URL checks (#8251)\n\n* perf(router): use URL.canParse for absolute URL checks\n\n* refactor(router): simplify absolute URL conditions\n\n* perf(router): remove redundant absolute URL prechecks",
          "timestamp": "2026-09-05T22:05:13+02:00",
          "tree_id": "6156feba96f7d92a618d9754b7a8dce17cde1399",
          "url": "https://github.com/TanStack/router/commit/0497caeef3ff7e1c1c6080eca38bca24e7ec320b"
        },
        "date": 1788638866406,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85764,
            "unit": "bytes",
            "extra": "raw=268329; brotli=74702; initial_gzip=85627"
          },
          {
            "name": "react-router.full",
            "value": 89364,
            "unit": "bytes",
            "extra": "raw=280334; brotli=77832; initial_gzip=89224"
          },
          {
            "name": "solid-router.minimal",
            "value": 33927,
            "unit": "bytes",
            "extra": "raw=98425; brotli=30600; initial_gzip=33799"
          },
          {
            "name": "solid-router.full",
            "value": 38889,
            "unit": "bytes",
            "extra": "raw=113415; brotli=35045; initial_gzip=38762"
          },
          {
            "name": "vue-router.minimal",
            "value": 50655,
            "unit": "bytes",
            "extra": "raw=141480; brotli=45729; initial_gzip=50529"
          },
          {
            "name": "vue-router.full",
            "value": 56405,
            "unit": "bytes",
            "extra": "raw=160123; brotli=50811; initial_gzip=56278"
          },
          {
            "name": "react-start.minimal",
            "value": 98989,
            "unit": "bytes",
            "extra": "raw=311635; brotli=85790; initial_gzip=98850"
          },
          {
            "name": "react-start.query-integration",
            "value": 106532,
            "unit": "bytes",
            "extra": "raw=338774; brotli=92251; initial_gzip=106393"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99751,
            "unit": "bytes",
            "extra": "raw=313018; brotli=86483; initial_gzip=98886"
          },
          {
            "name": "react-start.full",
            "value": 102239,
            "unit": "bytes",
            "extra": "raw=321567; brotli=88465; initial_gzip=102100"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102379,
            "unit": "bytes",
            "extra": "raw=322173; brotli=88198; initial_gzip=102204"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102790,
            "unit": "bytes",
            "extra": "raw=323132; brotli=88650; initial_gzip=102621"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105771,
            "unit": "bytes",
            "extra": "raw=332504; brotli=91102; initial_gzip=105596"
          },
          {
            "name": "solid-start.minimal",
            "value": 47080,
            "unit": "bytes",
            "extra": "raw=140519; brotli=42017; initial_gzip=46950"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50241,
            "unit": "bytes",
            "extra": "raw=148157; brotli=44830; initial_gzip=47027"
          },
          {
            "name": "solid-start.full",
            "value": 52287,
            "unit": "bytes",
            "extra": "raw=156274; brotli=46395; initial_gzip=52158"
          },
          {
            "name": "vue-start.minimal",
            "value": 67189,
            "unit": "bytes",
            "extra": "raw=193559; brotli=59843; initial_gzip=67063"
          },
          {
            "name": "vue-start.full",
            "value": 71103,
            "unit": "bytes",
            "extra": "raw=206153; brotli=63241; initial_gzip=70978"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "07b3bc971de1538264dcb461aea28a80e8209efc",
          "message": "test(react-router): cover pending and not-found context (#8243)\n\ntest(react-router): cover context during pending and not-found loads",
          "timestamp": "2026-09-06T00:00:46+02:00",
          "tree_id": "0694660051c6539404e23404001234c3d68909e4",
          "url": "https://github.com/TanStack/router/commit/07b3bc971de1538264dcb461aea28a80e8209efc"
        },
        "date": 1788645819229,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85821,
            "unit": "bytes",
            "extra": "raw=268520; brotli=74720; initial_gzip=85681"
          },
          {
            "name": "react-router.full",
            "value": 89430,
            "unit": "bytes",
            "extra": "raw=280520; brotli=77774; initial_gzip=89289"
          },
          {
            "name": "solid-router.minimal",
            "value": 33985,
            "unit": "bytes",
            "extra": "raw=98614; brotli=30653; initial_gzip=33858"
          },
          {
            "name": "solid-router.full",
            "value": 38927,
            "unit": "bytes",
            "extra": "raw=113604; brotli=35002; initial_gzip=38799"
          },
          {
            "name": "vue-router.minimal",
            "value": 50706,
            "unit": "bytes",
            "extra": "raw=141669; brotli=45797; initial_gzip=50579"
          },
          {
            "name": "vue-router.full",
            "value": 56457,
            "unit": "bytes",
            "extra": "raw=160312; brotli=50785; initial_gzip=56330"
          },
          {
            "name": "react-start.minimal",
            "value": 99061,
            "unit": "bytes",
            "extra": "raw=311845; brotli=85933; initial_gzip=98922"
          },
          {
            "name": "react-start.query-integration",
            "value": 106571,
            "unit": "bytes",
            "extra": "raw=338981; brotli=92458; initial_gzip=106432"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99804,
            "unit": "bytes",
            "extra": "raw=313234; brotli=86529; initial_gzip=98943"
          },
          {
            "name": "react-start.full",
            "value": 102303,
            "unit": "bytes",
            "extra": "raw=321775; brotli=88659; initial_gzip=102164"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102446,
            "unit": "bytes",
            "extra": "raw=322385; brotli=88326; initial_gzip=102271"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102856,
            "unit": "bytes",
            "extra": "raw=323344; brotli=88742; initial_gzip=102687"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105840,
            "unit": "bytes",
            "extra": "raw=332716; brotli=91208; initial_gzip=105665"
          },
          {
            "name": "solid-start.minimal",
            "value": 47143,
            "unit": "bytes",
            "extra": "raw=140730; brotli=41924; initial_gzip=47014"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50295,
            "unit": "bytes",
            "extra": "raw=148368; brotli=44799; initial_gzip=47084"
          },
          {
            "name": "solid-start.full",
            "value": 52342,
            "unit": "bytes",
            "extra": "raw=156485; brotli=46402; initial_gzip=52215"
          },
          {
            "name": "vue-start.minimal",
            "value": 67241,
            "unit": "bytes",
            "extra": "raw=193764; brotli=59816; initial_gzip=67113"
          },
          {
            "name": "vue-start.full",
            "value": 71150,
            "unit": "bytes",
            "extra": "raw=206364; brotli=63251; initial_gzip=71024"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "cf166d160e6397007a979bfc7065b45ff69ea543",
          "message": "fix(react-router): avoid rewriting unchanged head assets (#8257)\n\nFixes #8250\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-09-06T00:21:02+02:00",
          "tree_id": "3b5f317dd316b4b646a1bf4e025491360d1c00d5",
          "url": "https://github.com/TanStack/router/commit/cf166d160e6397007a979bfc7065b45ff69ea543"
        },
        "date": 1788647339231,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85821,
            "unit": "bytes",
            "extra": "raw=268520; brotli=74720; initial_gzip=85681"
          },
          {
            "name": "react-router.full",
            "value": 89398,
            "unit": "bytes",
            "extra": "raw=280473; brotli=77831; initial_gzip=89259"
          },
          {
            "name": "solid-router.minimal",
            "value": 33985,
            "unit": "bytes",
            "extra": "raw=98614; brotli=30653; initial_gzip=33858"
          },
          {
            "name": "solid-router.full",
            "value": 38927,
            "unit": "bytes",
            "extra": "raw=113604; brotli=35002; initial_gzip=38799"
          },
          {
            "name": "vue-router.minimal",
            "value": 50706,
            "unit": "bytes",
            "extra": "raw=141669; brotli=45797; initial_gzip=50579"
          },
          {
            "name": "vue-router.full",
            "value": 56457,
            "unit": "bytes",
            "extra": "raw=160312; brotli=50785; initial_gzip=56330"
          },
          {
            "name": "react-start.minimal",
            "value": 99042,
            "unit": "bytes",
            "extra": "raw=311798; brotli=85856; initial_gzip=98903"
          },
          {
            "name": "react-start.query-integration",
            "value": 106541,
            "unit": "bytes",
            "extra": "raw=338934; brotli=92366; initial_gzip=106404"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99781,
            "unit": "bytes",
            "extra": "raw=313187; brotli=86562; initial_gzip=98921"
          },
          {
            "name": "react-start.full",
            "value": 102282,
            "unit": "bytes",
            "extra": "raw=321728; brotli=88621; initial_gzip=102143"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102417,
            "unit": "bytes",
            "extra": "raw=322338; brotli=88264; initial_gzip=102242"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102830,
            "unit": "bytes",
            "extra": "raw=323297; brotli=88652; initial_gzip=102661"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105819,
            "unit": "bytes",
            "extra": "raw=332669; brotli=91172; initial_gzip=105644"
          },
          {
            "name": "solid-start.minimal",
            "value": 47143,
            "unit": "bytes",
            "extra": "raw=140730; brotli=41924; initial_gzip=47014"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50295,
            "unit": "bytes",
            "extra": "raw=148368; brotli=44799; initial_gzip=47084"
          },
          {
            "name": "solid-start.full",
            "value": 52342,
            "unit": "bytes",
            "extra": "raw=156485; brotli=46402; initial_gzip=52215"
          },
          {
            "name": "vue-start.minimal",
            "value": 67241,
            "unit": "bytes",
            "extra": "raw=193764; brotli=59816; initial_gzip=67113"
          },
          {
            "name": "vue-start.full",
            "value": 71150,
            "unit": "bytes",
            "extra": "raw=206364; brotli=63251; initial_gzip=71024"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "08eff50c447a154a3373909009e9e4375cea17ce",
          "message": "fix(router-core): fix dangling references in published declarations (#8207)\n\n* fix(router-core): strip internal SSR globals from declarations\n\n* fix(router-core): avoid stripped SSR type reference\n\n* Revert \"fix(router-core): avoid stripped SSR type reference\"\n\nThis reverts commit 2bc6b552552e1357c4e7636290af1c5c3a50c73e.\n\n* fix(router-core): strip internal dehydrated context type\n\n* test(router-core): cover published declarations for internal context fix\n\n* test(router-core): isolate published declaration fixtures\n\n* test(router-core): remove declaration consumer fixtures",
          "timestamp": "2026-09-06T11:00:24+02:00",
          "tree_id": "f0b4d9f1d33837f7aca49eb7dbbee22b8a36aac2",
          "url": "https://github.com/TanStack/router/commit/08eff50c447a154a3373909009e9e4375cea17ce"
        },
        "date": 1788685470519,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85821,
            "unit": "bytes",
            "extra": "raw=268520; brotli=74720; initial_gzip=85681"
          },
          {
            "name": "react-router.full",
            "value": 89398,
            "unit": "bytes",
            "extra": "raw=280473; brotli=77831; initial_gzip=89259"
          },
          {
            "name": "solid-router.minimal",
            "value": 33985,
            "unit": "bytes",
            "extra": "raw=98614; brotli=30653; initial_gzip=33858"
          },
          {
            "name": "solid-router.full",
            "value": 38927,
            "unit": "bytes",
            "extra": "raw=113604; brotli=35002; initial_gzip=38799"
          },
          {
            "name": "vue-router.minimal",
            "value": 50706,
            "unit": "bytes",
            "extra": "raw=141669; brotli=45797; initial_gzip=50579"
          },
          {
            "name": "vue-router.full",
            "value": 56457,
            "unit": "bytes",
            "extra": "raw=160312; brotli=50785; initial_gzip=56330"
          },
          {
            "name": "react-start.minimal",
            "value": 99042,
            "unit": "bytes",
            "extra": "raw=311798; brotli=85856; initial_gzip=98903"
          },
          {
            "name": "react-start.query-integration",
            "value": 106541,
            "unit": "bytes",
            "extra": "raw=338934; brotli=92366; initial_gzip=106404"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99781,
            "unit": "bytes",
            "extra": "raw=313187; brotli=86562; initial_gzip=98921"
          },
          {
            "name": "react-start.full",
            "value": 102282,
            "unit": "bytes",
            "extra": "raw=321728; brotli=88621; initial_gzip=102143"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102417,
            "unit": "bytes",
            "extra": "raw=322338; brotli=88264; initial_gzip=102242"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102830,
            "unit": "bytes",
            "extra": "raw=323297; brotli=88652; initial_gzip=102661"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105819,
            "unit": "bytes",
            "extra": "raw=332669; brotli=91172; initial_gzip=105644"
          },
          {
            "name": "solid-start.minimal",
            "value": 47143,
            "unit": "bytes",
            "extra": "raw=140730; brotli=41924; initial_gzip=47014"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50295,
            "unit": "bytes",
            "extra": "raw=148368; brotli=44799; initial_gzip=47084"
          },
          {
            "name": "solid-start.full",
            "value": 52342,
            "unit": "bytes",
            "extra": "raw=156485; brotli=46402; initial_gzip=52215"
          },
          {
            "name": "vue-start.minimal",
            "value": 67241,
            "unit": "bytes",
            "extra": "raw=193764; brotli=59816; initial_gzip=67113"
          },
          {
            "name": "vue-start.full",
            "value": 71150,
            "unit": "bytes",
            "extra": "raw=206364; brotli=63251; initial_gzip=71024"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "e16faec455237f4e4acbe4bec034378209c26765",
          "message": "test: reduce memory benchmark variance and simplify the harness (#8260)\n\n* ci: allow memory-only benchmark experiments\n\n* test: apply Node compiler and GC corrections to memory workers\n\n* test: replace adaptive memory GC polling with fixed work\n\n* test: control the memory worker old-generation GC budget\n\n* test: measure natural churn and single-request memory footprints\n\n* test: isolate memory error-path workers\n\n* test: remove code generation from memory measurements\n\n* test: make aborted memory requests follow cancellation\n\n* test: simplify memory cancellation helpers\n\n* test: remove incremental marking from memory measurements\n\n* test: track shared memory runtime in type-check cache\n\n* test: separate memory warmups with an event-loop turn\n\n* test: reset client memory apps between benchmark invocations\n\n* chore: remove stale memory benchmark guidance\n\n* test: control the memory benchmark coordinator runtime\n\n* revert: keep the better-tested memory benchmark runtime\n\n* test: restore JIT in memory benchmark workers\n\n* docs: record memory worker flag removal evidence\n\n* test: remove added memory unit tests and restore workflow",
          "timestamp": "2026-09-06T13:11:27+02:00",
          "tree_id": "87bb35377f56bac9f41eeb6be2bcafd233f6acdd",
          "url": "https://github.com/TanStack/router/commit/e16faec455237f4e4acbe4bec034378209c26765"
        },
        "date": 1788693291134,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85821,
            "unit": "bytes",
            "extra": "raw=268520; brotli=74720; initial_gzip=85681"
          },
          {
            "name": "react-router.full",
            "value": 89398,
            "unit": "bytes",
            "extra": "raw=280473; brotli=77831; initial_gzip=89259"
          },
          {
            "name": "solid-router.minimal",
            "value": 33985,
            "unit": "bytes",
            "extra": "raw=98614; brotli=30653; initial_gzip=33858"
          },
          {
            "name": "solid-router.full",
            "value": 38927,
            "unit": "bytes",
            "extra": "raw=113604; brotli=35002; initial_gzip=38799"
          },
          {
            "name": "vue-router.minimal",
            "value": 50706,
            "unit": "bytes",
            "extra": "raw=141669; brotli=45797; initial_gzip=50579"
          },
          {
            "name": "vue-router.full",
            "value": 56457,
            "unit": "bytes",
            "extra": "raw=160312; brotli=50785; initial_gzip=56330"
          },
          {
            "name": "react-start.minimal",
            "value": 99042,
            "unit": "bytes",
            "extra": "raw=311798; brotli=85856; initial_gzip=98903"
          },
          {
            "name": "react-start.query-integration",
            "value": 106541,
            "unit": "bytes",
            "extra": "raw=338934; brotli=92366; initial_gzip=106404"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99781,
            "unit": "bytes",
            "extra": "raw=313187; brotli=86562; initial_gzip=98921"
          },
          {
            "name": "react-start.full",
            "value": 102282,
            "unit": "bytes",
            "extra": "raw=321728; brotli=88621; initial_gzip=102143"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102417,
            "unit": "bytes",
            "extra": "raw=322338; brotli=88264; initial_gzip=102242"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102830,
            "unit": "bytes",
            "extra": "raw=323297; brotli=88652; initial_gzip=102661"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105819,
            "unit": "bytes",
            "extra": "raw=332669; brotli=91172; initial_gzip=105644"
          },
          {
            "name": "solid-start.minimal",
            "value": 47143,
            "unit": "bytes",
            "extra": "raw=140730; brotli=41924; initial_gzip=47014"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50295,
            "unit": "bytes",
            "extra": "raw=148368; brotli=44799; initial_gzip=47084"
          },
          {
            "name": "solid-start.full",
            "value": 52342,
            "unit": "bytes",
            "extra": "raw=156485; brotli=46402; initial_gzip=52215"
          },
          {
            "name": "vue-start.minimal",
            "value": 67241,
            "unit": "bytes",
            "extra": "raw=193764; brotli=59816; initial_gzip=67113"
          },
          {
            "name": "vue-start.full",
            "value": 71150,
            "unit": "bytes",
            "extra": "raw=206364; brotli=63251; initial_gzip=71024"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "9035abc41163d83409ef582f7743a3c7be57dd93",
          "message": "fix(history): handle blockers consistently across history traversal (#8264)\n\n* fix(history): preserve unload blockers during back and forward navigation\n\n* fix(history): respect ignoreBlocker in go navigation\n\n* fix(history): reverse blocked traversal by its delta",
          "timestamp": "2026-09-06T16:19:47+02:00",
          "tree_id": "630e3b908aadf2f7020ffc06c6eec0cfdaf8396c",
          "url": "https://github.com/TanStack/router/commit/9035abc41163d83409ef582f7743a3c7be57dd93"
        },
        "date": 1788704575395,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85836,
            "unit": "bytes",
            "extra": "raw=268566; brotli=74598; initial_gzip=85696"
          },
          {
            "name": "react-router.full",
            "value": 89407,
            "unit": "bytes",
            "extra": "raw=280519; brotli=77789; initial_gzip=89269"
          },
          {
            "name": "solid-router.minimal",
            "value": 34002,
            "unit": "bytes",
            "extra": "raw=98660; brotli=30723; initial_gzip=33875"
          },
          {
            "name": "solid-router.full",
            "value": 38944,
            "unit": "bytes",
            "extra": "raw=113650; brotli=35015; initial_gzip=38815"
          },
          {
            "name": "vue-router.minimal",
            "value": 50722,
            "unit": "bytes",
            "extra": "raw=141715; brotli=45799; initial_gzip=50595"
          },
          {
            "name": "vue-router.full",
            "value": 56472,
            "unit": "bytes",
            "extra": "raw=160358; brotli=50861; initial_gzip=56345"
          },
          {
            "name": "react-start.minimal",
            "value": 99052,
            "unit": "bytes",
            "extra": "raw=311844; brotli=85919; initial_gzip=98914"
          },
          {
            "name": "react-start.query-integration",
            "value": 106554,
            "unit": "bytes",
            "extra": "raw=338980; brotli=92378; initial_gzip=106413"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99793,
            "unit": "bytes",
            "extra": "raw=313233; brotli=86547; initial_gzip=98936"
          },
          {
            "name": "react-start.full",
            "value": 102295,
            "unit": "bytes",
            "extra": "raw=321774; brotli=88626; initial_gzip=102156"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102429,
            "unit": "bytes",
            "extra": "raw=322384; brotli=88331; initial_gzip=102254"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102842,
            "unit": "bytes",
            "extra": "raw=323343; brotli=88754; initial_gzip=102673"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105834,
            "unit": "bytes",
            "extra": "raw=332715; brotli=91143; initial_gzip=105659"
          },
          {
            "name": "solid-start.minimal",
            "value": 47163,
            "unit": "bytes",
            "extra": "raw=140776; brotli=41978; initial_gzip=47034"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50318,
            "unit": "bytes",
            "extra": "raw=148414; brotli=44780; initial_gzip=47105"
          },
          {
            "name": "solid-start.full",
            "value": 52358,
            "unit": "bytes",
            "extra": "raw=156531; brotli=46420; initial_gzip=52230"
          },
          {
            "name": "vue-start.minimal",
            "value": 67259,
            "unit": "bytes",
            "extra": "raw=193810; brotli=59891; initial_gzip=67131"
          },
          {
            "name": "vue-start.full",
            "value": 71160,
            "unit": "bytes",
            "extra": "raw=206410; brotli=63268; initial_gzip=71038"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "216c0c48036fd1a33163b70dcabfed2b893808b0",
          "message": "perf(router-core): reduce navigation promise chains (#8259)\n\n* test(router-core): cover navigation promise overhead\n\n* test(router-core): cover blocking readiness and queued SSR cancellation\n\n* perf(router-core): reduce navigation promise chains\n\n* test(router-core): focus awaitable coverage on standard promises\n\n* perf(router-core): bypass cancellable waits for synchronous beforeLoad\n\n* chore: remove navigation investigation artifacts\n\n* refactor(router-core): return chunk failures directly",
          "timestamp": "2026-09-06T18:55:52+02:00",
          "tree_id": "fcce6a2ca51b5fb3f79610f22765df6710d18b09",
          "url": "https://github.com/TanStack/router/commit/216c0c48036fd1a33163b70dcabfed2b893808b0"
        },
        "date": 1788713951080,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85841,
            "unit": "bytes",
            "extra": "raw=268585; brotli=74705; initial_gzip=85703"
          },
          {
            "name": "react-router.full",
            "value": 89414,
            "unit": "bytes",
            "extra": "raw=280538; brotli=77821; initial_gzip=89274"
          },
          {
            "name": "solid-router.minimal",
            "value": 34008,
            "unit": "bytes",
            "extra": "raw=98679; brotli=30648; initial_gzip=33883"
          },
          {
            "name": "solid-router.full",
            "value": 38946,
            "unit": "bytes",
            "extra": "raw=113669; brotli=35071; initial_gzip=38820"
          },
          {
            "name": "vue-router.minimal",
            "value": 50735,
            "unit": "bytes",
            "extra": "raw=141734; brotli=45824; initial_gzip=50609"
          },
          {
            "name": "vue-router.full",
            "value": 56480,
            "unit": "bytes",
            "extra": "raw=160377; brotli=50805; initial_gzip=56352"
          },
          {
            "name": "react-start.minimal",
            "value": 99064,
            "unit": "bytes",
            "extra": "raw=311863; brotli=85851; initial_gzip=98926"
          },
          {
            "name": "react-start.query-integration",
            "value": 106565,
            "unit": "bytes",
            "extra": "raw=338999; brotli=92375; initial_gzip=106426"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99803,
            "unit": "bytes",
            "extra": "raw=313252; brotli=86547; initial_gzip=98944"
          },
          {
            "name": "react-start.full",
            "value": 102304,
            "unit": "bytes",
            "extra": "raw=321793; brotli=88544; initial_gzip=102165"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102435,
            "unit": "bytes",
            "extra": "raw=322405; brotli=88326; initial_gzip=102260"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102850,
            "unit": "bytes",
            "extra": "raw=323364; brotli=88687; initial_gzip=102681"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105837,
            "unit": "bytes",
            "extra": "raw=332736; brotli=91184; initial_gzip=105662"
          },
          {
            "name": "solid-start.minimal",
            "value": 47174,
            "unit": "bytes",
            "extra": "raw=140795; brotli=41938; initial_gzip=47045"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50327,
            "unit": "bytes",
            "extra": "raw=148433; brotli=44887; initial_gzip=47117"
          },
          {
            "name": "solid-start.full",
            "value": 52368,
            "unit": "bytes",
            "extra": "raw=156550; brotli=46434; initial_gzip=52239"
          },
          {
            "name": "vue-start.minimal",
            "value": 67266,
            "unit": "bytes",
            "extra": "raw=193829; brotli=59851; initial_gzip=67140"
          },
          {
            "name": "vue-start.full",
            "value": 71173,
            "unit": "bytes",
            "extra": "raw=206429; brotli=63306; initial_gzip=71047"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "a58e01c604e2d189ef8c8c1ad6ac8747e03aa88c",
          "message": "ci: Version Packages (#8182)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-06T23:22:45+02:00",
          "tree_id": "497413a2143abf128cccd3d896f2905bff230054",
          "url": "https://github.com/TanStack/router/commit/a58e01c604e2d189ef8c8c1ad6ac8747e03aa88c"
        },
        "date": 1788729975481,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85841,
            "unit": "bytes",
            "extra": "raw=268585; brotli=74705; initial_gzip=85703"
          },
          {
            "name": "react-router.full",
            "value": 89414,
            "unit": "bytes",
            "extra": "raw=280538; brotli=77821; initial_gzip=89274"
          },
          {
            "name": "solid-router.minimal",
            "value": 34008,
            "unit": "bytes",
            "extra": "raw=98679; brotli=30648; initial_gzip=33883"
          },
          {
            "name": "solid-router.full",
            "value": 38946,
            "unit": "bytes",
            "extra": "raw=113669; brotli=35071; initial_gzip=38820"
          },
          {
            "name": "vue-router.minimal",
            "value": 50735,
            "unit": "bytes",
            "extra": "raw=141734; brotli=45824; initial_gzip=50609"
          },
          {
            "name": "vue-router.full",
            "value": 56480,
            "unit": "bytes",
            "extra": "raw=160377; brotli=50805; initial_gzip=56352"
          },
          {
            "name": "react-start.minimal",
            "value": 99064,
            "unit": "bytes",
            "extra": "raw=311863; brotli=85851; initial_gzip=98926"
          },
          {
            "name": "react-start.query-integration",
            "value": 106565,
            "unit": "bytes",
            "extra": "raw=338999; brotli=92375; initial_gzip=106426"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99803,
            "unit": "bytes",
            "extra": "raw=313252; brotli=86547; initial_gzip=98944"
          },
          {
            "name": "react-start.full",
            "value": 102304,
            "unit": "bytes",
            "extra": "raw=321793; brotli=88544; initial_gzip=102165"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102435,
            "unit": "bytes",
            "extra": "raw=322405; brotli=88326; initial_gzip=102260"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102850,
            "unit": "bytes",
            "extra": "raw=323364; brotli=88687; initial_gzip=102681"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105837,
            "unit": "bytes",
            "extra": "raw=332736; brotli=91184; initial_gzip=105662"
          },
          {
            "name": "solid-start.minimal",
            "value": 47174,
            "unit": "bytes",
            "extra": "raw=140795; brotli=41938; initial_gzip=47045"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50327,
            "unit": "bytes",
            "extra": "raw=148433; brotli=44887; initial_gzip=47117"
          },
          {
            "name": "solid-start.full",
            "value": 52368,
            "unit": "bytes",
            "extra": "raw=156550; brotli=46434; initial_gzip=52239"
          },
          {
            "name": "vue-start.minimal",
            "value": 67266,
            "unit": "bytes",
            "extra": "raw=193829; brotli=59851; initial_gzip=67140"
          },
          {
            "name": "vue-start.full",
            "value": 71173,
            "unit": "bytes",
            "extra": "raw=206429; brotli=63306; initial_gzip=71047"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "aee42c6b641d8e919bfed9e0f04bb1b72092f3a6",
          "message": "perf(react-router): avoid unnecessary composed handlers (#8279)\n\n* perf(react-router): avoid unnecessary composed handlers\n\n* perf(react-router): shorten composed handler fast path\n\n* test(react-router): remove handler benchmark",
          "timestamp": "2026-09-07T13:25:36+02:00",
          "tree_id": "c207e659f9f939465c6648bad56a5eb49f6e5363",
          "url": "https://github.com/TanStack/router/commit/aee42c6b641d8e919bfed9e0f04bb1b72092f3a6"
        },
        "date": 1788780524127,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85843,
            "unit": "bytes",
            "extra": "raw=268575; brotli=74742; initial_gzip=85706"
          },
          {
            "name": "react-router.full",
            "value": 89417,
            "unit": "bytes",
            "extra": "raw=280528; brotli=77949; initial_gzip=89277"
          },
          {
            "name": "solid-router.minimal",
            "value": 34008,
            "unit": "bytes",
            "extra": "raw=98679; brotli=30648; initial_gzip=33883"
          },
          {
            "name": "solid-router.full",
            "value": 38946,
            "unit": "bytes",
            "extra": "raw=113669; brotli=35071; initial_gzip=38820"
          },
          {
            "name": "vue-router.minimal",
            "value": 50735,
            "unit": "bytes",
            "extra": "raw=141734; brotli=45824; initial_gzip=50609"
          },
          {
            "name": "vue-router.full",
            "value": 56480,
            "unit": "bytes",
            "extra": "raw=160377; brotli=50805; initial_gzip=56352"
          },
          {
            "name": "react-start.minimal",
            "value": 99066,
            "unit": "bytes",
            "extra": "raw=311853; brotli=85854; initial_gzip=98928"
          },
          {
            "name": "react-start.query-integration",
            "value": 106561,
            "unit": "bytes",
            "extra": "raw=338989; brotli=92339; initial_gzip=106425"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99805,
            "unit": "bytes",
            "extra": "raw=313242; brotli=86535; initial_gzip=98947"
          },
          {
            "name": "react-start.full",
            "value": 102304,
            "unit": "bytes",
            "extra": "raw=321783; brotli=88614; initial_gzip=102165"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102429,
            "unit": "bytes",
            "extra": "raw=322395; brotli=88407; initial_gzip=102254"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102844,
            "unit": "bytes",
            "extra": "raw=323354; brotli=88724; initial_gzip=102675"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105832,
            "unit": "bytes",
            "extra": "raw=332726; brotli=91229; initial_gzip=105657"
          },
          {
            "name": "solid-start.minimal",
            "value": 47174,
            "unit": "bytes",
            "extra": "raw=140795; brotli=41938; initial_gzip=47045"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50327,
            "unit": "bytes",
            "extra": "raw=148433; brotli=44887; initial_gzip=47117"
          },
          {
            "name": "solid-start.full",
            "value": 52368,
            "unit": "bytes",
            "extra": "raw=156550; brotli=46434; initial_gzip=52239"
          },
          {
            "name": "vue-start.minimal",
            "value": 67266,
            "unit": "bytes",
            "extra": "raw=193829; brotli=59851; initial_gzip=67140"
          },
          {
            "name": "vue-start.full",
            "value": 71173,
            "unit": "bytes",
            "extra": "raw=206429; brotli=63306; initial_gzip=71047"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "0f40695fbe0f5aa5f12c2072f38c2c71a3b7ef94",
          "message": "test: cover existing navigation and redirect behavior (#8286)",
          "timestamp": "2026-09-07T21:35:15+02:00",
          "tree_id": "bf802e3c928b84474a156812dcec5f6f482e0fd0",
          "url": "https://github.com/TanStack/router/commit/0f40695fbe0f5aa5f12c2072f38c2c71a3b7ef94"
        },
        "date": 1788809913538,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85843,
            "unit": "bytes",
            "extra": "raw=268575; brotli=74742; initial_gzip=85706"
          },
          {
            "name": "react-router.full",
            "value": 89417,
            "unit": "bytes",
            "extra": "raw=280528; brotli=77949; initial_gzip=89277"
          },
          {
            "name": "solid-router.minimal",
            "value": 34008,
            "unit": "bytes",
            "extra": "raw=98679; brotli=30648; initial_gzip=33883"
          },
          {
            "name": "solid-router.full",
            "value": 38946,
            "unit": "bytes",
            "extra": "raw=113669; brotli=35071; initial_gzip=38820"
          },
          {
            "name": "vue-router.minimal",
            "value": 50735,
            "unit": "bytes",
            "extra": "raw=141734; brotli=45824; initial_gzip=50609"
          },
          {
            "name": "vue-router.full",
            "value": 56480,
            "unit": "bytes",
            "extra": "raw=160377; brotli=50805; initial_gzip=56352"
          },
          {
            "name": "react-start.minimal",
            "value": 99066,
            "unit": "bytes",
            "extra": "raw=311853; brotli=85854; initial_gzip=98928"
          },
          {
            "name": "react-start.query-integration",
            "value": 106561,
            "unit": "bytes",
            "extra": "raw=338989; brotli=92339; initial_gzip=106425"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99805,
            "unit": "bytes",
            "extra": "raw=313242; brotli=86535; initial_gzip=98947"
          },
          {
            "name": "react-start.full",
            "value": 102304,
            "unit": "bytes",
            "extra": "raw=321783; brotli=88614; initial_gzip=102165"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102429,
            "unit": "bytes",
            "extra": "raw=322395; brotli=88407; initial_gzip=102254"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102844,
            "unit": "bytes",
            "extra": "raw=323354; brotli=88724; initial_gzip=102675"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105832,
            "unit": "bytes",
            "extra": "raw=332726; brotli=91229; initial_gzip=105657"
          },
          {
            "name": "solid-start.minimal",
            "value": 47174,
            "unit": "bytes",
            "extra": "raw=140795; brotli=41938; initial_gzip=47045"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50327,
            "unit": "bytes",
            "extra": "raw=148433; brotli=44887; initial_gzip=47117"
          },
          {
            "name": "solid-start.full",
            "value": 52368,
            "unit": "bytes",
            "extra": "raw=156550; brotli=46434; initial_gzip=52239"
          },
          {
            "name": "vue-start.minimal",
            "value": 67266,
            "unit": "bytes",
            "extra": "raw=193829; brotli=59851; initial_gzip=67140"
          },
          {
            "name": "vue-start.full",
            "value": 71173,
            "unit": "bytes",
            "extra": "raw=206429; brotli=63306; initial_gzip=71047"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "gerrardsarah@gmail.com",
            "name": "Sarah Gerrard",
            "username": "LadyBluenotes"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "919c3971493374cccc963e75b9b2a4e98ebf878a",
          "message": "perf(start-plugin-core): skip unused manifest build data (#8261)\n\n* perf(start-plugin-core): skip unused manifest build data\n\n* fix(start-plugin-core): skip Rsbuild CSS capture during development\n\n* update tests per review",
          "timestamp": "2026-09-08T00:21:49+02:00",
          "tree_id": "eb5e0f0350bb9d41a878945a090d55bc0e13d74d",
          "url": "https://github.com/TanStack/router/commit/919c3971493374cccc963e75b9b2a4e98ebf878a"
        },
        "date": 1788820409328,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85843,
            "unit": "bytes",
            "extra": "raw=268575; brotli=74742; initial_gzip=85706"
          },
          {
            "name": "react-router.full",
            "value": 89417,
            "unit": "bytes",
            "extra": "raw=280528; brotli=77949; initial_gzip=89277"
          },
          {
            "name": "solid-router.minimal",
            "value": 34008,
            "unit": "bytes",
            "extra": "raw=98679; brotli=30648; initial_gzip=33883"
          },
          {
            "name": "solid-router.full",
            "value": 38946,
            "unit": "bytes",
            "extra": "raw=113669; brotli=35071; initial_gzip=38820"
          },
          {
            "name": "vue-router.minimal",
            "value": 50735,
            "unit": "bytes",
            "extra": "raw=141734; brotli=45824; initial_gzip=50609"
          },
          {
            "name": "vue-router.full",
            "value": 56480,
            "unit": "bytes",
            "extra": "raw=160377; brotli=50805; initial_gzip=56352"
          },
          {
            "name": "react-start.minimal",
            "value": 99066,
            "unit": "bytes",
            "extra": "raw=311853; brotli=85854; initial_gzip=98928"
          },
          {
            "name": "react-start.query-integration",
            "value": 106561,
            "unit": "bytes",
            "extra": "raw=338989; brotli=92339; initial_gzip=106425"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99805,
            "unit": "bytes",
            "extra": "raw=313242; brotli=86535; initial_gzip=98947"
          },
          {
            "name": "react-start.full",
            "value": 102304,
            "unit": "bytes",
            "extra": "raw=321783; brotli=88614; initial_gzip=102165"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102429,
            "unit": "bytes",
            "extra": "raw=322395; brotli=88407; initial_gzip=102254"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102844,
            "unit": "bytes",
            "extra": "raw=323354; brotli=88724; initial_gzip=102675"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105832,
            "unit": "bytes",
            "extra": "raw=332726; brotli=91229; initial_gzip=105657"
          },
          {
            "name": "solid-start.minimal",
            "value": 47174,
            "unit": "bytes",
            "extra": "raw=140795; brotli=41938; initial_gzip=47045"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50327,
            "unit": "bytes",
            "extra": "raw=148433; brotli=44887; initial_gzip=47117"
          },
          {
            "name": "solid-start.full",
            "value": 52368,
            "unit": "bytes",
            "extra": "raw=156550; brotli=46434; initial_gzip=52239"
          },
          {
            "name": "vue-start.minimal",
            "value": 67266,
            "unit": "bytes",
            "extra": "raw=193829; brotli=59851; initial_gzip=67140"
          },
          {
            "name": "vue-start.full",
            "value": 71173,
            "unit": "bytes",
            "extra": "raw=206429; brotli=63306; initial_gzip=71047"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "0654c0a1a427db24d9af13c1d6ad1217a588c0c9",
          "message": "fix(router-core): reload documents for cross-origin rewrites (#8287)\n\n* fix(router-core): reload documents for cross-origin rewrites\n\n* test(router): expand document navigation coverage\n\n* fix(router): respect registered document navigation blockers",
          "timestamp": "2026-09-08T01:23:05+02:00",
          "tree_id": "8494a06cd995a19d0875104ab7de7b78ea49bc50",
          "url": "https://github.com/TanStack/router/commit/0654c0a1a427db24d9af13c1d6ad1217a588c0c9"
        },
        "date": 1788823581640,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85904,
            "unit": "bytes",
            "extra": "raw=268760; brotli=74767; initial_gzip=85763"
          },
          {
            "name": "react-router.full",
            "value": 89446,
            "unit": "bytes",
            "extra": "raw=280720; brotli=77876; initial_gzip=89308"
          },
          {
            "name": "solid-router.minimal",
            "value": 34048,
            "unit": "bytes",
            "extra": "raw=98864; brotli=30743; initial_gzip=33922"
          },
          {
            "name": "solid-router.full",
            "value": 39000,
            "unit": "bytes",
            "extra": "raw=113854; brotli=35111; initial_gzip=38873"
          },
          {
            "name": "vue-router.minimal",
            "value": 50779,
            "unit": "bytes",
            "extra": "raw=141919; brotli=45776; initial_gzip=50655"
          },
          {
            "name": "vue-router.full",
            "value": 56529,
            "unit": "bytes",
            "extra": "raw=160562; brotli=50883; initial_gzip=56402"
          },
          {
            "name": "react-start.minimal",
            "value": 99100,
            "unit": "bytes",
            "extra": "raw=312020; brotli=85894; initial_gzip=98959"
          },
          {
            "name": "react-start.query-integration",
            "value": 106615,
            "unit": "bytes",
            "extra": "raw=339150; brotli=92385; initial_gzip=106475"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99841,
            "unit": "bytes",
            "extra": "raw=313409; brotli=86525; initial_gzip=98980"
          },
          {
            "name": "react-start.full",
            "value": 102358,
            "unit": "bytes",
            "extra": "raw=321968; brotli=88703; initial_gzip=102218"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102485,
            "unit": "bytes",
            "extra": "raw=322576; brotli=88456; initial_gzip=102310"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102900,
            "unit": "bytes",
            "extra": "raw=323535; brotli=88846; initial_gzip=102731"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105878,
            "unit": "bytes",
            "extra": "raw=332907; brotli=91287; initial_gzip=105703"
          },
          {
            "name": "solid-start.minimal",
            "value": 47231,
            "unit": "bytes",
            "extra": "raw=140980; brotli=41933; initial_gzip=47102"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50379,
            "unit": "bytes",
            "extra": "raw=148620; brotli=44902; initial_gzip=47166"
          },
          {
            "name": "solid-start.full",
            "value": 52414,
            "unit": "bytes",
            "extra": "raw=156735; brotli=46483; initial_gzip=52285"
          },
          {
            "name": "vue-start.minimal",
            "value": 67325,
            "unit": "bytes",
            "extra": "raw=194020; brotli=59933; initial_gzip=67198"
          },
          {
            "name": "vue-start.full",
            "value": 71223,
            "unit": "bytes",
            "extra": "raw=206614; brotli=63245; initial_gzip=71099"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "gerrardsarah@gmail.com",
            "name": "Sarah Gerrard",
            "username": "LadyBluenotes"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "9871c0625806001d6bf373524821a00303438a91",
          "message": "perf(router-core): index cache membership checks per commit (#8288)",
          "timestamp": "2026-09-07T16:59:23-07:00",
          "tree_id": "857a6d1f97de8a094a23d312a39c30df971c04b0",
          "url": "https://github.com/TanStack/router/commit/9871c0625806001d6bf373524821a00303438a91"
        },
        "date": 1788825764302,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85920,
            "unit": "bytes",
            "extra": "raw=268806; brotli=74720; initial_gzip=85781"
          },
          {
            "name": "react-router.full",
            "value": 89465,
            "unit": "bytes",
            "extra": "raw=280766; brotli=77941; initial_gzip=89325"
          },
          {
            "name": "solid-router.minimal",
            "value": 34064,
            "unit": "bytes",
            "extra": "raw=98910; brotli=30790; initial_gzip=33938"
          },
          {
            "name": "solid-router.full",
            "value": 39015,
            "unit": "bytes",
            "extra": "raw=113900; brotli=35228; initial_gzip=38888"
          },
          {
            "name": "vue-router.minimal",
            "value": 50795,
            "unit": "bytes",
            "extra": "raw=141965; brotli=45861; initial_gzip=50668"
          },
          {
            "name": "vue-router.full",
            "value": 56544,
            "unit": "bytes",
            "extra": "raw=160608; brotli=50878; initial_gzip=56417"
          },
          {
            "name": "react-start.minimal",
            "value": 99112,
            "unit": "bytes",
            "extra": "raw=312066; brotli=85836; initial_gzip=98973"
          },
          {
            "name": "react-start.query-integration",
            "value": 106630,
            "unit": "bytes",
            "extra": "raw=339196; brotli=92431; initial_gzip=106489"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99850,
            "unit": "bytes",
            "extra": "raw=313455; brotli=86612; initial_gzip=98991"
          },
          {
            "name": "react-start.full",
            "value": 102371,
            "unit": "bytes",
            "extra": "raw=322014; brotli=88715; initial_gzip=102231"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102496,
            "unit": "bytes",
            "extra": "raw=322622; brotli=88461; initial_gzip=102321"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102911,
            "unit": "bytes",
            "extra": "raw=323581; brotli=88715; initial_gzip=102742"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105890,
            "unit": "bytes",
            "extra": "raw=332953; brotli=91245; initial_gzip=105715"
          },
          {
            "name": "solid-start.minimal",
            "value": 47236,
            "unit": "bytes",
            "extra": "raw=141026; brotli=41993; initial_gzip=47111"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50384,
            "unit": "bytes",
            "extra": "raw=148666; brotli=44838; initial_gzip=47173"
          },
          {
            "name": "solid-start.full",
            "value": 52424,
            "unit": "bytes",
            "extra": "raw=156781; brotli=46580; initial_gzip=52295"
          },
          {
            "name": "vue-start.minimal",
            "value": 67334,
            "unit": "bytes",
            "extra": "raw=194066; brotli=59856; initial_gzip=67207"
          },
          {
            "name": "vue-start.full",
            "value": 71233,
            "unit": "bytes",
            "extra": "raw=206660; brotli=63313; initial_gzip=71105"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "gerrardsarah@gmail.com",
            "name": "Sarah Gerrard",
            "username": "LadyBluenotes"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "49bcd4db743dba4a783d5533a42a0f97a5721292",
          "message": "chore: refresh Router and Start dependencies (#8300)\n\n* chore: refresh Router and Start dependencies\n\n* chore: centralize shared dependencies\n\n* chore: keep examples self-contained\n\n* chore: sync catalog versions into examples\n\n* test(start-plugin-core): refresh hydration snapshots and portable fixtures",
          "timestamp": "2026-09-09T06:27:59+02:00",
          "tree_id": "07bdadb1d3fc1754e9505248cdc7f5779612cc14",
          "url": "https://github.com/TanStack/router/commit/49bcd4db743dba4a783d5533a42a0f97a5721292"
        },
        "date": 1788928276943,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85920,
            "unit": "bytes",
            "extra": "raw=268806; brotli=74720; initial_gzip=85781"
          },
          {
            "name": "react-router.full",
            "value": 89465,
            "unit": "bytes",
            "extra": "raw=280766; brotli=77941; initial_gzip=89325"
          },
          {
            "name": "solid-router.minimal",
            "value": 34064,
            "unit": "bytes",
            "extra": "raw=98910; brotli=30790; initial_gzip=33938"
          },
          {
            "name": "solid-router.full",
            "value": 39015,
            "unit": "bytes",
            "extra": "raw=113900; brotli=35228; initial_gzip=38888"
          },
          {
            "name": "vue-router.minimal",
            "value": 50795,
            "unit": "bytes",
            "extra": "raw=141965; brotli=45861; initial_gzip=50668"
          },
          {
            "name": "vue-router.full",
            "value": 56544,
            "unit": "bytes",
            "extra": "raw=160608; brotli=50878; initial_gzip=56417"
          },
          {
            "name": "react-start.minimal",
            "value": 99112,
            "unit": "bytes",
            "extra": "raw=312066; brotli=85836; initial_gzip=98973"
          },
          {
            "name": "react-start.query-integration",
            "value": 106630,
            "unit": "bytes",
            "extra": "raw=339196; brotli=92431; initial_gzip=106489"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99850,
            "unit": "bytes",
            "extra": "raw=313455; brotli=86612; initial_gzip=98991"
          },
          {
            "name": "react-start.full",
            "value": 102371,
            "unit": "bytes",
            "extra": "raw=322014; brotli=88715; initial_gzip=102231"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102493,
            "unit": "bytes",
            "extra": "raw=322622; brotli=88511; initial_gzip=102318"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102907,
            "unit": "bytes",
            "extra": "raw=323581; brotli=88759; initial_gzip=102739"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105889,
            "unit": "bytes",
            "extra": "raw=332953; brotli=91218; initial_gzip=105714"
          },
          {
            "name": "solid-start.minimal",
            "value": 47236,
            "unit": "bytes",
            "extra": "raw=141026; brotli=41993; initial_gzip=47111"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50384,
            "unit": "bytes",
            "extra": "raw=148666; brotli=44838; initial_gzip=47173"
          },
          {
            "name": "solid-start.full",
            "value": 52424,
            "unit": "bytes",
            "extra": "raw=156781; brotli=46580; initial_gzip=52295"
          },
          {
            "name": "vue-start.minimal",
            "value": 67334,
            "unit": "bytes",
            "extra": "raw=194066; brotli=59856; initial_gzip=67207"
          },
          {
            "name": "vue-start.full",
            "value": 71233,
            "unit": "bytes",
            "extra": "raw=206660; brotli=63313; initial_gzip=71105"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "539e5985cf2889e5238b854b88ff0c2917bbd3d0",
          "message": "test(router-core): cover SSR URL encoding regressions (#8307)",
          "timestamp": "2026-09-09T16:26:19+02:00",
          "tree_id": "cd73c2f092c2d4db4343448210c5541d18e5025f",
          "url": "https://github.com/TanStack/router/commit/539e5985cf2889e5238b854b88ff0c2917bbd3d0"
        },
        "date": 1788964294529,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85920,
            "unit": "bytes",
            "extra": "raw=268806; brotli=74720; initial_gzip=85781"
          },
          {
            "name": "react-router.full",
            "value": 89465,
            "unit": "bytes",
            "extra": "raw=280766; brotli=77941; initial_gzip=89325"
          },
          {
            "name": "solid-router.minimal",
            "value": 34064,
            "unit": "bytes",
            "extra": "raw=98910; brotli=30790; initial_gzip=33938"
          },
          {
            "name": "solid-router.full",
            "value": 39015,
            "unit": "bytes",
            "extra": "raw=113900; brotli=35228; initial_gzip=38888"
          },
          {
            "name": "vue-router.minimal",
            "value": 50795,
            "unit": "bytes",
            "extra": "raw=141965; brotli=45861; initial_gzip=50668"
          },
          {
            "name": "vue-router.full",
            "value": 56544,
            "unit": "bytes",
            "extra": "raw=160608; brotli=50878; initial_gzip=56417"
          },
          {
            "name": "react-start.minimal",
            "value": 99112,
            "unit": "bytes",
            "extra": "raw=312066; brotli=85836; initial_gzip=98973"
          },
          {
            "name": "react-start.query-integration",
            "value": 106630,
            "unit": "bytes",
            "extra": "raw=339196; brotli=92431; initial_gzip=106489"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99850,
            "unit": "bytes",
            "extra": "raw=313455; brotli=86612; initial_gzip=98991"
          },
          {
            "name": "react-start.full",
            "value": 102371,
            "unit": "bytes",
            "extra": "raw=322014; brotli=88715; initial_gzip=102231"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102493,
            "unit": "bytes",
            "extra": "raw=322622; brotli=88511; initial_gzip=102318"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102907,
            "unit": "bytes",
            "extra": "raw=323581; brotli=88759; initial_gzip=102739"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105889,
            "unit": "bytes",
            "extra": "raw=332953; brotli=91218; initial_gzip=105714"
          },
          {
            "name": "solid-start.minimal",
            "value": 47236,
            "unit": "bytes",
            "extra": "raw=141026; brotli=41993; initial_gzip=47111"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50384,
            "unit": "bytes",
            "extra": "raw=148666; brotli=44838; initial_gzip=47173"
          },
          {
            "name": "solid-start.full",
            "value": 52424,
            "unit": "bytes",
            "extra": "raw=156781; brotli=46580; initial_gzip=52295"
          },
          {
            "name": "vue-start.minimal",
            "value": 67334,
            "unit": "bytes",
            "extra": "raw=194066; brotli=59856; initial_gzip=67207"
          },
          {
            "name": "vue-start.full",
            "value": 71233,
            "unit": "bytes",
            "extra": "raw=206660; brotli=63313; initial_gzip=71105"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "9aec5a7012c47e83ec23bb4763494b72a5e68bfc",
          "message": "perf(react-router): avoid redundant Link state prop allocations (#8311)\n\nLinks resolve one state-prop bag instead of separate active and inactive bags. Class names do not need temporary arrays. Unchanged styles retain their original references. Callback behavior and prop precedence remain unchanged.\n\nReact Link rendering benchmark, measured separately for this commit\nand its parent using exact production builds:\n- Workload: benchmarks/client-nav/scenarios/links/react/speed.bench.ts\n  (200 persistent Links, eight navigations per measured batch).\n- Apple M4, Node 24.20.0, Vitest 4.1.4, NODE_ENV=production.\n- 8 fresh parent processes and 8 fresh processes for this commit,\n  each with warmupIterations=50 and time=10000 ms;\n  counterbalanced run order.\n- Parent mean times (ms): 3.9412, 3.8998, 3.8950, 4.2674, 4.0423, 3.8793, 3.9043, 4.1120.\n- This commit mean times (ms): 3.8767, 3.8900, 4.5507, 4.0116, 3.8297, 3.8582, 3.8879, 4.0157.\n- Median run means: 3.9228 -> 3.8889 ms.\n- Incremental effect: 0.86% less time; throughput change +0.87%.\n- Largest within-run RME for this revision: 3.08%.\n- The small difference is not a reliable speedup claim; it is close to\n  process-to-process variation.\n\nIncremental minimal/full React gzip impact: -12/-7 bytes.\nBenchmark sources and commit implementation trees are unchanged.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-09-09T22:22:12+02:00",
          "tree_id": "978e90e1cdae511ec5673de1a90d8ad9519c6039",
          "url": "https://github.com/TanStack/router/commit/9aec5a7012c47e83ec23bb4763494b72a5e68bfc"
        },
        "date": 1788985542136,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85901,
            "unit": "bytes",
            "extra": "raw=268752; brotli=74737; initial_gzip=85764"
          },
          {
            "name": "react-router.full",
            "value": 89457,
            "unit": "bytes",
            "extra": "raw=280712; brotli=77964; initial_gzip=89318"
          },
          {
            "name": "solid-router.minimal",
            "value": 34064,
            "unit": "bytes",
            "extra": "raw=98910; brotli=30790; initial_gzip=33938"
          },
          {
            "name": "solid-router.full",
            "value": 39015,
            "unit": "bytes",
            "extra": "raw=113900; brotli=35228; initial_gzip=38888"
          },
          {
            "name": "vue-router.minimal",
            "value": 50795,
            "unit": "bytes",
            "extra": "raw=141965; brotli=45861; initial_gzip=50668"
          },
          {
            "name": "vue-router.full",
            "value": 56544,
            "unit": "bytes",
            "extra": "raw=160608; brotli=50878; initial_gzip=56417"
          },
          {
            "name": "react-start.minimal",
            "value": 99106,
            "unit": "bytes",
            "extra": "raw=312013; brotli=85897; initial_gzip=98965"
          },
          {
            "name": "react-start.query-integration",
            "value": 106616,
            "unit": "bytes",
            "extra": "raw=339147; brotli=92427; initial_gzip=106478"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99844,
            "unit": "bytes",
            "extra": "raw=313402; brotli=86619; initial_gzip=98989"
          },
          {
            "name": "react-start.full",
            "value": 102350,
            "unit": "bytes",
            "extra": "raw=321960; brotli=88662; initial_gzip=102211"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102486,
            "unit": "bytes",
            "extra": "raw=322570; brotli=88420; initial_gzip=102311"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102897,
            "unit": "bytes",
            "extra": "raw=323529; brotli=88819; initial_gzip=102729"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105879,
            "unit": "bytes",
            "extra": "raw=332901; brotli=91151; initial_gzip=105704"
          },
          {
            "name": "solid-start.minimal",
            "value": 47236,
            "unit": "bytes",
            "extra": "raw=141026; brotli=41993; initial_gzip=47111"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50384,
            "unit": "bytes",
            "extra": "raw=148666; brotli=44838; initial_gzip=47173"
          },
          {
            "name": "solid-start.full",
            "value": 52424,
            "unit": "bytes",
            "extra": "raw=156781; brotli=46580; initial_gzip=52295"
          },
          {
            "name": "vue-start.minimal",
            "value": 67334,
            "unit": "bytes",
            "extra": "raw=194066; brotli=59856; initial_gzip=67207"
          },
          {
            "name": "vue-start.full",
            "value": 71233,
            "unit": "bytes",
            "extra": "raw=206660; brotli=63313; initial_gzip=71105"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "f9836f16f0e25b0a8495f5e01e3f303b1cbc8725",
          "message": "perf(router-core): avoid empty query serializer allocations (#8313)\n\nConstruct URLSearchParams only when the first non-undefined input is serialized. Preserve inherited enumeration, getter/callback order, falsy values, empty custom output and native set collision semantics. Add failing-before empty-allocation cases and focused empty-query benchmark cases.\n\nAgainst d40fb30307, four balanced isolated-process pairs reduced client shared-param CPU 7.89% (95% CI -12.61% to -2.92%) and wall 7.36% (-12.77% to -1.61%). SSR shared-param CPU fell 15.65% (-18.07% to -13.15%) and wall 15.63% (-18.72% to -12.41%). Populated middleware search remained inconclusive: CPU -0.20% (-2.69% to +2.36%), wall +0.02% (-3.36% to +3.51%).\n\nReact Router minimal/full gzip +1/+7 bytes; deltas across all 18 fixtures range -3 to +7 bytes. Custom stringifySearch and middleware are still executed; no API or functionality removed.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-09-09T22:51:44+02:00",
          "tree_id": "7e30735538d41b6b0e9822ec238932828c74bfb9",
          "url": "https://github.com/TanStack/router/commit/f9836f16f0e25b0a8495f5e01e3f303b1cbc8725"
        },
        "date": 1788987307048,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85911,
            "unit": "bytes",
            "extra": "raw=268761; brotli=74851; initial_gzip=85769"
          },
          {
            "name": "react-router.full",
            "value": 89462,
            "unit": "bytes",
            "extra": "raw=280721; brotli=77933; initial_gzip=89321"
          },
          {
            "name": "solid-router.minimal",
            "value": 34066,
            "unit": "bytes",
            "extra": "raw=98919; brotli=30755; initial_gzip=33940"
          },
          {
            "name": "solid-router.full",
            "value": 39016,
            "unit": "bytes",
            "extra": "raw=113909; brotli=35127; initial_gzip=38890"
          },
          {
            "name": "vue-router.minimal",
            "value": 50799,
            "unit": "bytes",
            "extra": "raw=141974; brotli=45829; initial_gzip=50673"
          },
          {
            "name": "vue-router.full",
            "value": 56549,
            "unit": "bytes",
            "extra": "raw=160617; brotli=50942; initial_gzip=56420"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=312022; brotli=85891; initial_gzip=98969"
          },
          {
            "name": "react-start.query-integration",
            "value": 106619,
            "unit": "bytes",
            "extra": "raw=339156; brotli=92263; initial_gzip=106479"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99855,
            "unit": "bytes",
            "extra": "raw=313411; brotli=86579; initial_gzip=98992"
          },
          {
            "name": "react-start.full",
            "value": 102353,
            "unit": "bytes",
            "extra": "raw=321969; brotli=88674; initial_gzip=102215"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102491,
            "unit": "bytes",
            "extra": "raw=322579; brotli=88502; initial_gzip=102316"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102903,
            "unit": "bytes",
            "extra": "raw=323538; brotli=88748; initial_gzip=102735"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105886,
            "unit": "bytes",
            "extra": "raw=332910; brotli=91326; initial_gzip=105711"
          },
          {
            "name": "solid-start.minimal",
            "value": 47241,
            "unit": "bytes",
            "extra": "raw=141035; brotli=41947; initial_gzip=47113"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50390,
            "unit": "bytes",
            "extra": "raw=148675; brotli=44841; initial_gzip=47175"
          },
          {
            "name": "solid-start.full",
            "value": 52424,
            "unit": "bytes",
            "extra": "raw=156790; brotli=46517; initial_gzip=52297"
          },
          {
            "name": "vue-start.minimal",
            "value": 67335,
            "unit": "bytes",
            "extra": "raw=194075; brotli=59965; initial_gzip=67209"
          },
          {
            "name": "vue-start.full",
            "value": 71238,
            "unit": "bytes",
            "extra": "raw=206669; brotli=63283; initial_gzip=71109"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "9c1871ccc88bc1157186b8b460941a304ec740b8",
          "message": "fix: harden URL handling across Router and Start (#8308)\n\n* fix: harden URL handling across Router and Start\n\n* fix: preserve unload blockers after document navigation\n\n* perf: reduce document navigation guard size",
          "timestamp": "2026-09-09T23:03:49+02:00",
          "tree_id": "a69537049df0182e7b865d0d8c6c7fbe48163180",
          "url": "https://github.com/TanStack/router/commit/9c1871ccc88bc1157186b8b460941a304ec740b8"
        },
        "date": 1788988039635,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86116,
            "unit": "bytes",
            "extra": "raw=269031; brotli=75014; initial_gzip=85977"
          },
          {
            "name": "react-router.full",
            "value": 89673,
            "unit": "bytes",
            "extra": "raw=280992; brotli=78155; initial_gzip=89533"
          },
          {
            "name": "solid-router.minimal",
            "value": 34247,
            "unit": "bytes",
            "extra": "raw=99046; brotli=30991; initial_gzip=34119"
          },
          {
            "name": "solid-router.full",
            "value": 39200,
            "unit": "bytes",
            "extra": "raw=114036; brotli=35295; initial_gzip=39074"
          },
          {
            "name": "vue-router.minimal",
            "value": 51058,
            "unit": "bytes",
            "extra": "raw=142516; brotli=46073; initial_gzip=50931"
          },
          {
            "name": "vue-router.full",
            "value": 56804,
            "unit": "bytes",
            "extra": "raw=161162; brotli=51201; initial_gzip=56676"
          },
          {
            "name": "react-start.minimal",
            "value": 99340,
            "unit": "bytes",
            "extra": "raw=312293; brotli=86181; initial_gzip=99200"
          },
          {
            "name": "react-start.query-integration",
            "value": 106848,
            "unit": "bytes",
            "extra": "raw=339423; brotli=92630; initial_gzip=106710"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 100082,
            "unit": "bytes",
            "extra": "raw=313682; brotli=86783; initial_gzip=99221"
          },
          {
            "name": "react-start.full",
            "value": 102588,
            "unit": "bytes",
            "extra": "raw=322257; brotli=88837; initial_gzip=102448"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102656,
            "unit": "bytes",
            "extra": "raw=322822; brotli=88637; initial_gzip=102481"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103070,
            "unit": "bytes",
            "extra": "raw=323781; brotli=88950; initial_gzip=102902"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106035,
            "unit": "bytes",
            "extra": "raw=333153; brotli=91494; initial_gzip=105860"
          },
          {
            "name": "solid-start.minimal",
            "value": 47463,
            "unit": "bytes",
            "extra": "raw=141164; brotli=42180; initial_gzip=47335"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50600,
            "unit": "bytes",
            "extra": "raw=148802; brotli=45009; initial_gzip=47390"
          },
          {
            "name": "solid-start.full",
            "value": 52623,
            "unit": "bytes",
            "extra": "raw=156917; brotli=46728; initial_gzip=52493"
          },
          {
            "name": "vue-start.minimal",
            "value": 67600,
            "unit": "bytes",
            "extra": "raw=194614; brotli=60217; initial_gzip=67475"
          },
          {
            "name": "vue-start.full",
            "value": 71518,
            "unit": "bytes",
            "extra": "raw=207214; brotli=63575; initial_gzip=71389"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "edeb19979eae6a3c9e531de23287cee87069c4ac",
          "message": "ci: Version Packages (#8281)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-09T23:43:22+02:00",
          "tree_id": "64940ea45456fe295ab47b34754fe4e1b4e96a8c",
          "url": "https://github.com/TanStack/router/commit/edeb19979eae6a3c9e531de23287cee87069c4ac"
        },
        "date": 1788990399462,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86116,
            "unit": "bytes",
            "extra": "raw=269031; brotli=75014; initial_gzip=85977"
          },
          {
            "name": "react-router.full",
            "value": 89673,
            "unit": "bytes",
            "extra": "raw=280992; brotli=78155; initial_gzip=89533"
          },
          {
            "name": "solid-router.minimal",
            "value": 34247,
            "unit": "bytes",
            "extra": "raw=99046; brotli=30991; initial_gzip=34119"
          },
          {
            "name": "solid-router.full",
            "value": 39200,
            "unit": "bytes",
            "extra": "raw=114036; brotli=35295; initial_gzip=39074"
          },
          {
            "name": "vue-router.minimal",
            "value": 51058,
            "unit": "bytes",
            "extra": "raw=142516; brotli=46073; initial_gzip=50931"
          },
          {
            "name": "vue-router.full",
            "value": 56804,
            "unit": "bytes",
            "extra": "raw=161162; brotli=51201; initial_gzip=56676"
          },
          {
            "name": "react-start.minimal",
            "value": 99340,
            "unit": "bytes",
            "extra": "raw=312293; brotli=86181; initial_gzip=99200"
          },
          {
            "name": "react-start.query-integration",
            "value": 106848,
            "unit": "bytes",
            "extra": "raw=339423; brotli=92630; initial_gzip=106710"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 100082,
            "unit": "bytes",
            "extra": "raw=313682; brotli=86783; initial_gzip=99221"
          },
          {
            "name": "react-start.full",
            "value": 102588,
            "unit": "bytes",
            "extra": "raw=322257; brotli=88837; initial_gzip=102448"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102656,
            "unit": "bytes",
            "extra": "raw=322822; brotli=88637; initial_gzip=102481"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103070,
            "unit": "bytes",
            "extra": "raw=323781; brotli=88950; initial_gzip=102902"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106035,
            "unit": "bytes",
            "extra": "raw=333153; brotli=91494; initial_gzip=105860"
          },
          {
            "name": "solid-start.minimal",
            "value": 47463,
            "unit": "bytes",
            "extra": "raw=141164; brotli=42180; initial_gzip=47335"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50600,
            "unit": "bytes",
            "extra": "raw=148802; brotli=45009; initial_gzip=47390"
          },
          {
            "name": "solid-start.full",
            "value": 52623,
            "unit": "bytes",
            "extra": "raw=156917; brotli=46728; initial_gzip=52493"
          },
          {
            "name": "vue-start.minimal",
            "value": 67600,
            "unit": "bytes",
            "extra": "raw=194614; brotli=60217; initial_gzip=67475"
          },
          {
            "name": "vue-start.full",
            "value": 71518,
            "unit": "bytes",
            "extra": "raw=207214; brotli=63575; initial_gzip=71389"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "gerrardsarah@gmail.com",
            "name": "Sarah Gerrard",
            "username": "LadyBluenotes"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "76239a34b732ca19d1b16d42efb83824b1de1c69",
          "message": "fix(solid): avoid repeated hydration scans and script execution (#8270)\n\n* fix(solid): avoid repeated hydration scans and script execution\n\n* test: assert hydration boundary behavior\n\n* test(solid): cover script counts and local hydration lookups",
          "timestamp": "2026-09-09T19:02:21-07:00",
          "tree_id": "f97d9336eb13addd9d1a2b46c8923f716c20693e",
          "url": "https://github.com/TanStack/router/commit/76239a34b732ca19d1b16d42efb83824b1de1c69"
        },
        "date": 1789006416618,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86116,
            "unit": "bytes",
            "extra": "raw=269031; brotli=75014; initial_gzip=85977"
          },
          {
            "name": "react-router.full",
            "value": 89673,
            "unit": "bytes",
            "extra": "raw=280992; brotli=78155; initial_gzip=89533"
          },
          {
            "name": "solid-router.minimal",
            "value": 34247,
            "unit": "bytes",
            "extra": "raw=99046; brotli=30991; initial_gzip=34119"
          },
          {
            "name": "solid-router.full",
            "value": 39199,
            "unit": "bytes",
            "extra": "raw=114041; brotli=35322; initial_gzip=39075"
          },
          {
            "name": "vue-router.minimal",
            "value": 51058,
            "unit": "bytes",
            "extra": "raw=142516; brotli=46073; initial_gzip=50931"
          },
          {
            "name": "vue-router.full",
            "value": 56804,
            "unit": "bytes",
            "extra": "raw=161162; brotli=51201; initial_gzip=56676"
          },
          {
            "name": "react-start.minimal",
            "value": 99340,
            "unit": "bytes",
            "extra": "raw=312293; brotli=86181; initial_gzip=99200"
          },
          {
            "name": "react-start.query-integration",
            "value": 106848,
            "unit": "bytes",
            "extra": "raw=339423; brotli=92630; initial_gzip=106710"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 100082,
            "unit": "bytes",
            "extra": "raw=313682; brotli=86783; initial_gzip=99221"
          },
          {
            "name": "react-start.full",
            "value": 102588,
            "unit": "bytes",
            "extra": "raw=322257; brotli=88837; initial_gzip=102448"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102656,
            "unit": "bytes",
            "extra": "raw=322822; brotli=88637; initial_gzip=102481"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103070,
            "unit": "bytes",
            "extra": "raw=323781; brotli=88950; initial_gzip=102902"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106035,
            "unit": "bytes",
            "extra": "raw=333153; brotli=91494; initial_gzip=105860"
          },
          {
            "name": "solid-start.minimal",
            "value": 47465,
            "unit": "bytes",
            "extra": "raw=141169; brotli=42232; initial_gzip=47334"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50583,
            "unit": "bytes",
            "extra": "raw=148713; brotli=45046; initial_gzip=47392"
          },
          {
            "name": "solid-start.full",
            "value": 52622,
            "unit": "bytes",
            "extra": "raw=156922; brotli=46673; initial_gzip=52492"
          },
          {
            "name": "vue-start.minimal",
            "value": 67600,
            "unit": "bytes",
            "extra": "raw=194614; brotli=60217; initial_gzip=67475"
          },
          {
            "name": "vue-start.full",
            "value": 71518,
            "unit": "bytes",
            "extra": "raw=207214; brotli=63575; initial_gzip=71389"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "b1c92194397e57cecfab72de70e2dd8064a4f6d5",
          "message": "perf(solid-router): skip client setup for all server links (#8316)\n\n* perf(solid-router): skip client setup for all server links\n\n* test(solid-router): preserve caller props for internal SSR links\n\n* Merge branch 'main' into codex/solid-link-server-all [Self-Healing CI Rerun]\n\n---------\n\nCo-authored-by: nx-cloud[bot] <71083854+nx-cloud[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-10T07:55:02+02:00",
          "tree_id": "3f4079ef0c1dd54111eac1e6519f7ab481cf0ab2",
          "url": "https://github.com/TanStack/router/commit/b1c92194397e57cecfab72de70e2dd8064a4f6d5"
        },
        "date": 1789019899327,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86116,
            "unit": "bytes",
            "extra": "raw=269031; brotli=75014; initial_gzip=85977"
          },
          {
            "name": "react-router.full",
            "value": 89673,
            "unit": "bytes",
            "extra": "raw=280992; brotli=78155; initial_gzip=89533"
          },
          {
            "name": "solid-router.minimal",
            "value": 34257,
            "unit": "bytes",
            "extra": "raw=99069; brotli=31022; initial_gzip=34127"
          },
          {
            "name": "solid-router.full",
            "value": 39204,
            "unit": "bytes",
            "extra": "raw=114066; brotli=35326; initial_gzip=39076"
          },
          {
            "name": "vue-router.minimal",
            "value": 51058,
            "unit": "bytes",
            "extra": "raw=142516; brotli=46073; initial_gzip=50931"
          },
          {
            "name": "vue-router.full",
            "value": 56804,
            "unit": "bytes",
            "extra": "raw=161162; brotli=51201; initial_gzip=56676"
          },
          {
            "name": "react-start.minimal",
            "value": 99340,
            "unit": "bytes",
            "extra": "raw=312293; brotli=86181; initial_gzip=99200"
          },
          {
            "name": "react-start.query-integration",
            "value": 106848,
            "unit": "bytes",
            "extra": "raw=339423; brotli=92630; initial_gzip=106710"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 100082,
            "unit": "bytes",
            "extra": "raw=313682; brotli=86783; initial_gzip=99221"
          },
          {
            "name": "react-start.full",
            "value": 102588,
            "unit": "bytes",
            "extra": "raw=322257; brotli=88837; initial_gzip=102448"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102656,
            "unit": "bytes",
            "extra": "raw=322822; brotli=88637; initial_gzip=102481"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103070,
            "unit": "bytes",
            "extra": "raw=323781; brotli=88950; initial_gzip=102902"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106035,
            "unit": "bytes",
            "extra": "raw=333153; brotli=91494; initial_gzip=105860"
          },
          {
            "name": "solid-start.minimal",
            "value": 47458,
            "unit": "bytes",
            "extra": "raw=141191; brotli=42188; initial_gzip=47329"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50590,
            "unit": "bytes",
            "extra": "raw=148736; brotli=45073; initial_gzip=47402"
          },
          {
            "name": "solid-start.full",
            "value": 52620,
            "unit": "bytes",
            "extra": "raw=156941; brotli=46652; initial_gzip=52492"
          },
          {
            "name": "vue-start.minimal",
            "value": 67600,
            "unit": "bytes",
            "extra": "raw=194614; brotli=60217; initial_gzip=67475"
          },
          {
            "name": "vue-start.full",
            "value": 71518,
            "unit": "bytes",
            "extra": "raw=207214; brotli=63575; initial_gzip=71389"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "69c07c4bbfcb949035a69ad4ae9ca60600d9a386",
          "message": "test(router-core): cover search-derived context boundaries (#8334)\n\n* test(react-router): cover search-derived context boundaries\n\n* test(router-core): move search context boundary coverage to core",
          "timestamp": "2026-09-10T11:05:54+02:00",
          "tree_id": "b837d8033c72763564f5809c9cf3a2a0e11875bd",
          "url": "https://github.com/TanStack/router/commit/69c07c4bbfcb949035a69ad4ae9ca60600d9a386"
        },
        "date": 1789031354866,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86116,
            "unit": "bytes",
            "extra": "raw=269031; brotli=75014; initial_gzip=85977"
          },
          {
            "name": "react-router.full",
            "value": 89673,
            "unit": "bytes",
            "extra": "raw=280992; brotli=78155; initial_gzip=89533"
          },
          {
            "name": "solid-router.minimal",
            "value": 34257,
            "unit": "bytes",
            "extra": "raw=99069; brotli=31022; initial_gzip=34127"
          },
          {
            "name": "solid-router.full",
            "value": 39204,
            "unit": "bytes",
            "extra": "raw=114066; brotli=35326; initial_gzip=39076"
          },
          {
            "name": "vue-router.minimal",
            "value": 51058,
            "unit": "bytes",
            "extra": "raw=142516; brotli=46073; initial_gzip=50931"
          },
          {
            "name": "vue-router.full",
            "value": 56804,
            "unit": "bytes",
            "extra": "raw=161162; brotli=51201; initial_gzip=56676"
          },
          {
            "name": "react-start.minimal",
            "value": 99340,
            "unit": "bytes",
            "extra": "raw=312293; brotli=86181; initial_gzip=99200"
          },
          {
            "name": "react-start.query-integration",
            "value": 106848,
            "unit": "bytes",
            "extra": "raw=339423; brotli=92630; initial_gzip=106710"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 100082,
            "unit": "bytes",
            "extra": "raw=313682; brotli=86783; initial_gzip=99221"
          },
          {
            "name": "react-start.full",
            "value": 102588,
            "unit": "bytes",
            "extra": "raw=322257; brotli=88837; initial_gzip=102448"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102656,
            "unit": "bytes",
            "extra": "raw=322822; brotli=88637; initial_gzip=102481"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103070,
            "unit": "bytes",
            "extra": "raw=323781; brotli=88950; initial_gzip=102902"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106035,
            "unit": "bytes",
            "extra": "raw=333153; brotli=91494; initial_gzip=105860"
          },
          {
            "name": "solid-start.minimal",
            "value": 47458,
            "unit": "bytes",
            "extra": "raw=141191; brotli=42188; initial_gzip=47329"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50590,
            "unit": "bytes",
            "extra": "raw=148736; brotli=45073; initial_gzip=47402"
          },
          {
            "name": "solid-start.full",
            "value": 52620,
            "unit": "bytes",
            "extra": "raw=156941; brotli=46652; initial_gzip=52492"
          },
          {
            "name": "vue-start.minimal",
            "value": 67600,
            "unit": "bytes",
            "extra": "raw=194614; brotli=60217; initial_gzip=67475"
          },
          {
            "name": "vue-start.full",
            "value": 71518,
            "unit": "bytes",
            "extra": "raw=207214; brotli=63575; initial_gzip=71389"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "d914b085bb4bf29ec18a531201e377c10681b661",
          "message": "fix(start-server-core): correctly iterate response headers (#8340)\n\n* test(start-server-core): cover response header replacement\n\nCarry forward the five tests from #5537 and extend cookie and header-name coverage.\n\nCo-authored-by: Carlos González <carlos.rgn@gmail.com>\n\n* fix(start-server-core): correctly iterate response headers\n\n* fix(start-server-core): preserve live response headers\n\n---------\n\nCo-authored-by: Carlos González <carlos.rgn@gmail.com>",
          "timestamp": "2026-09-10T17:27:44+02:00",
          "tree_id": "501bea19a5ba1c6c25e4344f4ca001516b305a62",
          "url": "https://github.com/TanStack/router/commit/d914b085bb4bf29ec18a531201e377c10681b661"
        },
        "date": 1789054263321,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86116,
            "unit": "bytes",
            "extra": "raw=269031; brotli=75014; initial_gzip=85977"
          },
          {
            "name": "react-router.full",
            "value": 89673,
            "unit": "bytes",
            "extra": "raw=280992; brotli=78155; initial_gzip=89533"
          },
          {
            "name": "solid-router.minimal",
            "value": 34257,
            "unit": "bytes",
            "extra": "raw=99069; brotli=31022; initial_gzip=34127"
          },
          {
            "name": "solid-router.full",
            "value": 39204,
            "unit": "bytes",
            "extra": "raw=114066; brotli=35326; initial_gzip=39076"
          },
          {
            "name": "vue-router.minimal",
            "value": 51058,
            "unit": "bytes",
            "extra": "raw=142516; brotli=46073; initial_gzip=50931"
          },
          {
            "name": "vue-router.full",
            "value": 56804,
            "unit": "bytes",
            "extra": "raw=161162; brotli=51201; initial_gzip=56676"
          },
          {
            "name": "react-start.minimal",
            "value": 99340,
            "unit": "bytes",
            "extra": "raw=312293; brotli=86181; initial_gzip=99200"
          },
          {
            "name": "react-start.query-integration",
            "value": 106848,
            "unit": "bytes",
            "extra": "raw=339423; brotli=92630; initial_gzip=106710"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 100082,
            "unit": "bytes",
            "extra": "raw=313682; brotli=86783; initial_gzip=99221"
          },
          {
            "name": "react-start.full",
            "value": 102588,
            "unit": "bytes",
            "extra": "raw=322257; brotli=88837; initial_gzip=102448"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102656,
            "unit": "bytes",
            "extra": "raw=322822; brotli=88637; initial_gzip=102481"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103070,
            "unit": "bytes",
            "extra": "raw=323781; brotli=88950; initial_gzip=102902"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106035,
            "unit": "bytes",
            "extra": "raw=333153; brotli=91494; initial_gzip=105860"
          },
          {
            "name": "solid-start.minimal",
            "value": 47458,
            "unit": "bytes",
            "extra": "raw=141191; brotli=42188; initial_gzip=47329"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50590,
            "unit": "bytes",
            "extra": "raw=148736; brotli=45073; initial_gzip=47402"
          },
          {
            "name": "solid-start.full",
            "value": 52620,
            "unit": "bytes",
            "extra": "raw=156941; brotli=46652; initial_gzip=52492"
          },
          {
            "name": "vue-start.minimal",
            "value": 67600,
            "unit": "bytes",
            "extra": "raw=194614; brotli=60217; initial_gzip=67475"
          },
          {
            "name": "vue-start.full",
            "value": 71518,
            "unit": "bytes",
            "extra": "raw=207214; brotli=63575; initial_gzip=71389"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "0ba4e9f03b4eb3525f68c1c92f2584600b221313",
          "message": "fix(nx): cache benchmark checks and build measurements (#8343)\n\n* chore: update nx to 23.2.0\n\n* fix(nx): remove deprecated self dependencies from Playwright plugin\n\n* fix(nx): cache benchmark checks and build measurements",
          "timestamp": "2026-09-10T18:55:36+02:00",
          "tree_id": "027c16fec7ab54d6fc44d9caa69e192ce3848557",
          "url": "https://github.com/TanStack/router/commit/0ba4e9f03b4eb3525f68c1c92f2584600b221313"
        },
        "date": 1789059699172,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86116,
            "unit": "bytes",
            "extra": "raw=269031; brotli=75014; initial_gzip=85977"
          },
          {
            "name": "react-router.full",
            "value": 89673,
            "unit": "bytes",
            "extra": "raw=280992; brotli=78155; initial_gzip=89533"
          },
          {
            "name": "solid-router.minimal",
            "value": 34257,
            "unit": "bytes",
            "extra": "raw=99069; brotli=31022; initial_gzip=34127"
          },
          {
            "name": "solid-router.full",
            "value": 39204,
            "unit": "bytes",
            "extra": "raw=114066; brotli=35326; initial_gzip=39076"
          },
          {
            "name": "vue-router.minimal",
            "value": 51058,
            "unit": "bytes",
            "extra": "raw=142516; brotli=46073; initial_gzip=50931"
          },
          {
            "name": "vue-router.full",
            "value": 56804,
            "unit": "bytes",
            "extra": "raw=161162; brotli=51201; initial_gzip=56676"
          },
          {
            "name": "react-start.minimal",
            "value": 99340,
            "unit": "bytes",
            "extra": "raw=312293; brotli=86181; initial_gzip=99200"
          },
          {
            "name": "react-start.query-integration",
            "value": 106848,
            "unit": "bytes",
            "extra": "raw=339423; brotli=92630; initial_gzip=106710"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 100082,
            "unit": "bytes",
            "extra": "raw=313682; brotli=86783; initial_gzip=99221"
          },
          {
            "name": "react-start.full",
            "value": 102588,
            "unit": "bytes",
            "extra": "raw=322257; brotli=88837; initial_gzip=102448"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102656,
            "unit": "bytes",
            "extra": "raw=322822; brotli=88637; initial_gzip=102481"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103070,
            "unit": "bytes",
            "extra": "raw=323781; brotli=88950; initial_gzip=102902"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106035,
            "unit": "bytes",
            "extra": "raw=333153; brotli=91494; initial_gzip=105860"
          },
          {
            "name": "solid-start.minimal",
            "value": 47458,
            "unit": "bytes",
            "extra": "raw=141191; brotli=42188; initial_gzip=47329"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50590,
            "unit": "bytes",
            "extra": "raw=148736; brotli=45073; initial_gzip=47402"
          },
          {
            "name": "solid-start.full",
            "value": 52620,
            "unit": "bytes",
            "extra": "raw=156941; brotli=46652; initial_gzip=52492"
          },
          {
            "name": "vue-start.minimal",
            "value": 67600,
            "unit": "bytes",
            "extra": "raw=194614; brotli=60217; initial_gzip=67475"
          },
          {
            "name": "vue-start.full",
            "value": 71518,
            "unit": "bytes",
            "extra": "raw=207214; brotli=63575; initial_gzip=71389"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "git@crutchcorn.dev",
            "name": "Corbin Crutchley",
            "username": "crutchcorn"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "8c43c712523fc63dc3a814f3a19617e270ce8ed1",
          "message": "fix: upgrade TanStack Store to latest (#7824)\n\n* fix: upgrade TanStack Store to 0.11.x\n\n* fix: add isServer edgecase to Vue Router\n\n* Revert \"fix: add isServer edgecase to Vue Router\"\n\nThis reverts commit 18b52ab21580352ad1f7a5a553bb8bd72ca02637.\n\n* chore: remove useSelector in favor of upstream\n\n* fix: handle CatchNotFound memory leaks\n\n* fix(vue): migrate to use defineComponent properly\n\n* fix: accept SFCs for routes",
          "timestamp": "2026-09-10T19:41:24+02:00",
          "tree_id": "ce065528d6ca2e25f25e5c2a613549c13b6e41fa",
          "url": "https://github.com/TanStack/router/commit/8c43c712523fc63dc3a814f3a19617e270ce8ed1"
        },
        "date": 1789062296711,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85993,
            "unit": "bytes",
            "extra": "raw=268611; brotli=74966; initial_gzip=85858"
          },
          {
            "name": "react-router.full",
            "value": 89571,
            "unit": "bytes",
            "extra": "raw=280586; brotli=78074; initial_gzip=89429"
          },
          {
            "name": "solid-router.minimal",
            "value": 34257,
            "unit": "bytes",
            "extra": "raw=99069; brotli=31022; initial_gzip=34127"
          },
          {
            "name": "solid-router.full",
            "value": 39204,
            "unit": "bytes",
            "extra": "raw=114066; brotli=35326; initial_gzip=39076"
          },
          {
            "name": "vue-router.minimal",
            "value": 50776,
            "unit": "bytes",
            "extra": "raw=141634; brotli=45950; initial_gzip=50648"
          },
          {
            "name": "vue-router.full",
            "value": 56511,
            "unit": "bytes",
            "extra": "raw=160280; brotli=50988; initial_gzip=56385"
          },
          {
            "name": "react-start.minimal",
            "value": 99215,
            "unit": "bytes",
            "extra": "raw=311894; brotli=86121; initial_gzip=99075"
          },
          {
            "name": "react-start.query-integration",
            "value": 106741,
            "unit": "bytes",
            "extra": "raw=339030; brotli=92507; initial_gzip=106599"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99952,
            "unit": "bytes",
            "extra": "raw=313283; brotli=86764; initial_gzip=99093"
          },
          {
            "name": "react-start.full",
            "value": 102448,
            "unit": "bytes",
            "extra": "raw=321849; brotli=88794; initial_gzip=102311"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102529,
            "unit": "bytes",
            "extra": "raw=322410; brotli=88501; initial_gzip=102354"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102943,
            "unit": "bytes",
            "extra": "raw=323369; brotli=88973; initial_gzip=102775"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105897,
            "unit": "bytes",
            "extra": "raw=332737; brotli=91341; initial_gzip=105722"
          },
          {
            "name": "solid-start.minimal",
            "value": 47458,
            "unit": "bytes",
            "extra": "raw=141191; brotli=42188; initial_gzip=47329"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50590,
            "unit": "bytes",
            "extra": "raw=148736; brotli=45073; initial_gzip=47402"
          },
          {
            "name": "solid-start.full",
            "value": 52620,
            "unit": "bytes",
            "extra": "raw=156941; brotli=46652; initial_gzip=52492"
          },
          {
            "name": "vue-start.minimal",
            "value": 67307,
            "unit": "bytes",
            "extra": "raw=193730; brotli=59972; initial_gzip=67180"
          },
          {
            "name": "vue-start.full",
            "value": 71245,
            "unit": "bytes",
            "extra": "raw=206330; brotli=63297; initial_gzip=71117"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "6494e75362ff7ca4988ef41046498dea10cbc462",
          "message": "ci: Version Packages (#8330)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-10T20:11:56+02:00",
          "tree_id": "032152fbdc28b6275c0c2be52039a10340988fff",
          "url": "https://github.com/TanStack/router/commit/6494e75362ff7ca4988ef41046498dea10cbc462"
        },
        "date": 1789064086392,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85993,
            "unit": "bytes",
            "extra": "raw=268611; brotli=74966; initial_gzip=85858"
          },
          {
            "name": "react-router.full",
            "value": 89571,
            "unit": "bytes",
            "extra": "raw=280586; brotli=78074; initial_gzip=89429"
          },
          {
            "name": "solid-router.minimal",
            "value": 34257,
            "unit": "bytes",
            "extra": "raw=99069; brotli=31022; initial_gzip=34127"
          },
          {
            "name": "solid-router.full",
            "value": 39204,
            "unit": "bytes",
            "extra": "raw=114066; brotli=35326; initial_gzip=39076"
          },
          {
            "name": "vue-router.minimal",
            "value": 50776,
            "unit": "bytes",
            "extra": "raw=141634; brotli=45950; initial_gzip=50648"
          },
          {
            "name": "vue-router.full",
            "value": 56511,
            "unit": "bytes",
            "extra": "raw=160280; brotli=50988; initial_gzip=56385"
          },
          {
            "name": "react-start.minimal",
            "value": 99215,
            "unit": "bytes",
            "extra": "raw=311894; brotli=86121; initial_gzip=99075"
          },
          {
            "name": "react-start.query-integration",
            "value": 106741,
            "unit": "bytes",
            "extra": "raw=339030; brotli=92507; initial_gzip=106599"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99952,
            "unit": "bytes",
            "extra": "raw=313283; brotli=86764; initial_gzip=99093"
          },
          {
            "name": "react-start.full",
            "value": 102448,
            "unit": "bytes",
            "extra": "raw=321849; brotli=88794; initial_gzip=102311"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102529,
            "unit": "bytes",
            "extra": "raw=322410; brotli=88501; initial_gzip=102354"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102943,
            "unit": "bytes",
            "extra": "raw=323369; brotli=88973; initial_gzip=102775"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105897,
            "unit": "bytes",
            "extra": "raw=332737; brotli=91341; initial_gzip=105722"
          },
          {
            "name": "solid-start.minimal",
            "value": 47458,
            "unit": "bytes",
            "extra": "raw=141191; brotli=42188; initial_gzip=47329"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50590,
            "unit": "bytes",
            "extra": "raw=148736; brotli=45073; initial_gzip=47402"
          },
          {
            "name": "solid-start.full",
            "value": 52620,
            "unit": "bytes",
            "extra": "raw=156941; brotli=46652; initial_gzip=52492"
          },
          {
            "name": "vue-start.minimal",
            "value": 67307,
            "unit": "bytes",
            "extra": "raw=193730; brotli=59972; initial_gzip=67180"
          },
          {
            "name": "vue-start.full",
            "value": 71245,
            "unit": "bytes",
            "extra": "raw=206330; brotli=63297; initial_gzip=71117"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "9872d2ac39fc05f4ef6566c0b421f71ceb115244",
          "message": "perf(history): use lightweight history for server rendering (#8354)",
          "timestamp": "2026-09-11T11:45:21+02:00",
          "tree_id": "b040fdf37274b8055c1f815994d8324db53248f7",
          "url": "https://github.com/TanStack/router/commit/9872d2ac39fc05f4ef6566c0b421f71ceb115244"
        },
        "date": 1789120125202,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85993,
            "unit": "bytes",
            "extra": "raw=268611; brotli=74966; initial_gzip=85858"
          },
          {
            "name": "react-router.full",
            "value": 89571,
            "unit": "bytes",
            "extra": "raw=280586; brotli=78074; initial_gzip=89429"
          },
          {
            "name": "solid-router.minimal",
            "value": 34257,
            "unit": "bytes",
            "extra": "raw=99069; brotli=31022; initial_gzip=34127"
          },
          {
            "name": "solid-router.full",
            "value": 39204,
            "unit": "bytes",
            "extra": "raw=114066; brotli=35326; initial_gzip=39076"
          },
          {
            "name": "vue-router.minimal",
            "value": 50776,
            "unit": "bytes",
            "extra": "raw=141634; brotli=45950; initial_gzip=50648"
          },
          {
            "name": "vue-router.full",
            "value": 56511,
            "unit": "bytes",
            "extra": "raw=160280; brotli=50988; initial_gzip=56385"
          },
          {
            "name": "react-start.minimal",
            "value": 99215,
            "unit": "bytes",
            "extra": "raw=311894; brotli=86121; initial_gzip=99075"
          },
          {
            "name": "react-start.query-integration",
            "value": 106741,
            "unit": "bytes",
            "extra": "raw=339030; brotli=92507; initial_gzip=106599"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99952,
            "unit": "bytes",
            "extra": "raw=313283; brotli=86764; initial_gzip=99093"
          },
          {
            "name": "react-start.full",
            "value": 102448,
            "unit": "bytes",
            "extra": "raw=321849; brotli=88794; initial_gzip=102311"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102529,
            "unit": "bytes",
            "extra": "raw=322410; brotli=88501; initial_gzip=102354"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102943,
            "unit": "bytes",
            "extra": "raw=323369; brotli=88973; initial_gzip=102775"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105897,
            "unit": "bytes",
            "extra": "raw=332737; brotli=91341; initial_gzip=105722"
          },
          {
            "name": "solid-start.minimal",
            "value": 47458,
            "unit": "bytes",
            "extra": "raw=141191; brotli=42188; initial_gzip=47329"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50590,
            "unit": "bytes",
            "extra": "raw=148736; brotli=45073; initial_gzip=47402"
          },
          {
            "name": "solid-start.full",
            "value": 52620,
            "unit": "bytes",
            "extra": "raw=156941; brotli=46652; initial_gzip=52492"
          },
          {
            "name": "vue-start.minimal",
            "value": 67307,
            "unit": "bytes",
            "extra": "raw=193730; brotli=59972; initial_gzip=67180"
          },
          {
            "name": "vue-start.full",
            "value": 71245,
            "unit": "bytes",
            "extra": "raw=206330; brotli=63297; initial_gzip=71117"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "gerrardsarah@gmail.com",
            "name": "Sarah Gerrard",
            "username": "LadyBluenotes"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "f021f6d1c6dce6c9b54d70766f1d636d8fd9e184",
          "message": "perf(history): avoid temporary arrays in memory history (#8352)",
          "timestamp": "2026-09-11T07:51:30-07:00",
          "tree_id": "d0965d8d1c9a51ef45f406261ae50ab2ecabfd15",
          "url": "https://github.com/TanStack/router/commit/f021f6d1c6dce6c9b54d70766f1d636d8fd9e184"
        },
        "date": 1789138491879,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85993,
            "unit": "bytes",
            "extra": "raw=268611; brotli=74966; initial_gzip=85858"
          },
          {
            "name": "react-router.full",
            "value": 89571,
            "unit": "bytes",
            "extra": "raw=280586; brotli=78074; initial_gzip=89429"
          },
          {
            "name": "solid-router.minimal",
            "value": 34257,
            "unit": "bytes",
            "extra": "raw=99069; brotli=31022; initial_gzip=34127"
          },
          {
            "name": "solid-router.full",
            "value": 39204,
            "unit": "bytes",
            "extra": "raw=114066; brotli=35326; initial_gzip=39076"
          },
          {
            "name": "vue-router.minimal",
            "value": 50776,
            "unit": "bytes",
            "extra": "raw=141634; brotli=45950; initial_gzip=50648"
          },
          {
            "name": "vue-router.full",
            "value": 56511,
            "unit": "bytes",
            "extra": "raw=160280; brotli=50988; initial_gzip=56385"
          },
          {
            "name": "react-start.minimal",
            "value": 99215,
            "unit": "bytes",
            "extra": "raw=311894; brotli=86121; initial_gzip=99075"
          },
          {
            "name": "react-start.query-integration",
            "value": 106741,
            "unit": "bytes",
            "extra": "raw=339030; brotli=92507; initial_gzip=106599"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99952,
            "unit": "bytes",
            "extra": "raw=313283; brotli=86764; initial_gzip=99093"
          },
          {
            "name": "react-start.full",
            "value": 102448,
            "unit": "bytes",
            "extra": "raw=321849; brotli=88794; initial_gzip=102311"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102529,
            "unit": "bytes",
            "extra": "raw=322410; brotli=88501; initial_gzip=102354"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102943,
            "unit": "bytes",
            "extra": "raw=323369; brotli=88973; initial_gzip=102775"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105897,
            "unit": "bytes",
            "extra": "raw=332737; brotli=91341; initial_gzip=105722"
          },
          {
            "name": "solid-start.minimal",
            "value": 47458,
            "unit": "bytes",
            "extra": "raw=141191; brotli=42188; initial_gzip=47329"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50590,
            "unit": "bytes",
            "extra": "raw=148736; brotli=45073; initial_gzip=47402"
          },
          {
            "name": "solid-start.full",
            "value": 52620,
            "unit": "bytes",
            "extra": "raw=156941; brotli=46652; initial_gzip=52492"
          },
          {
            "name": "vue-start.minimal",
            "value": 67307,
            "unit": "bytes",
            "extra": "raw=193730; brotli=59972; initial_gzip=67180"
          },
          {
            "name": "vue-start.full",
            "value": 71245,
            "unit": "bytes",
            "extra": "raw=206330; brotli=63297; initial_gzip=71117"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "8fff7fa1f2e6f061916b0bf5e0ec486b2e732f94",
          "message": "fix(history): normalize memory history hrefs (#8359)",
          "timestamp": "2026-09-12T21:57:33+02:00",
          "tree_id": "d51ee947a3751da87566e72524920e72c3dd72b7",
          "url": "https://github.com/TanStack/router/commit/8fff7fa1f2e6f061916b0bf5e0ec486b2e732f94"
        },
        "date": 1789243231180,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85993,
            "unit": "bytes",
            "extra": "raw=268611; brotli=74966; initial_gzip=85858"
          },
          {
            "name": "react-router.full",
            "value": 89571,
            "unit": "bytes",
            "extra": "raw=280586; brotli=78074; initial_gzip=89429"
          },
          {
            "name": "solid-router.minimal",
            "value": 34257,
            "unit": "bytes",
            "extra": "raw=99069; brotli=31022; initial_gzip=34127"
          },
          {
            "name": "solid-router.full",
            "value": 39204,
            "unit": "bytes",
            "extra": "raw=114066; brotli=35326; initial_gzip=39076"
          },
          {
            "name": "vue-router.minimal",
            "value": 50776,
            "unit": "bytes",
            "extra": "raw=141634; brotli=45950; initial_gzip=50648"
          },
          {
            "name": "vue-router.full",
            "value": 56511,
            "unit": "bytes",
            "extra": "raw=160280; brotli=50988; initial_gzip=56385"
          },
          {
            "name": "react-start.minimal",
            "value": 99215,
            "unit": "bytes",
            "extra": "raw=311894; brotli=86121; initial_gzip=99075"
          },
          {
            "name": "react-start.query-integration",
            "value": 106741,
            "unit": "bytes",
            "extra": "raw=339030; brotli=92507; initial_gzip=106599"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99952,
            "unit": "bytes",
            "extra": "raw=313283; brotli=86764; initial_gzip=99093"
          },
          {
            "name": "react-start.full",
            "value": 102448,
            "unit": "bytes",
            "extra": "raw=321849; brotli=88794; initial_gzip=102311"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102529,
            "unit": "bytes",
            "extra": "raw=322410; brotli=88501; initial_gzip=102354"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102943,
            "unit": "bytes",
            "extra": "raw=323369; brotli=88973; initial_gzip=102775"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105897,
            "unit": "bytes",
            "extra": "raw=332737; brotli=91341; initial_gzip=105722"
          },
          {
            "name": "solid-start.minimal",
            "value": 47458,
            "unit": "bytes",
            "extra": "raw=141191; brotli=42188; initial_gzip=47329"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50590,
            "unit": "bytes",
            "extra": "raw=148736; brotli=45073; initial_gzip=47402"
          },
          {
            "name": "solid-start.full",
            "value": 52620,
            "unit": "bytes",
            "extra": "raw=156941; brotli=46652; initial_gzip=52492"
          },
          {
            "name": "vue-start.minimal",
            "value": 67307,
            "unit": "bytes",
            "extra": "raw=193730; brotli=59972; initial_gzip=67180"
          },
          {
            "name": "vue-start.full",
            "value": 71245,
            "unit": "bytes",
            "extra": "raw=206330; brotli=63297; initial_gzip=71117"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "gerrardsarah@gmail.com",
            "name": "Sarah Gerrard",
            "username": "LadyBluenotes"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "ae68535929043607d4ee9438f8ae401f3a064862",
          "message": "perf(history): avoid generating unused location keys (#8349)",
          "timestamp": "2026-09-12T13:19:37-07:00",
          "tree_id": "6176158f5599338b9bc157d2a514b801120d0371",
          "url": "https://github.com/TanStack/router/commit/ae68535929043607d4ee9438f8ae401f3a064862"
        },
        "date": 1789244535940,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85992,
            "unit": "bytes",
            "extra": "raw=268616; brotli=74954; initial_gzip=85854"
          },
          {
            "name": "react-router.full",
            "value": 89562,
            "unit": "bytes",
            "extra": "raw=280591; brotli=78012; initial_gzip=89423"
          },
          {
            "name": "solid-router.minimal",
            "value": 34251,
            "unit": "bytes",
            "extra": "raw=99074; brotli=30983; initial_gzip=34125"
          },
          {
            "name": "solid-router.full",
            "value": 39198,
            "unit": "bytes",
            "extra": "raw=114071; brotli=35275; initial_gzip=39072"
          },
          {
            "name": "vue-router.minimal",
            "value": 50769,
            "unit": "bytes",
            "extra": "raw=141639; brotli=45948; initial_gzip=50641"
          },
          {
            "name": "vue-router.full",
            "value": 56507,
            "unit": "bytes",
            "extra": "raw=160285; brotli=50982; initial_gzip=56379"
          },
          {
            "name": "react-start.minimal",
            "value": 99206,
            "unit": "bytes",
            "extra": "raw=311899; brotli=86056; initial_gzip=99068"
          },
          {
            "name": "react-start.query-integration",
            "value": 106733,
            "unit": "bytes",
            "extra": "raw=339035; brotli=92523; initial_gzip=106595"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99950,
            "unit": "bytes",
            "extra": "raw=313288; brotli=86763; initial_gzip=99090"
          },
          {
            "name": "react-start.full",
            "value": 102445,
            "unit": "bytes",
            "extra": "raw=321854; brotli=88799; initial_gzip=102306"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102524,
            "unit": "bytes",
            "extra": "raw=322412; brotli=88556; initial_gzip=102349"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102938,
            "unit": "bytes",
            "extra": "raw=323371; brotli=88884; initial_gzip=102770"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105892,
            "unit": "bytes",
            "extra": "raw=332739; brotli=91302; initial_gzip=105717"
          },
          {
            "name": "solid-start.minimal",
            "value": 47454,
            "unit": "bytes",
            "extra": "raw=141196; brotli=42169; initial_gzip=47327"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50594,
            "unit": "bytes",
            "extra": "raw=148741; brotli=45026; initial_gzip=47402"
          },
          {
            "name": "solid-start.full",
            "value": 52616,
            "unit": "bytes",
            "extra": "raw=156946; brotli=46621; initial_gzip=52489"
          },
          {
            "name": "vue-start.minimal",
            "value": 67305,
            "unit": "bytes",
            "extra": "raw=193735; brotli=59894; initial_gzip=67176"
          },
          {
            "name": "vue-start.full",
            "value": 71242,
            "unit": "bytes",
            "extra": "raw=206335; brotli=63258; initial_gzip=71113"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "bc57fa3f12450cf34c731450947c7c8f1ea05e58",
          "message": "fix(router-core): review follow-ups for Link stack (#8410)\n\n* chore(benchmarks): remove TSR_LINK_PERF opt-in flag\n\nThe router-core Link/path benchmarks and the react-link-performance\nproject are never part of the CodSpeed matrix or the client-nav/SSR\naggregate projects, so the env-var gate only added friction. Rely on\nstandard vitest name filtering (-t) to narrow runs instead.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* fix(router-core): treat 0 and false as provided _splat values\n\nSplat interpolation used a falsy check, so _splat: 0 was omitted like a\nmissing param while $id: 0 interpolated to '/0'. Only undefined, null,\nand '' now omit a splat segment, matching how other path params are\nstringified.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* test(router-core): use path-derived ids in original-param-names fixtures\n\nThe matcher only uses route ids as routesById keys and for the pathless\n'_' check, so unrelated ids worked but never occur in a real router.\nAlign the fixtures with the sibling test file's convention where each\nid mirrors its fullPath.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* perf(solid-router): shorten conditional Link class and style spreads\n\nSpread `cond && { value }` instead of `cond ? { value } : undefined`,\nmatching the neighbouring `active && STATIC_ACTIVE_ATTRIBUTES` spread.\nFalsy operands spread to nothing, so the emitted props are unchanged.\n\nMeasured with the bundle-size benchmark on solid-router.full:\ngzip 39205 -> 39198 (-7), raw -12, brotli -33.\n\nCovered by the existing `six-adults-open` changeset.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* test(router-core): drop the unused server axis from interpolatePath tests\n\nThe `interpolatePath (server: $server)` block never read its `server`\nargument since interpolation stopped taking a server flag, so it ran every\ncase twice under a misleading label. The remaining diff is re-indentation;\nreview with `git show -w`.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* test(router-core): interpolate paths through the production API in tests\n\n`interpolateTestPath` only survived as a compatibility layer from the\nsegment-reuse refactor: it emulated the removed\n`(path, params, decoder, usedParams, keys, metadata)` signature by parsing\nthe template, re-implementing the param-name loop and folding\n`hasMissingPathParams` into a metadata flag.\n\nCall the real functions instead. Tests now parse templates with\n`parseSegments(false, { fullPath }, 0)` exactly like `buildLocation` does\nfor templates without a processed route, pass the segments to\n`interpolatePath`, and read names and availability from `getParamNames`\nand `hasMissingPathParams`. The prepared-route tests compare route-owned\nsegments against that standalone parse directly, and the interpolation\nbench derives its reference values the same way.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n---------\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-09-13T13:55:08+02:00",
          "tree_id": "c67cba8dc16a9927b05323e3032af5e6a5d20295",
          "url": "https://github.com/TanStack/router/commit/bc57fa3f12450cf34c731450947c7c8f1ea05e58"
        },
        "date": 1789300727005,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86027,
            "unit": "bytes",
            "extra": "raw=268007; brotli=74968; initial_gzip=85890"
          },
          {
            "name": "react-router.full",
            "value": 89601,
            "unit": "bytes",
            "extra": "raw=280006; brotli=78085; initial_gzip=89461"
          },
          {
            "name": "solid-router.minimal",
            "value": 34236,
            "unit": "bytes",
            "extra": "raw=98262; brotli=30992; initial_gzip=34111"
          },
          {
            "name": "solid-router.full",
            "value": 39198,
            "unit": "bytes",
            "extra": "raw=113259; brotli=35337; initial_gzip=39074"
          },
          {
            "name": "vue-router.minimal",
            "value": 50707,
            "unit": "bytes",
            "extra": "raw=140397; brotli=45869; initial_gzip=50582"
          },
          {
            "name": "vue-router.full",
            "value": 56433,
            "unit": "bytes",
            "extra": "raw=159043; brotli=50911; initial_gzip=56307"
          },
          {
            "name": "react-start.minimal",
            "value": 99278,
            "unit": "bytes",
            "extra": "raw=311270; brotli=86095; initial_gzip=99140"
          },
          {
            "name": "react-start.query-integration",
            "value": 106799,
            "unit": "bytes",
            "extra": "raw=338402; brotli=92657; initial_gzip=106660"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 100021,
            "unit": "bytes",
            "extra": "raw=312659; brotli=86820; initial_gzip=99160"
          },
          {
            "name": "react-start.full",
            "value": 102505,
            "unit": "bytes",
            "extra": "raw=321281; brotli=88882; initial_gzip=102366"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102630,
            "unit": "bytes",
            "extra": "raw=321968; brotli=88645; initial_gzip=102455"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103048,
            "unit": "bytes",
            "extra": "raw=322944; brotli=88982; initial_gzip=102880"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105984,
            "unit": "bytes",
            "extra": "raw=332334; brotli=91457; initial_gzip=105809"
          },
          {
            "name": "solid-start.minimal",
            "value": 47492,
            "unit": "bytes",
            "extra": "raw=140384; brotli=42293; initial_gzip=47367"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50618,
            "unit": "bytes",
            "extra": "raw=147928; brotli=45070; initial_gzip=47428"
          },
          {
            "name": "solid-start.full",
            "value": 52665,
            "unit": "bytes",
            "extra": "raw=156139; brotli=46673; initial_gzip=52535"
          },
          {
            "name": "vue-start.minimal",
            "value": 67221,
            "unit": "bytes",
            "extra": "raw=192496; brotli=59994; initial_gzip=67095"
          },
          {
            "name": "vue-start.full",
            "value": 71187,
            "unit": "bytes",
            "extra": "raw=205096; brotli=63376; initial_gzip=71061"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "6954a370a76251cf933ede95562c968adc4e847b",
          "message": "ci: Version Packages (#8355)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-13T15:13:54+02:00",
          "tree_id": "59c5a14631a19afa18f15abecdcb03a2db254a8a",
          "url": "https://github.com/TanStack/router/commit/6954a370a76251cf933ede95562c968adc4e847b"
        },
        "date": 1789305433018,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86027,
            "unit": "bytes",
            "extra": "raw=268007; brotli=74968; initial_gzip=85890"
          },
          {
            "name": "react-router.full",
            "value": 89601,
            "unit": "bytes",
            "extra": "raw=280006; brotli=78085; initial_gzip=89461"
          },
          {
            "name": "solid-router.minimal",
            "value": 34236,
            "unit": "bytes",
            "extra": "raw=98262; brotli=30992; initial_gzip=34111"
          },
          {
            "name": "solid-router.full",
            "value": 39198,
            "unit": "bytes",
            "extra": "raw=113259; brotli=35337; initial_gzip=39074"
          },
          {
            "name": "vue-router.minimal",
            "value": 50707,
            "unit": "bytes",
            "extra": "raw=140397; brotli=45869; initial_gzip=50582"
          },
          {
            "name": "vue-router.full",
            "value": 56433,
            "unit": "bytes",
            "extra": "raw=159043; brotli=50911; initial_gzip=56307"
          },
          {
            "name": "react-start.minimal",
            "value": 99278,
            "unit": "bytes",
            "extra": "raw=311270; brotli=86095; initial_gzip=99140"
          },
          {
            "name": "react-start.query-integration",
            "value": 106799,
            "unit": "bytes",
            "extra": "raw=338402; brotli=92657; initial_gzip=106660"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 100021,
            "unit": "bytes",
            "extra": "raw=312659; brotli=86820; initial_gzip=99160"
          },
          {
            "name": "react-start.full",
            "value": 102505,
            "unit": "bytes",
            "extra": "raw=321281; brotli=88882; initial_gzip=102366"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102630,
            "unit": "bytes",
            "extra": "raw=321968; brotli=88645; initial_gzip=102455"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103048,
            "unit": "bytes",
            "extra": "raw=322944; brotli=88982; initial_gzip=102880"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105984,
            "unit": "bytes",
            "extra": "raw=332334; brotli=91457; initial_gzip=105809"
          },
          {
            "name": "solid-start.minimal",
            "value": 47492,
            "unit": "bytes",
            "extra": "raw=140384; brotli=42293; initial_gzip=47367"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50618,
            "unit": "bytes",
            "extra": "raw=147928; brotli=45070; initial_gzip=47428"
          },
          {
            "name": "solid-start.full",
            "value": 52665,
            "unit": "bytes",
            "extra": "raw=156139; brotli=46673; initial_gzip=52535"
          },
          {
            "name": "vue-start.minimal",
            "value": 67221,
            "unit": "bytes",
            "extra": "raw=192496; brotli=59994; initial_gzip=67095"
          },
          {
            "name": "vue-start.full",
            "value": 71187,
            "unit": "bytes",
            "extra": "raw=205096; brotli=63376; initial_gzip=71061"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "5facdbfe3decefa39d5ea3f668060f380a5bd0de",
          "message": "test: fix Nx sandbox violations in CI tasks (#8400)\n\n* test: declare remaining Nx sandbox inputs and outputs\n\n* test: declare the ESLint Start build configuration input\n\n* test: match generated route fixtures in Nx outputs\n\n* ci: apply automated fixes\n\n* test: keep mutable fixtures out of Nx cache replay\n\n* test: declare inputs found in the latest Nx sandbox audit\n\n---------\n\nCo-authored-by: autofix-ci[bot] <114827586+autofix-ci[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-14T10:54:23+02:00",
          "tree_id": "ee15e20a15f37ee6268a461afbe7c7fa4f157df4",
          "url": "https://github.com/TanStack/router/commit/5facdbfe3decefa39d5ea3f668060f380a5bd0de"
        },
        "date": 1789376242165,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86027,
            "unit": "bytes",
            "extra": "raw=268007; brotli=74968; initial_gzip=85890"
          },
          {
            "name": "react-router.full",
            "value": 89601,
            "unit": "bytes",
            "extra": "raw=280006; brotli=78085; initial_gzip=89461"
          },
          {
            "name": "solid-router.minimal",
            "value": 34236,
            "unit": "bytes",
            "extra": "raw=98262; brotli=30992; initial_gzip=34111"
          },
          {
            "name": "solid-router.full",
            "value": 39198,
            "unit": "bytes",
            "extra": "raw=113259; brotli=35337; initial_gzip=39074"
          },
          {
            "name": "vue-router.minimal",
            "value": 50707,
            "unit": "bytes",
            "extra": "raw=140397; brotli=45869; initial_gzip=50582"
          },
          {
            "name": "vue-router.full",
            "value": 56433,
            "unit": "bytes",
            "extra": "raw=159043; brotli=50911; initial_gzip=56307"
          },
          {
            "name": "react-start.minimal",
            "value": 99278,
            "unit": "bytes",
            "extra": "raw=311270; brotli=86095; initial_gzip=99140"
          },
          {
            "name": "react-start.query-integration",
            "value": 106799,
            "unit": "bytes",
            "extra": "raw=338402; brotli=92657; initial_gzip=106660"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 100021,
            "unit": "bytes",
            "extra": "raw=312659; brotli=86820; initial_gzip=99160"
          },
          {
            "name": "react-start.full",
            "value": 102505,
            "unit": "bytes",
            "extra": "raw=321281; brotli=88882; initial_gzip=102366"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102627,
            "unit": "bytes",
            "extra": "raw=321962; brotli=88648; initial_gzip=102453"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103048,
            "unit": "bytes",
            "extra": "raw=322938; brotli=88961; initial_gzip=102879"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105979,
            "unit": "bytes",
            "extra": "raw=332328; brotli=91422; initial_gzip=105805"
          },
          {
            "name": "solid-start.minimal",
            "value": 47492,
            "unit": "bytes",
            "extra": "raw=140384; brotli=42293; initial_gzip=47367"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50618,
            "unit": "bytes",
            "extra": "raw=147928; brotli=45070; initial_gzip=47428"
          },
          {
            "name": "solid-start.full",
            "value": 52665,
            "unit": "bytes",
            "extra": "raw=156139; brotli=46673; initial_gzip=52535"
          },
          {
            "name": "vue-start.minimal",
            "value": 67221,
            "unit": "bytes",
            "extra": "raw=192496; brotli=59994; initial_gzip=67095"
          },
          {
            "name": "vue-start.full",
            "value": 71187,
            "unit": "bytes",
            "extra": "raw=205096; brotli=63376; initial_gzip=71061"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "a768f66c2f51f9d947c2d84be8d0f758c94bcb8d",
          "message": "ci: Version Packages (#8413)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-14T11:40:25+02:00",
          "tree_id": "2c1ce20baaab3f29962c2d737fe3e999308f3f4c",
          "url": "https://github.com/TanStack/router/commit/a768f66c2f51f9d947c2d84be8d0f758c94bcb8d"
        },
        "date": 1789379173740,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86027,
            "unit": "bytes",
            "extra": "raw=268007; brotli=74968; initial_gzip=85890"
          },
          {
            "name": "react-router.full",
            "value": 89601,
            "unit": "bytes",
            "extra": "raw=280006; brotli=78085; initial_gzip=89461"
          },
          {
            "name": "solid-router.minimal",
            "value": 34236,
            "unit": "bytes",
            "extra": "raw=98262; brotli=30992; initial_gzip=34111"
          },
          {
            "name": "solid-router.full",
            "value": 39198,
            "unit": "bytes",
            "extra": "raw=113259; brotli=35337; initial_gzip=39074"
          },
          {
            "name": "vue-router.minimal",
            "value": 50707,
            "unit": "bytes",
            "extra": "raw=140397; brotli=45869; initial_gzip=50582"
          },
          {
            "name": "vue-router.full",
            "value": 56433,
            "unit": "bytes",
            "extra": "raw=159043; brotli=50911; initial_gzip=56307"
          },
          {
            "name": "react-start.minimal",
            "value": 99278,
            "unit": "bytes",
            "extra": "raw=311270; brotli=86095; initial_gzip=99140"
          },
          {
            "name": "react-start.query-integration",
            "value": 106799,
            "unit": "bytes",
            "extra": "raw=338402; brotli=92657; initial_gzip=106660"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 100021,
            "unit": "bytes",
            "extra": "raw=312659; brotli=86820; initial_gzip=99160"
          },
          {
            "name": "react-start.full",
            "value": 102505,
            "unit": "bytes",
            "extra": "raw=321281; brotli=88882; initial_gzip=102366"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102627,
            "unit": "bytes",
            "extra": "raw=321962; brotli=88648; initial_gzip=102453"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103048,
            "unit": "bytes",
            "extra": "raw=322938; brotli=88961; initial_gzip=102879"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105979,
            "unit": "bytes",
            "extra": "raw=332328; brotli=91422; initial_gzip=105805"
          },
          {
            "name": "solid-start.minimal",
            "value": 47492,
            "unit": "bytes",
            "extra": "raw=140384; brotli=42293; initial_gzip=47367"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50618,
            "unit": "bytes",
            "extra": "raw=147928; brotli=45070; initial_gzip=47428"
          },
          {
            "name": "solid-start.full",
            "value": 52665,
            "unit": "bytes",
            "extra": "raw=156139; brotli=46673; initial_gzip=52535"
          },
          {
            "name": "vue-start.minimal",
            "value": 67221,
            "unit": "bytes",
            "extra": "raw=192496; brotli=59994; initial_gzip=67095"
          },
          {
            "name": "vue-start.full",
            "value": 71187,
            "unit": "bytes",
            "extra": "raw=205096; brotli=63376; initial_gzip=71061"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "e561fa1d7118e3d29267cc3b6ce1130d6581f387",
          "message": "perf(router-core): pass deepEqual flags positionally (#8418)\n\n`deepEqual(a, b, partial?, explicitUndefined?)` replaces the options\nobject. The hot callers (Link option stabilization and active-state checks,\nmatchRoute) no longer allocate `{ partial }` / `{ ignoreUndefined: false }`\nper comparison, and the comparator reads two booleans instead of an options\nparameter that saw four object shapes. `explicitUndefined` (falsy default)\nreplaces `ignoreUndefined: false` and reuses the `activeOptions` vocabulary.\n\ndeepEqual is an internal helper; two-argument callers are unaffected.\n\nreact-router.minimal shrinks by 48 B gzip (129 raw) on top of the previous\ncommit; the Link stabilization micro-benchmark improves by ~10% and the\npaired Link component runner resolves three cases as faster.\n\n\n(cherry picked from commit d6f2c1ca55a4900b33868cfc115ac7120d68d26b)\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-09-14T20:42:14+02:00",
          "tree_id": "11023bb8f4b1d007e5e5ddafd5cfc84feede4d9d",
          "url": "https://github.com/TanStack/router/commit/e561fa1d7118e3d29267cc3b6ce1130d6581f387"
        },
        "date": 1789411677627,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85987,
            "unit": "bytes",
            "extra": "raw=267878; brotli=75010; initial_gzip=85848"
          },
          {
            "name": "react-router.full",
            "value": 89556,
            "unit": "bytes",
            "extra": "raw=279877; brotli=78180; initial_gzip=89415"
          },
          {
            "name": "solid-router.minimal",
            "value": 34225,
            "unit": "bytes",
            "extra": "raw=98163; brotli=30940; initial_gzip=34097"
          },
          {
            "name": "solid-router.full",
            "value": 39187,
            "unit": "bytes",
            "extra": "raw=113160; brotli=35297; initial_gzip=39060"
          },
          {
            "name": "vue-router.minimal",
            "value": 50669,
            "unit": "bytes",
            "extra": "raw=140298; brotli=45916; initial_gzip=50544"
          },
          {
            "name": "vue-router.full",
            "value": 56395,
            "unit": "bytes",
            "extra": "raw=158944; brotli=50881; initial_gzip=56270"
          },
          {
            "name": "react-start.minimal",
            "value": 99233,
            "unit": "bytes",
            "extra": "raw=311141; brotli=86053; initial_gzip=99095"
          },
          {
            "name": "react-start.query-integration",
            "value": 106758,
            "unit": "bytes",
            "extra": "raw=338273; brotli=92608; initial_gzip=106617"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99969,
            "unit": "bytes",
            "extra": "raw=312530; brotli=86653; initial_gzip=99115"
          },
          {
            "name": "react-start.full",
            "value": 102463,
            "unit": "bytes",
            "extra": "raw=321152; brotli=88896; initial_gzip=102324"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102606,
            "unit": "bytes",
            "extra": "raw=321835; brotli=88547; initial_gzip=102432"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103025,
            "unit": "bytes",
            "extra": "raw=322811; brotli=88969; initial_gzip=102856"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105951,
            "unit": "bytes",
            "extra": "raw=332201; brotli=91437; initial_gzip=105777"
          },
          {
            "name": "solid-start.minimal",
            "value": 47470,
            "unit": "bytes",
            "extra": "raw=140285; brotli=42240; initial_gzip=47341"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50596,
            "unit": "bytes",
            "extra": "raw=147829; brotli=45040; initial_gzip=47406"
          },
          {
            "name": "solid-start.full",
            "value": 52643,
            "unit": "bytes",
            "extra": "raw=156040; brotli=46723; initial_gzip=52513"
          },
          {
            "name": "vue-start.minimal",
            "value": 67181,
            "unit": "bytes",
            "extra": "raw=192397; brotli=59946; initial_gzip=67054"
          },
          {
            "name": "vue-start.full",
            "value": 71148,
            "unit": "bytes",
            "extra": "raw=204997; brotli=63212; initial_gzip=71022"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "8e164d28f9e9eb1a7301109230d7ece9817492a8",
          "message": "refactor(react-router): drop the useLinkProps pass-through wrapper (#8420)\n\n`useLinkPropsFor` existed only to keep the `host` argument off the public\n`useLinkProps` signature. Fold it into `useLinkProps` behind an `@internal`\noverload; `stripInternal` removes that overload from the published\ndeclarations, so the public signature stays `(options, forwardedRef?)`.\nreact-router.full shrinks by 24 B gzip.\n\n\n(cherry picked from commit 918d3050850815abc8ae49518befda61cb29bf7b)\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-09-14T23:30:50+02:00",
          "tree_id": "46ba0dd7c9d8692e5045a3a0ab9db95492436a63",
          "url": "https://github.com/TanStack/router/commit/8e164d28f9e9eb1a7301109230d7ece9817492a8"
        },
        "date": 1789421599113,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85987,
            "unit": "bytes",
            "extra": "raw=267878; brotli=75010; initial_gzip=85848"
          },
          {
            "name": "react-router.full",
            "value": 89549,
            "unit": "bytes",
            "extra": "raw=279846; brotli=78052; initial_gzip=89409"
          },
          {
            "name": "solid-router.minimal",
            "value": 34225,
            "unit": "bytes",
            "extra": "raw=98163; brotli=30940; initial_gzip=34097"
          },
          {
            "name": "solid-router.full",
            "value": 39187,
            "unit": "bytes",
            "extra": "raw=113160; brotli=35297; initial_gzip=39060"
          },
          {
            "name": "vue-router.minimal",
            "value": 50669,
            "unit": "bytes",
            "extra": "raw=140298; brotli=45916; initial_gzip=50544"
          },
          {
            "name": "vue-router.full",
            "value": 56395,
            "unit": "bytes",
            "extra": "raw=158944; brotli=50881; initial_gzip=56270"
          },
          {
            "name": "react-start.minimal",
            "value": 99233,
            "unit": "bytes",
            "extra": "raw=311141; brotli=86053; initial_gzip=99095"
          },
          {
            "name": "react-start.query-integration",
            "value": 106758,
            "unit": "bytes",
            "extra": "raw=338273; brotli=92608; initial_gzip=106617"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99969,
            "unit": "bytes",
            "extra": "raw=312530; brotli=86653; initial_gzip=99115"
          },
          {
            "name": "react-start.full",
            "value": 102460,
            "unit": "bytes",
            "extra": "raw=321116; brotli=88842; initial_gzip=102323"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102606,
            "unit": "bytes",
            "extra": "raw=321835; brotli=88547; initial_gzip=102432"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103025,
            "unit": "bytes",
            "extra": "raw=322811; brotli=88969; initial_gzip=102856"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105941,
            "unit": "bytes",
            "extra": "raw=332162; brotli=91315; initial_gzip=105767"
          },
          {
            "name": "solid-start.minimal",
            "value": 47470,
            "unit": "bytes",
            "extra": "raw=140285; brotli=42240; initial_gzip=47341"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50596,
            "unit": "bytes",
            "extra": "raw=147829; brotli=45040; initial_gzip=47406"
          },
          {
            "name": "solid-start.full",
            "value": 52643,
            "unit": "bytes",
            "extra": "raw=156040; brotli=46723; initial_gzip=52513"
          },
          {
            "name": "vue-start.minimal",
            "value": 67181,
            "unit": "bytes",
            "extra": "raw=192397; brotli=59946; initial_gzip=67054"
          },
          {
            "name": "vue-start.full",
            "value": 71148,
            "unit": "bytes",
            "extra": "raw=204997; brotli=63212; initial_gzip=71022"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "856cfcd05a53a12cde9d2c6c0dc3935c86671f69",
          "message": "agents (#8258)\n\n* agents\n\n* update\n\n* docs: require upstream fixes for dependency issues",
          "timestamp": "2026-09-15T22:36:13+02:00",
          "tree_id": "ef0b9fbf879471e3c4fb1f388aee1fef213559c0",
          "url": "https://github.com/TanStack/router/commit/856cfcd05a53a12cde9d2c6c0dc3935c86671f69"
        },
        "date": 1789504743078,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85987,
            "unit": "bytes",
            "extra": "raw=267878; brotli=75010; initial_gzip=85848"
          },
          {
            "name": "react-router.full",
            "value": 89549,
            "unit": "bytes",
            "extra": "raw=279846; brotli=78052; initial_gzip=89409"
          },
          {
            "name": "solid-router.minimal",
            "value": 34225,
            "unit": "bytes",
            "extra": "raw=98163; brotli=30940; initial_gzip=34097"
          },
          {
            "name": "solid-router.full",
            "value": 39187,
            "unit": "bytes",
            "extra": "raw=113160; brotli=35297; initial_gzip=39060"
          },
          {
            "name": "vue-router.minimal",
            "value": 50669,
            "unit": "bytes",
            "extra": "raw=140298; brotli=45916; initial_gzip=50544"
          },
          {
            "name": "vue-router.full",
            "value": 56395,
            "unit": "bytes",
            "extra": "raw=158944; brotli=50881; initial_gzip=56270"
          },
          {
            "name": "react-start.minimal",
            "value": 99233,
            "unit": "bytes",
            "extra": "raw=311141; brotli=86053; initial_gzip=99095"
          },
          {
            "name": "react-start.query-integration",
            "value": 106758,
            "unit": "bytes",
            "extra": "raw=338273; brotli=92608; initial_gzip=106617"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99969,
            "unit": "bytes",
            "extra": "raw=312530; brotli=86653; initial_gzip=99115"
          },
          {
            "name": "react-start.full",
            "value": 102460,
            "unit": "bytes",
            "extra": "raw=321116; brotli=88842; initial_gzip=102323"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102606,
            "unit": "bytes",
            "extra": "raw=321835; brotli=88547; initial_gzip=102432"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103025,
            "unit": "bytes",
            "extra": "raw=322811; brotli=88969; initial_gzip=102856"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105941,
            "unit": "bytes",
            "extra": "raw=332162; brotli=91315; initial_gzip=105767"
          },
          {
            "name": "solid-start.minimal",
            "value": 47470,
            "unit": "bytes",
            "extra": "raw=140285; brotli=42240; initial_gzip=47341"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50596,
            "unit": "bytes",
            "extra": "raw=147829; brotli=45040; initial_gzip=47406"
          },
          {
            "name": "solid-start.full",
            "value": 52643,
            "unit": "bytes",
            "extra": "raw=156040; brotli=46723; initial_gzip=52513"
          },
          {
            "name": "vue-start.minimal",
            "value": 67181,
            "unit": "bytes",
            "extra": "raw=192397; brotli=59946; initial_gzip=67054"
          },
          {
            "name": "vue-start.full",
            "value": 71148,
            "unit": "bytes",
            "extra": "raw=204997; brotli=63212; initial_gzip=71022"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "83895f127216fc7e5437b3d1190bc4f62521a0d4",
          "message": "test(router-core): add a Link-like buildLocation benchmark (#8423)\n\nMirrors what useLinkProps does on every location publication: 32 links, each\nwith a stable dest object, pointing _fromLocation at a fresh location and\ncalling router.buildLocation inside their selector. Covers the static-cache\nhit, search updaters (with and without middleware), relative destinations,\ninherited params and masks. Baseline (Node 24.8, hz, mean of two runs):\n\n  static cache hit         1,928,000   search updater   41,600\n  + retainSearchParams        30,850   relative         29,800\n  params: true                35,050   masked           20,500\n\n\n(cherry picked from commit d4787b65e25e0817f747fc3c6dc0209889ffe174)\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-09-15T22:48:37+02:00",
          "tree_id": "45b72acf8dac71c978c1ad100a66da6912ffd4c0",
          "url": "https://github.com/TanStack/router/commit/83895f127216fc7e5437b3d1190bc4f62521a0d4"
        },
        "date": 1789505519433,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85987,
            "unit": "bytes",
            "extra": "raw=267878; brotli=75010; initial_gzip=85848"
          },
          {
            "name": "react-router.full",
            "value": 89549,
            "unit": "bytes",
            "extra": "raw=279846; brotli=78052; initial_gzip=89409"
          },
          {
            "name": "solid-router.minimal",
            "value": 34225,
            "unit": "bytes",
            "extra": "raw=98163; brotli=30940; initial_gzip=34097"
          },
          {
            "name": "solid-router.full",
            "value": 39187,
            "unit": "bytes",
            "extra": "raw=113160; brotli=35297; initial_gzip=39060"
          },
          {
            "name": "vue-router.minimal",
            "value": 50669,
            "unit": "bytes",
            "extra": "raw=140298; brotli=45916; initial_gzip=50544"
          },
          {
            "name": "vue-router.full",
            "value": 56395,
            "unit": "bytes",
            "extra": "raw=158944; brotli=50881; initial_gzip=56270"
          },
          {
            "name": "react-start.minimal",
            "value": 99233,
            "unit": "bytes",
            "extra": "raw=311141; brotli=86053; initial_gzip=99095"
          },
          {
            "name": "react-start.query-integration",
            "value": 106758,
            "unit": "bytes",
            "extra": "raw=338273; brotli=92608; initial_gzip=106617"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99969,
            "unit": "bytes",
            "extra": "raw=312530; brotli=86653; initial_gzip=99115"
          },
          {
            "name": "react-start.full",
            "value": 102460,
            "unit": "bytes",
            "extra": "raw=321116; brotli=88842; initial_gzip=102323"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102606,
            "unit": "bytes",
            "extra": "raw=321835; brotli=88547; initial_gzip=102432"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103025,
            "unit": "bytes",
            "extra": "raw=322811; brotli=88969; initial_gzip=102856"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105941,
            "unit": "bytes",
            "extra": "raw=332162; brotli=91315; initial_gzip=105767"
          },
          {
            "name": "solid-start.minimal",
            "value": 47470,
            "unit": "bytes",
            "extra": "raw=140285; brotli=42240; initial_gzip=47341"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50596,
            "unit": "bytes",
            "extra": "raw=147829; brotli=45040; initial_gzip=47406"
          },
          {
            "name": "solid-start.full",
            "value": 52643,
            "unit": "bytes",
            "extra": "raw=156040; brotli=46723; initial_gzip=52513"
          },
          {
            "name": "vue-start.minimal",
            "value": 67181,
            "unit": "bytes",
            "extra": "raw=192397; brotli=59946; initial_gzip=67054"
          },
          {
            "name": "vue-start.full",
            "value": 71148,
            "unit": "bytes",
            "extra": "raw=204997; brotli=63212; initial_gzip=71022"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "a0b2ad99aee64af08d16b0e4ff26b3ba42a99f0a",
          "message": "perf(router-core): parse the location once in update and build rewrites without arrays (#8422)\n\n* perf(router-core): parse the location once in update and build rewrites without arrays\n\n- update(): compute the basepath/rewrite before the single updateLatestLocation\n  call; the first update always saw basepathWasUnset, so every router\n  construction parsed the location twice and re-published to a store created\n  from the same location.\n- invalidate(): fill the id set in one pass instead of spread/flat/filter/map.\n- rewriteBasepath(basepath, caseSensitive?) takes positional arguments (it is\n  internal) and the output rewrite uses cleanPath on a template string instead\n  of joinPaths' array/filter/join.\n- parseLocation(): inline the single-use fullPath local.\n\nreact-router.minimal 86019 -> 85989 gzip, react-router.full 89605 -> 89561 gzip.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n(cherry picked from commit 64978a1c8a8b5926c53797edcb528159c70ab093)\n\n* perf(router-core): parse the location once in update and build rewrites without arrays [Self-Healing CI Rerun]\n\n* test(router-core): cover basepath rewrite composition and updates\n\n* perf(router-core): specialize internal basepath rewrites\n\n* fix(router-core): key server route caches by case sensitivity\n\n---------\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\nCo-authored-by: nx-cloud[bot] <71083854+nx-cloud[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-15T23:57:16+02:00",
          "tree_id": "59c85d66e92415f0097d75de837fb62abf5af60d",
          "url": "https://github.com/TanStack/router/commit/a0b2ad99aee64af08d16b0e4ff26b3ba42a99f0a"
        },
        "date": 1789509631038,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85916,
            "unit": "bytes",
            "extra": "raw=267625; brotli=74949; initial_gzip=85777"
          },
          {
            "name": "react-router.full",
            "value": 89472,
            "unit": "bytes",
            "extra": "raw=279596; brotli=78044; initial_gzip=89336"
          },
          {
            "name": "solid-router.minimal",
            "value": 34163,
            "unit": "bytes",
            "extra": "raw=97913; brotli=30884; initial_gzip=34034"
          },
          {
            "name": "solid-router.full",
            "value": 39137,
            "unit": "bytes",
            "extra": "raw=112910; brotli=35299; initial_gzip=39012"
          },
          {
            "name": "vue-router.minimal",
            "value": 50606,
            "unit": "bytes",
            "extra": "raw=140048; brotli=45861; initial_gzip=50479"
          },
          {
            "name": "vue-router.full",
            "value": 56306,
            "unit": "bytes",
            "extra": "raw=158694; brotli=50867; initial_gzip=56176"
          },
          {
            "name": "react-start.minimal",
            "value": 99160,
            "unit": "bytes",
            "extra": "raw=310901; brotli=86000; initial_gzip=99018"
          },
          {
            "name": "react-start.query-integration",
            "value": 106655,
            "unit": "bytes",
            "extra": "raw=338034; brotli=92510; initial_gzip=106516"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99900,
            "unit": "bytes",
            "extra": "raw=312290; brotli=86656; initial_gzip=99039"
          },
          {
            "name": "react-start.full",
            "value": 102386,
            "unit": "bytes",
            "extra": "raw=320858; brotli=88804; initial_gzip=102246"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102561,
            "unit": "bytes",
            "extra": "raw=321659; brotli=88589; initial_gzip=102387"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102980,
            "unit": "bytes",
            "extra": "raw=322635; brotli=88924; initial_gzip=102811"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105882,
            "unit": "bytes",
            "extra": "raw=331986; brotli=91362; initial_gzip=105708"
          },
          {
            "name": "solid-start.minimal",
            "value": 47397,
            "unit": "bytes",
            "extra": "raw=140035; brotli=42198; initial_gzip=47268"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50525,
            "unit": "bytes",
            "extra": "raw=147579; brotli=44972; initial_gzip=47333"
          },
          {
            "name": "solid-start.full",
            "value": 52573,
            "unit": "bytes",
            "extra": "raw=155790; brotli=46651; initial_gzip=52443"
          },
          {
            "name": "vue-start.minimal",
            "value": 67097,
            "unit": "bytes",
            "extra": "raw=192147; brotli=59840; initial_gzip=66969"
          },
          {
            "name": "vue-start.full",
            "value": 71073,
            "unit": "bytes",
            "extra": "raw=204747; brotli=63221; initial_gzip=70945"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "1ca361ba52a627d2f76ab33323bd83d1d0aa65a3",
          "message": "refactor(router-core): parse masked locations without mutating shared state (#8421)\n\n* refactor(router-core): parse masked locations without mutating shared state\n\n`parseLocation` built the presented location of a masked entry by parsing\nthe stored `__tempLocation` and then patching and `delete`-ing keys on the\nresulting `state`, which `replaceEqualDeep` may have shared with the\nprevious location, before spreading the result once more. The inner parser\nnow takes the state to use, so the masked branch passes the intended state\nup front and assigns `maskedLocation` on the fresh object.\n\nThe slow parsing path only runs the input rewrite when one is configured,\nand `resolvePathWithBase` is inlined into its two callers.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n(cherry picked from commit cc6159628cd22faf9c16e6e432cb35093b2826a8)\n\n* refactor(router-core): remove redundant input rewrite guard\n\n---------\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-09-16T00:42:50+02:00",
          "tree_id": "6de34a3bc0e0b6c1f182b001a714e785f12387f4",
          "url": "https://github.com/TanStack/router/commit/1ca361ba52a627d2f76ab33323bd83d1d0aa65a3"
        },
        "date": 1789512561523,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85872,
            "unit": "bytes",
            "extra": "raw=267514; brotli=74941; initial_gzip=85736"
          },
          {
            "name": "react-router.full",
            "value": 89436,
            "unit": "bytes",
            "extra": "raw=279485; brotli=78010; initial_gzip=89296"
          },
          {
            "name": "solid-router.minimal",
            "value": 34129,
            "unit": "bytes",
            "extra": "raw=97802; brotli=30848; initial_gzip=34001"
          },
          {
            "name": "solid-router.full",
            "value": 39102,
            "unit": "bytes",
            "extra": "raw=112799; brotli=35241; initial_gzip=38973"
          },
          {
            "name": "vue-router.minimal",
            "value": 50568,
            "unit": "bytes",
            "extra": "raw=139937; brotli=45796; initial_gzip=50442"
          },
          {
            "name": "vue-router.full",
            "value": 56268,
            "unit": "bytes",
            "extra": "raw=158583; brotli=50838; initial_gzip=56141"
          },
          {
            "name": "react-start.minimal",
            "value": 99116,
            "unit": "bytes",
            "extra": "raw=310790; brotli=85981; initial_gzip=98978"
          },
          {
            "name": "react-start.query-integration",
            "value": 106616,
            "unit": "bytes",
            "extra": "raw=337923; brotli=92466; initial_gzip=106477"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99856,
            "unit": "bytes",
            "extra": "raw=312179; brotli=86684; initial_gzip=98999"
          },
          {
            "name": "react-start.full",
            "value": 102350,
            "unit": "bytes",
            "extra": "raw=320747; brotli=88701; initial_gzip=102211"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102507,
            "unit": "bytes",
            "extra": "raw=321640; brotli=88561; initial_gzip=102333"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102928,
            "unit": "bytes",
            "extra": "raw=322616; brotli=88914; initial_gzip=102759"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105807,
            "unit": "bytes",
            "extra": "raw=331967; brotli=91331; initial_gzip=105633"
          },
          {
            "name": "solid-start.minimal",
            "value": 47378,
            "unit": "bytes",
            "extra": "raw=139922; brotli=42226; initial_gzip=47250"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50489,
            "unit": "bytes",
            "extra": "raw=147466; brotli=45023; initial_gzip=47299"
          },
          {
            "name": "solid-start.full",
            "value": 52532,
            "unit": "bytes",
            "extra": "raw=155679; brotli=46588; initial_gzip=52401"
          },
          {
            "name": "vue-start.minimal",
            "value": 67062,
            "unit": "bytes",
            "extra": "raw=192036; brotli=59798; initial_gzip=66935"
          },
          {
            "name": "vue-start.full",
            "value": 71034,
            "unit": "bytes",
            "extra": "raw=204636; brotli=63089; initial_gzip=70908"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "cbbfbe37ab1dbe328c343cb437c5660769cc9f26",
          "message": "optimize streaming (#8204)",
          "timestamp": "2026-09-16T22:38:25+02:00",
          "tree_id": "1f1022e8388bcfde6b90f4d4785454256fea30c6",
          "url": "https://github.com/TanStack/router/commit/cbbfbe37ab1dbe328c343cb437c5660769cc9f26"
        },
        "date": 1789591290577,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85872,
            "unit": "bytes",
            "extra": "raw=267514; brotli=74941; initial_gzip=85736"
          },
          {
            "name": "react-router.full",
            "value": 89532,
            "unit": "bytes",
            "extra": "raw=279683; brotli=78093; initial_gzip=89391"
          },
          {
            "name": "solid-router.minimal",
            "value": 34260,
            "unit": "bytes",
            "extra": "raw=98185; brotli=31029; initial_gzip=34132"
          },
          {
            "name": "solid-router.full",
            "value": 39272,
            "unit": "bytes",
            "extra": "raw=113298; brotli=35450; initial_gzip=39146"
          },
          {
            "name": "vue-router.minimal",
            "value": 50568,
            "unit": "bytes",
            "extra": "raw=139937; brotli=45796; initial_gzip=50442"
          },
          {
            "name": "vue-router.full",
            "value": 56302,
            "unit": "bytes",
            "extra": "raw=158681; brotli=50852; initial_gzip=56175"
          },
          {
            "name": "react-start.minimal",
            "value": 98429,
            "unit": "bytes",
            "extra": "raw=307776; brotli=85400; initial_gzip=98289"
          },
          {
            "name": "react-start.query-integration",
            "value": 106025,
            "unit": "bytes",
            "extra": "raw=335023; brotli=91965; initial_gzip=105884"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99170,
            "unit": "bytes",
            "extra": "raw=309166; brotli=86125; initial_gzip=98311"
          },
          {
            "name": "react-start.full",
            "value": 101668,
            "unit": "bytes",
            "extra": "raw=317699; brotli=88226; initial_gzip=101526"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 101999,
            "unit": "bytes",
            "extra": "raw=318866; brotli=88026; initial_gzip=101825"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102414,
            "unit": "bytes",
            "extra": "raw=319842; brotli=88433; initial_gzip=102245"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105317,
            "unit": "bytes",
            "extra": "raw=329195; brotli=90853; initial_gzip=105143"
          },
          {
            "name": "solid-start.minimal",
            "value": 46779,
            "unit": "bytes",
            "extra": "raw=137241; brotli=41715; initial_gzip=46651"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49921,
            "unit": "bytes",
            "extra": "raw=144785; brotli=44539; initial_gzip=46731"
          },
          {
            "name": "solid-start.full",
            "value": 52060,
            "unit": "bytes",
            "extra": "raw=152954; brotli=46165; initial_gzip=51931"
          },
          {
            "name": "vue-start.minimal",
            "value": 66399,
            "unit": "bytes",
            "extra": "raw=188903; brotli=59293; initial_gzip=66273"
          },
          {
            "name": "vue-start.full",
            "value": 70358,
            "unit": "bytes",
            "extra": "raw=201507; brotli=62540; initial_gzip=70231"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "ce10dcd4d9d3d23738744e453205aad5c6dbd716",
          "message": "perf(router-core): reduce replaceEqualDeep allocations (#8411)\n\n* perf(router-core): reuse key buffers in replaceEqualDeep\n\n* perf(router-core): reuse unchanged incoming objects\n\n* perf(router-core): reuse existing search objects",
          "timestamp": "2026-09-16T23:12:37+02:00",
          "tree_id": "b99eaf7a76b4700c244f38140d5a5513b3077743",
          "url": "https://github.com/TanStack/router/commit/ce10dcd4d9d3d23738744e453205aad5c6dbd716"
        },
        "date": 1789594273246,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85874,
            "unit": "bytes",
            "extra": "raw=267490; brotli=74892; initial_gzip=85734"
          },
          {
            "name": "react-router.full",
            "value": 89544,
            "unit": "bytes",
            "extra": "raw=279667; brotli=78035; initial_gzip=89404"
          },
          {
            "name": "solid-router.minimal",
            "value": 34290,
            "unit": "bytes",
            "extra": "raw=98178; brotli=31041; initial_gzip=34166"
          },
          {
            "name": "solid-router.full",
            "value": 39308,
            "unit": "bytes",
            "extra": "raw=113291; brotli=35399; initial_gzip=39181"
          },
          {
            "name": "vue-router.minimal",
            "value": 50562,
            "unit": "bytes",
            "extra": "raw=139932; brotli=45799; initial_gzip=50437"
          },
          {
            "name": "vue-router.full",
            "value": 56332,
            "unit": "bytes",
            "extra": "raw=158676; brotli=50896; initial_gzip=56205"
          },
          {
            "name": "react-start.minimal",
            "value": 98461,
            "unit": "bytes",
            "extra": "raw=307778; brotli=85482; initial_gzip=98320"
          },
          {
            "name": "react-start.query-integration",
            "value": 106051,
            "unit": "bytes",
            "extra": "raw=335013; brotli=92079; initial_gzip=105913"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99204,
            "unit": "bytes",
            "extra": "raw=309167; brotli=86178; initial_gzip=98343"
          },
          {
            "name": "react-start.full",
            "value": 101698,
            "unit": "bytes",
            "extra": "raw=317714; brotli=88308; initial_gzip=101559"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102021,
            "unit": "bytes",
            "extra": "raw=318805; brotli=88126; initial_gzip=101847"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102436,
            "unit": "bytes",
            "extra": "raw=319781; brotli=88540; initial_gzip=102267"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105342,
            "unit": "bytes",
            "extra": "raw=329134; brotli=90978; initial_gzip=105168"
          },
          {
            "name": "solid-start.minimal",
            "value": 46828,
            "unit": "bytes",
            "extra": "raw=137238; brotli=41777; initial_gzip=46698"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49948,
            "unit": "bytes",
            "extra": "raw=144782; brotli=44567; initial_gzip=46754"
          },
          {
            "name": "solid-start.full",
            "value": 52090,
            "unit": "bytes",
            "extra": "raw=152944; brotli=46242; initial_gzip=51961"
          },
          {
            "name": "vue-start.minimal",
            "value": 66412,
            "unit": "bytes",
            "extra": "raw=188898; brotli=59305; initial_gzip=66285"
          },
          {
            "name": "vue-start.full",
            "value": 70355,
            "unit": "bytes",
            "extra": "raw=201502; brotli=62693; initial_gzip=70228"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "84bde660a12d82e8c74859b3240157af7566f843",
          "message": "ci: Version Packages (#8457)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-16T23:34:45+02:00",
          "tree_id": "c42f4d5a79fcf4f3528033d2396fef8c04b37c0f",
          "url": "https://github.com/TanStack/router/commit/84bde660a12d82e8c74859b3240157af7566f843"
        },
        "date": 1789595246753,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85874,
            "unit": "bytes",
            "extra": "raw=267490; brotli=74892; initial_gzip=85734"
          },
          {
            "name": "react-router.full",
            "value": 89544,
            "unit": "bytes",
            "extra": "raw=279667; brotli=78035; initial_gzip=89404"
          },
          {
            "name": "solid-router.minimal",
            "value": 34290,
            "unit": "bytes",
            "extra": "raw=98178; brotli=31041; initial_gzip=34166"
          },
          {
            "name": "solid-router.full",
            "value": 39308,
            "unit": "bytes",
            "extra": "raw=113291; brotli=35399; initial_gzip=39181"
          },
          {
            "name": "vue-router.minimal",
            "value": 50562,
            "unit": "bytes",
            "extra": "raw=139932; brotli=45799; initial_gzip=50437"
          },
          {
            "name": "vue-router.full",
            "value": 56332,
            "unit": "bytes",
            "extra": "raw=158676; brotli=50896; initial_gzip=56205"
          },
          {
            "name": "react-start.minimal",
            "value": 98461,
            "unit": "bytes",
            "extra": "raw=307778; brotli=85482; initial_gzip=98320"
          },
          {
            "name": "react-start.query-integration",
            "value": 106051,
            "unit": "bytes",
            "extra": "raw=335013; brotli=92079; initial_gzip=105913"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99204,
            "unit": "bytes",
            "extra": "raw=309167; brotli=86178; initial_gzip=98343"
          },
          {
            "name": "react-start.full",
            "value": 101698,
            "unit": "bytes",
            "extra": "raw=317714; brotli=88308; initial_gzip=101559"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102021,
            "unit": "bytes",
            "extra": "raw=318805; brotli=88126; initial_gzip=101847"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102436,
            "unit": "bytes",
            "extra": "raw=319781; brotli=88540; initial_gzip=102267"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105342,
            "unit": "bytes",
            "extra": "raw=329134; brotli=90978; initial_gzip=105168"
          },
          {
            "name": "solid-start.minimal",
            "value": 46828,
            "unit": "bytes",
            "extra": "raw=137238; brotli=41777; initial_gzip=46698"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49948,
            "unit": "bytes",
            "extra": "raw=144782; brotli=44567; initial_gzip=46754"
          },
          {
            "name": "solid-start.full",
            "value": 52090,
            "unit": "bytes",
            "extra": "raw=152944; brotli=46242; initial_gzip=51961"
          },
          {
            "name": "vue-start.minimal",
            "value": 66412,
            "unit": "bytes",
            "extra": "raw=188898; brotli=59305; initial_gzip=66285"
          },
          {
            "name": "vue-start.full",
            "value": 70355,
            "unit": "bytes",
            "extra": "raw=201502; brotli=62693; initial_gzip=70228"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "faec323dc5f6e1edf08779ef50cdf935843ddcd1",
          "message": "fix(router-core): missing deepEqual signature changes in replace-equal-deep benchmark (#8462)",
          "timestamp": "2026-09-17T10:05:30+02:00",
          "tree_id": "a11b0f950063e2c1ca23eb03e4e738bc3531e1ae",
          "url": "https://github.com/TanStack/router/commit/faec323dc5f6e1edf08779ef50cdf935843ddcd1"
        },
        "date": 1789632539952,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85874,
            "unit": "bytes",
            "extra": "raw=267490; brotli=74892; initial_gzip=85734"
          },
          {
            "name": "react-router.full",
            "value": 89544,
            "unit": "bytes",
            "extra": "raw=279667; brotli=78035; initial_gzip=89404"
          },
          {
            "name": "solid-router.minimal",
            "value": 34290,
            "unit": "bytes",
            "extra": "raw=98178; brotli=31041; initial_gzip=34166"
          },
          {
            "name": "solid-router.full",
            "value": 39308,
            "unit": "bytes",
            "extra": "raw=113291; brotli=35399; initial_gzip=39181"
          },
          {
            "name": "vue-router.minimal",
            "value": 50562,
            "unit": "bytes",
            "extra": "raw=139932; brotli=45799; initial_gzip=50437"
          },
          {
            "name": "vue-router.full",
            "value": 56332,
            "unit": "bytes",
            "extra": "raw=158676; brotli=50896; initial_gzip=56205"
          },
          {
            "name": "react-start.minimal",
            "value": 98461,
            "unit": "bytes",
            "extra": "raw=307778; brotli=85482; initial_gzip=98320"
          },
          {
            "name": "react-start.query-integration",
            "value": 106051,
            "unit": "bytes",
            "extra": "raw=335013; brotli=92079; initial_gzip=105913"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99204,
            "unit": "bytes",
            "extra": "raw=309167; brotli=86178; initial_gzip=98343"
          },
          {
            "name": "react-start.full",
            "value": 101698,
            "unit": "bytes",
            "extra": "raw=317714; brotli=88308; initial_gzip=101559"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102021,
            "unit": "bytes",
            "extra": "raw=318805; brotli=88126; initial_gzip=101847"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102436,
            "unit": "bytes",
            "extra": "raw=319781; brotli=88540; initial_gzip=102267"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105342,
            "unit": "bytes",
            "extra": "raw=329134; brotli=90978; initial_gzip=105168"
          },
          {
            "name": "solid-start.minimal",
            "value": 46828,
            "unit": "bytes",
            "extra": "raw=137238; brotli=41777; initial_gzip=46698"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49948,
            "unit": "bytes",
            "extra": "raw=144782; brotli=44567; initial_gzip=46754"
          },
          {
            "name": "solid-start.full",
            "value": 52090,
            "unit": "bytes",
            "extra": "raw=152944; brotli=46242; initial_gzip=51961"
          },
          {
            "name": "vue-start.minimal",
            "value": 66412,
            "unit": "bytes",
            "extra": "raw=188898; brotli=59305; initial_gzip=66285"
          },
          {
            "name": "vue-start.full",
            "value": 70355,
            "unit": "bytes",
            "extra": "raw=201502; brotli=62693; initial_gzip=70228"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "2fb77232309d34cd179dd526b25020b791b53721",
          "message": "perf(benchmarks): compress bundle-size outputs once (#8453)\n\n* perf(benchmarks): compress bundle-size outputs once\n\n* add link to readme in skill\n\n* ci: apply automated fixes\n\n* fix(benchmarks): persist timing flag in measurement command\n\n---------\n\nCo-authored-by: autofix-ci[bot] <114827586+autofix-ci[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-17T11:19:08+02:00",
          "tree_id": "a780e3181211f5e797556a015bfead3be5d65d1f",
          "url": "https://github.com/TanStack/router/commit/2fb77232309d34cd179dd526b25020b791b53721"
        },
        "date": 1789636910314,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85874,
            "unit": "bytes",
            "extra": "raw=267490; brotli=74892; initial_gzip=85734"
          },
          {
            "name": "react-router.full",
            "value": 89544,
            "unit": "bytes",
            "extra": "raw=279667; brotli=78035; initial_gzip=89404"
          },
          {
            "name": "solid-router.minimal",
            "value": 34290,
            "unit": "bytes",
            "extra": "raw=98178; brotli=31041; initial_gzip=34166"
          },
          {
            "name": "solid-router.full",
            "value": 39308,
            "unit": "bytes",
            "extra": "raw=113291; brotli=35399; initial_gzip=39181"
          },
          {
            "name": "vue-router.minimal",
            "value": 50562,
            "unit": "bytes",
            "extra": "raw=139932; brotli=45799; initial_gzip=50437"
          },
          {
            "name": "vue-router.full",
            "value": 56332,
            "unit": "bytes",
            "extra": "raw=158676; brotli=50896; initial_gzip=56205"
          },
          {
            "name": "react-start.minimal",
            "value": 98461,
            "unit": "bytes",
            "extra": "raw=307778; brotli=85482; initial_gzip=98320"
          },
          {
            "name": "react-start.query-integration",
            "value": 106051,
            "unit": "bytes",
            "extra": "raw=335013; brotli=92079; initial_gzip=105913"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99204,
            "unit": "bytes",
            "extra": "raw=309167; brotli=86178; initial_gzip=98343"
          },
          {
            "name": "react-start.full",
            "value": 101698,
            "unit": "bytes",
            "extra": "raw=317714; brotli=88308; initial_gzip=101559"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102021,
            "unit": "bytes",
            "extra": "raw=318805; brotli=88126; initial_gzip=101847"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102436,
            "unit": "bytes",
            "extra": "raw=319781; brotli=88540; initial_gzip=102267"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105342,
            "unit": "bytes",
            "extra": "raw=329134; brotli=90978; initial_gzip=105168"
          },
          {
            "name": "solid-start.minimal",
            "value": 46828,
            "unit": "bytes",
            "extra": "raw=137238; brotli=41777; initial_gzip=46698"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49948,
            "unit": "bytes",
            "extra": "raw=144782; brotli=44567; initial_gzip=46754"
          },
          {
            "name": "solid-start.full",
            "value": 52090,
            "unit": "bytes",
            "extra": "raw=152944; brotli=46242; initial_gzip=51961"
          },
          {
            "name": "vue-start.minimal",
            "value": 66412,
            "unit": "bytes",
            "extra": "raw=188898; brotli=59305; initial_gzip=66285"
          },
          {
            "name": "vue-start.full",
            "value": 70355,
            "unit": "bytes",
            "extra": "raw=201502; brotli=62693; initial_gzip=70228"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "ac223be01377f09fa8fd70ff52c9ba4b5dbcddfc",
          "message": "fix(benchmarks): limit targeted bundle reports to measured scenarios (#8456)",
          "timestamp": "2026-09-17T11:46:56+02:00",
          "tree_id": "f81901b99afde60372214bda2e4a33df20fa53f0",
          "url": "https://github.com/TanStack/router/commit/ac223be01377f09fa8fd70ff52c9ba4b5dbcddfc"
        },
        "date": 1789638612392,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85874,
            "unit": "bytes",
            "extra": "raw=267490; brotli=74892; initial_gzip=85734"
          },
          {
            "name": "react-router.full",
            "value": 89544,
            "unit": "bytes",
            "extra": "raw=279667; brotli=78035; initial_gzip=89404"
          },
          {
            "name": "solid-router.minimal",
            "value": 34290,
            "unit": "bytes",
            "extra": "raw=98178; brotli=31041; initial_gzip=34166"
          },
          {
            "name": "solid-router.full",
            "value": 39308,
            "unit": "bytes",
            "extra": "raw=113291; brotli=35399; initial_gzip=39181"
          },
          {
            "name": "vue-router.minimal",
            "value": 50562,
            "unit": "bytes",
            "extra": "raw=139932; brotli=45799; initial_gzip=50437"
          },
          {
            "name": "vue-router.full",
            "value": 56332,
            "unit": "bytes",
            "extra": "raw=158676; brotli=50896; initial_gzip=56205"
          },
          {
            "name": "react-start.minimal",
            "value": 98461,
            "unit": "bytes",
            "extra": "raw=307778; brotli=85482; initial_gzip=98320"
          },
          {
            "name": "react-start.query-integration",
            "value": 106051,
            "unit": "bytes",
            "extra": "raw=335013; brotli=92079; initial_gzip=105913"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99204,
            "unit": "bytes",
            "extra": "raw=309167; brotli=86178; initial_gzip=98343"
          },
          {
            "name": "react-start.full",
            "value": 101698,
            "unit": "bytes",
            "extra": "raw=317714; brotli=88308; initial_gzip=101559"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102021,
            "unit": "bytes",
            "extra": "raw=318805; brotli=88126; initial_gzip=101847"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102436,
            "unit": "bytes",
            "extra": "raw=319781; brotli=88540; initial_gzip=102267"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105342,
            "unit": "bytes",
            "extra": "raw=329134; brotli=90978; initial_gzip=105168"
          },
          {
            "name": "solid-start.minimal",
            "value": 46828,
            "unit": "bytes",
            "extra": "raw=137238; brotli=41777; initial_gzip=46698"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49948,
            "unit": "bytes",
            "extra": "raw=144782; brotli=44567; initial_gzip=46754"
          },
          {
            "name": "solid-start.full",
            "value": 52090,
            "unit": "bytes",
            "extra": "raw=152944; brotli=46242; initial_gzip=51961"
          },
          {
            "name": "vue-start.minimal",
            "value": 66412,
            "unit": "bytes",
            "extra": "raw=188898; brotli=59305; initial_gzip=66285"
          },
          {
            "name": "vue-start.full",
            "value": 70355,
            "unit": "bytes",
            "extra": "raw=201502; brotli=62693; initial_gzip=70228"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "czearing@outlook.com",
            "name": "Caleb Zearing",
            "username": "czearing"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "222300b82fe6f2a5e7e7f460ae21a2e35c6230d7",
          "message": "fix(start-plugin-core): restore per route stylesheets on Windows (#8202)\n\nfix(start-plugin-core): normalize rspack route module paths for the Start manifest\n\nCo-authored-by: Caleb Zearing <calebzearing@microsoft.com>\nCo-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>\nCo-authored-by: Manuel Schiller <6340397+schiller-manuel@users.noreply.github.com>",
          "timestamp": "2026-09-21T22:15:10+02:00",
          "tree_id": "fe69fd476b80a309eeefb9dc4a356eac410e90c2",
          "url": "https://github.com/TanStack/router/commit/222300b82fe6f2a5e7e7f460ae21a2e35c6230d7"
        },
        "date": 1790021906363,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85874,
            "unit": "bytes",
            "extra": "raw=267490; brotli=74892; initial_gzip=85734"
          },
          {
            "name": "react-router.full",
            "value": 89544,
            "unit": "bytes",
            "extra": "raw=279667; brotli=78035; initial_gzip=89404"
          },
          {
            "name": "solid-router.minimal",
            "value": 34290,
            "unit": "bytes",
            "extra": "raw=98178; brotli=31041; initial_gzip=34166"
          },
          {
            "name": "solid-router.full",
            "value": 39308,
            "unit": "bytes",
            "extra": "raw=113291; brotli=35399; initial_gzip=39181"
          },
          {
            "name": "vue-router.minimal",
            "value": 50562,
            "unit": "bytes",
            "extra": "raw=139932; brotli=45799; initial_gzip=50437"
          },
          {
            "name": "vue-router.full",
            "value": 56332,
            "unit": "bytes",
            "extra": "raw=158676; brotli=50896; initial_gzip=56205"
          },
          {
            "name": "react-start.minimal",
            "value": 98461,
            "unit": "bytes",
            "extra": "raw=307778; brotli=85482; initial_gzip=98320"
          },
          {
            "name": "react-start.query-integration",
            "value": 106051,
            "unit": "bytes",
            "extra": "raw=335013; brotli=92079; initial_gzip=105913"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99204,
            "unit": "bytes",
            "extra": "raw=309167; brotli=86178; initial_gzip=98343"
          },
          {
            "name": "react-start.full",
            "value": 101698,
            "unit": "bytes",
            "extra": "raw=317714; brotli=88308; initial_gzip=101559"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102021,
            "unit": "bytes",
            "extra": "raw=318805; brotli=88126; initial_gzip=101847"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102436,
            "unit": "bytes",
            "extra": "raw=319781; brotli=88540; initial_gzip=102267"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105342,
            "unit": "bytes",
            "extra": "raw=329134; brotli=90978; initial_gzip=105168"
          },
          {
            "name": "solid-start.minimal",
            "value": 46828,
            "unit": "bytes",
            "extra": "raw=137238; brotli=41777; initial_gzip=46698"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49948,
            "unit": "bytes",
            "extra": "raw=144782; brotli=44567; initial_gzip=46754"
          },
          {
            "name": "solid-start.full",
            "value": 52090,
            "unit": "bytes",
            "extra": "raw=152944; brotli=46242; initial_gzip=51961"
          },
          {
            "name": "vue-start.minimal",
            "value": 66412,
            "unit": "bytes",
            "extra": "raw=188898; brotli=59305; initial_gzip=66285"
          },
          {
            "name": "vue-start.full",
            "value": 70355,
            "unit": "bytes",
            "extra": "raw=201502; brotli=62693; initial_gzip=70228"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "fe7f1fd0e6ef73c3f341dd2338b406749538a85d",
          "message": "ci: Version Packages (#8477)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-21T22:20:15+02:00",
          "tree_id": "036212bf99c7a71d27d48106f2105c7020bf9719",
          "url": "https://github.com/TanStack/router/commit/fe7f1fd0e6ef73c3f341dd2338b406749538a85d"
        },
        "date": 1790022209898,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85874,
            "unit": "bytes",
            "extra": "raw=267490; brotli=74892; initial_gzip=85734"
          },
          {
            "name": "react-router.full",
            "value": 89544,
            "unit": "bytes",
            "extra": "raw=279667; brotli=78035; initial_gzip=89404"
          },
          {
            "name": "solid-router.minimal",
            "value": 34290,
            "unit": "bytes",
            "extra": "raw=98178; brotli=31041; initial_gzip=34166"
          },
          {
            "name": "solid-router.full",
            "value": 39308,
            "unit": "bytes",
            "extra": "raw=113291; brotli=35399; initial_gzip=39181"
          },
          {
            "name": "vue-router.minimal",
            "value": 50562,
            "unit": "bytes",
            "extra": "raw=139932; brotli=45799; initial_gzip=50437"
          },
          {
            "name": "vue-router.full",
            "value": 56332,
            "unit": "bytes",
            "extra": "raw=158676; brotli=50896; initial_gzip=56205"
          },
          {
            "name": "react-start.minimal",
            "value": 98461,
            "unit": "bytes",
            "extra": "raw=307778; brotli=85482; initial_gzip=98320"
          },
          {
            "name": "react-start.query-integration",
            "value": 106051,
            "unit": "bytes",
            "extra": "raw=335013; brotli=92079; initial_gzip=105913"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99204,
            "unit": "bytes",
            "extra": "raw=309167; brotli=86178; initial_gzip=98343"
          },
          {
            "name": "react-start.full",
            "value": 101698,
            "unit": "bytes",
            "extra": "raw=317714; brotli=88308; initial_gzip=101559"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102021,
            "unit": "bytes",
            "extra": "raw=318805; brotli=88126; initial_gzip=101847"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102436,
            "unit": "bytes",
            "extra": "raw=319781; brotli=88540; initial_gzip=102267"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105342,
            "unit": "bytes",
            "extra": "raw=329134; brotli=90978; initial_gzip=105168"
          },
          {
            "name": "solid-start.minimal",
            "value": 46828,
            "unit": "bytes",
            "extra": "raw=137238; brotli=41777; initial_gzip=46698"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49948,
            "unit": "bytes",
            "extra": "raw=144782; brotli=44567; initial_gzip=46754"
          },
          {
            "name": "solid-start.full",
            "value": 52090,
            "unit": "bytes",
            "extra": "raw=152944; brotli=46242; initial_gzip=51961"
          },
          {
            "name": "vue-start.minimal",
            "value": 66412,
            "unit": "bytes",
            "extra": "raw=188898; brotli=59305; initial_gzip=66285"
          },
          {
            "name": "vue-start.full",
            "value": 70355,
            "unit": "bytes",
            "extra": "raw=201502; brotli=62693; initial_gzip=70228"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "73bfc153eef460e9b670556215a5adb2b5cbf542",
          "message": "perf(react-router): avoid redundant link hydration updates (#8435)\n\n* perf(react-router): avoid redundant link hydration updates\n\n* refactor(react-router): hide hydration flag behind internal overload",
          "timestamp": "2026-09-23T14:00:26+02:00",
          "tree_id": "250eb407592a8e47f6ea9b224754d2bfaa037323",
          "url": "https://github.com/TanStack/router/commit/73bfc153eef460e9b670556215a5adb2b5cbf542"
        },
        "date": 1790165017618,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85923,
            "unit": "bytes",
            "extra": "raw=267521; brotli=74882; initial_gzip=85782"
          },
          {
            "name": "react-router.full",
            "value": 89564,
            "unit": "bytes",
            "extra": "raw=279691; brotli=78147; initial_gzip=89424"
          },
          {
            "name": "solid-router.minimal",
            "value": 34290,
            "unit": "bytes",
            "extra": "raw=98178; brotli=31041; initial_gzip=34166"
          },
          {
            "name": "solid-router.full",
            "value": 39308,
            "unit": "bytes",
            "extra": "raw=113291; brotli=35399; initial_gzip=39181"
          },
          {
            "name": "vue-router.minimal",
            "value": 50562,
            "unit": "bytes",
            "extra": "raw=139932; brotli=45799; initial_gzip=50437"
          },
          {
            "name": "vue-router.full",
            "value": 56332,
            "unit": "bytes",
            "extra": "raw=158676; brotli=50896; initial_gzip=56205"
          },
          {
            "name": "react-start.minimal",
            "value": 98478,
            "unit": "bytes",
            "extra": "raw=307803; brotli=85472; initial_gzip=98337"
          },
          {
            "name": "react-start.query-integration",
            "value": 106063,
            "unit": "bytes",
            "extra": "raw=335038; brotli=92106; initial_gzip=105924"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99214,
            "unit": "bytes",
            "extra": "raw=309192; brotli=86213; initial_gzip=98355"
          },
          {
            "name": "react-start.full",
            "value": 101715,
            "unit": "bytes",
            "extra": "raw=317739; brotli=88362; initial_gzip=101575"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102051,
            "unit": "bytes",
            "extra": "raw=318891; brotli=88187; initial_gzip=101877"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102463,
            "unit": "bytes",
            "extra": "raw=319867; brotli=88631; initial_gzip=102294"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105372,
            "unit": "bytes",
            "extra": "raw=329220; brotli=90995; initial_gzip=105198"
          },
          {
            "name": "solid-start.minimal",
            "value": 46828,
            "unit": "bytes",
            "extra": "raw=137238; brotli=41777; initial_gzip=46698"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49948,
            "unit": "bytes",
            "extra": "raw=144782; brotli=44567; initial_gzip=46754"
          },
          {
            "name": "solid-start.full",
            "value": 52090,
            "unit": "bytes",
            "extra": "raw=152944; brotli=46242; initial_gzip=51961"
          },
          {
            "name": "vue-start.minimal",
            "value": 66412,
            "unit": "bytes",
            "extra": "raw=188898; brotli=59305; initial_gzip=66285"
          },
          {
            "name": "vue-start.full",
            "value": 70355,
            "unit": "bytes",
            "extra": "raw=201502; brotli=62693; initial_gzip=70228"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "ddad69a4a4b18c19e3fcc510ac1e21f9dab883a7",
          "message": "ci: Version Packages (#8486)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-23T15:28:58+02:00",
          "tree_id": "41c03cbb4e40f9f4743ad921ac9cf41af3357df7",
          "url": "https://github.com/TanStack/router/commit/ddad69a4a4b18c19e3fcc510ac1e21f9dab883a7"
        },
        "date": 1790170282015,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85923,
            "unit": "bytes",
            "extra": "raw=267521; brotli=74882; initial_gzip=85782"
          },
          {
            "name": "react-router.full",
            "value": 89564,
            "unit": "bytes",
            "extra": "raw=279691; brotli=78147; initial_gzip=89424"
          },
          {
            "name": "solid-router.minimal",
            "value": 34290,
            "unit": "bytes",
            "extra": "raw=98178; brotli=31041; initial_gzip=34166"
          },
          {
            "name": "solid-router.full",
            "value": 39308,
            "unit": "bytes",
            "extra": "raw=113291; brotli=35399; initial_gzip=39181"
          },
          {
            "name": "vue-router.minimal",
            "value": 50562,
            "unit": "bytes",
            "extra": "raw=139932; brotli=45799; initial_gzip=50437"
          },
          {
            "name": "vue-router.full",
            "value": 56332,
            "unit": "bytes",
            "extra": "raw=158676; brotli=50896; initial_gzip=56205"
          },
          {
            "name": "react-start.minimal",
            "value": 98478,
            "unit": "bytes",
            "extra": "raw=307803; brotli=85472; initial_gzip=98337"
          },
          {
            "name": "react-start.query-integration",
            "value": 106063,
            "unit": "bytes",
            "extra": "raw=335038; brotli=92106; initial_gzip=105924"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99214,
            "unit": "bytes",
            "extra": "raw=309192; brotli=86213; initial_gzip=98355"
          },
          {
            "name": "react-start.full",
            "value": 101715,
            "unit": "bytes",
            "extra": "raw=317739; brotli=88362; initial_gzip=101575"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102051,
            "unit": "bytes",
            "extra": "raw=318891; brotli=88187; initial_gzip=101877"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102463,
            "unit": "bytes",
            "extra": "raw=319867; brotli=88631; initial_gzip=102294"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105372,
            "unit": "bytes",
            "extra": "raw=329220; brotli=90995; initial_gzip=105198"
          },
          {
            "name": "solid-start.minimal",
            "value": 46828,
            "unit": "bytes",
            "extra": "raw=137238; brotli=41777; initial_gzip=46698"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49948,
            "unit": "bytes",
            "extra": "raw=144782; brotli=44567; initial_gzip=46754"
          },
          {
            "name": "solid-start.full",
            "value": 52090,
            "unit": "bytes",
            "extra": "raw=152944; brotli=46242; initial_gzip=51961"
          },
          {
            "name": "vue-start.minimal",
            "value": 66412,
            "unit": "bytes",
            "extra": "raw=188898; brotli=59305; initial_gzip=66285"
          },
          {
            "name": "vue-start.full",
            "value": 70355,
            "unit": "bytes",
            "extra": "raw=201502; brotli=62693; initial_gzip=70228"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "0c1b5e38de71b7e81bbf1fd81c73ee0cd68ffe47",
          "message": "fix(router-core): retire invalidated loader reservations (#8460)",
          "timestamp": "2026-09-25T16:16:41+02:00",
          "tree_id": "3662a2bf3d463d3e611ba895574116d1aa8dfd7d",
          "url": "https://github.com/TanStack/router/commit/0c1b5e38de71b7e81bbf1fd81c73ee0cd68ffe47"
        },
        "date": 1790345972913,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85934,
            "unit": "bytes",
            "extra": "raw=267573; brotli=74965; initial_gzip=85793"
          },
          {
            "name": "react-router.full",
            "value": 89577,
            "unit": "bytes",
            "extra": "raw=279743; brotli=78165; initial_gzip=89435"
          },
          {
            "name": "solid-router.minimal",
            "value": 34303,
            "unit": "bytes",
            "extra": "raw=98230; brotli=31055; initial_gzip=34178"
          },
          {
            "name": "solid-router.full",
            "value": 39322,
            "unit": "bytes",
            "extra": "raw=113343; brotli=35449; initial_gzip=39194"
          },
          {
            "name": "vue-router.minimal",
            "value": 50578,
            "unit": "bytes",
            "extra": "raw=139984; brotli=45840; initial_gzip=50450"
          },
          {
            "name": "vue-router.full",
            "value": 56345,
            "unit": "bytes",
            "extra": "raw=158728; brotli=50906; initial_gzip=56218"
          },
          {
            "name": "react-start.minimal",
            "value": 98487,
            "unit": "bytes",
            "extra": "raw=307855; brotli=85488; initial_gzip=98350"
          },
          {
            "name": "react-start.query-integration",
            "value": 106082,
            "unit": "bytes",
            "extra": "raw=335090; brotli=92063; initial_gzip=105942"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99230,
            "unit": "bytes",
            "extra": "raw=309244; brotli=86224; initial_gzip=98370"
          },
          {
            "name": "react-start.full",
            "value": 101723,
            "unit": "bytes",
            "extra": "raw=317791; brotli=88321; initial_gzip=101586"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102063,
            "unit": "bytes",
            "extra": "raw=318943; brotli=88264; initial_gzip=101889"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102475,
            "unit": "bytes",
            "extra": "raw=319919; brotli=88510; initial_gzip=102306"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105383,
            "unit": "bytes",
            "extra": "raw=329272; brotli=90998; initial_gzip=105209"
          },
          {
            "name": "solid-start.minimal",
            "value": 46838,
            "unit": "bytes",
            "extra": "raw=137290; brotli=41783; initial_gzip=46709"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49954,
            "unit": "bytes",
            "extra": "raw=144834; brotli=44580; initial_gzip=46766"
          },
          {
            "name": "solid-start.full",
            "value": 52102,
            "unit": "bytes",
            "extra": "raw=152996; brotli=46244; initial_gzip=51974"
          },
          {
            "name": "vue-start.minimal",
            "value": 66425,
            "unit": "bytes",
            "extra": "raw=188950; brotli=59343; initial_gzip=66298"
          },
          {
            "name": "vue-start.full",
            "value": 70370,
            "unit": "bytes",
            "extra": "raw=201554; brotli=62647; initial_gzip=70242"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "gerrardsarah@gmail.com",
            "name": "Sarah Gerrard",
            "username": "LadyBluenotes"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "76a7c0bfadb42d5f7fe7b9e1748acc7333178c91",
          "message": "perf(start-client-core): avoid unused middleware array (#8353)",
          "timestamp": "2026-09-25T07:34:47-07:00",
          "tree_id": "96be5a7e8c1d172897104be1e66425462153d606",
          "url": "https://github.com/TanStack/router/commit/76a7c0bfadb42d5f7fe7b9e1748acc7333178c91"
        },
        "date": 1790347070604,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85934,
            "unit": "bytes",
            "extra": "raw=267573; brotli=74965; initial_gzip=85793"
          },
          {
            "name": "react-router.full",
            "value": 89577,
            "unit": "bytes",
            "extra": "raw=279743; brotli=78165; initial_gzip=89435"
          },
          {
            "name": "solid-router.minimal",
            "value": 34303,
            "unit": "bytes",
            "extra": "raw=98230; brotli=31055; initial_gzip=34178"
          },
          {
            "name": "solid-router.full",
            "value": 39322,
            "unit": "bytes",
            "extra": "raw=113343; brotli=35449; initial_gzip=39194"
          },
          {
            "name": "vue-router.minimal",
            "value": 50578,
            "unit": "bytes",
            "extra": "raw=139984; brotli=45840; initial_gzip=50450"
          },
          {
            "name": "vue-router.full",
            "value": 56345,
            "unit": "bytes",
            "extra": "raw=158728; brotli=50906; initial_gzip=56218"
          },
          {
            "name": "react-start.minimal",
            "value": 98487,
            "unit": "bytes",
            "extra": "raw=307855; brotli=85488; initial_gzip=98350"
          },
          {
            "name": "react-start.query-integration",
            "value": 106082,
            "unit": "bytes",
            "extra": "raw=335090; brotli=92063; initial_gzip=105942"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99230,
            "unit": "bytes",
            "extra": "raw=309244; brotli=86224; initial_gzip=98370"
          },
          {
            "name": "react-start.full",
            "value": 101724,
            "unit": "bytes",
            "extra": "raw=317795; brotli=88395; initial_gzip=101585"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102063,
            "unit": "bytes",
            "extra": "raw=318943; brotli=88264; initial_gzip=101889"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102475,
            "unit": "bytes",
            "extra": "raw=319919; brotli=88510; initial_gzip=102306"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105382,
            "unit": "bytes",
            "extra": "raw=329276; brotli=90905; initial_gzip=105208"
          },
          {
            "name": "solid-start.minimal",
            "value": 46838,
            "unit": "bytes",
            "extra": "raw=137290; brotli=41783; initial_gzip=46709"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49954,
            "unit": "bytes",
            "extra": "raw=144834; brotli=44580; initial_gzip=46766"
          },
          {
            "name": "solid-start.full",
            "value": 52105,
            "unit": "bytes",
            "extra": "raw=153000; brotli=46285; initial_gzip=51975"
          },
          {
            "name": "vue-start.minimal",
            "value": 66425,
            "unit": "bytes",
            "extra": "raw=188950; brotli=59343; initial_gzip=66298"
          },
          {
            "name": "vue-start.full",
            "value": 70369,
            "unit": "bytes",
            "extra": "raw=201558; brotli=62599; initial_gzip=70243"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "f5ffd3884ba26778a2a8ce53b379a5bded231676",
          "message": "perf(router): skip unused link preload cleanup across adapters (#8436)\n\n* perf(react-router): skip unused link preload cleanup\n\n* perf(react-router): use timer-only cleanup for intent preloading\n\n* Revert \"perf(react-router): use timer-only cleanup for intent preloading\"\n\nThis reverts commit b5f46eac5fc8c74ff2e2618362973fd2f8540255.\n\n* perf(react-router): skip unused link preload cleanup [Self-Healing CI Rerun]\n\n* perf(solid-router,vue-router): skip unused preload cleanup\n\n---------\n\nCo-authored-by: nx-cloud[bot] <71083854+nx-cloud[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-25T16:45:51+02:00",
          "tree_id": "93ca99a070b753982edd24b648a603c2e33d43c0",
          "url": "https://github.com/TanStack/router/commit/f5ffd3884ba26778a2a8ce53b379a5bded231676"
        },
        "date": 1790347746283,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85949,
            "unit": "bytes",
            "extra": "raw=267602; brotli=74869; initial_gzip=85809"
          },
          {
            "name": "react-router.full",
            "value": 89591,
            "unit": "bytes",
            "extra": "raw=279772; brotli=78150; initial_gzip=89451"
          },
          {
            "name": "solid-router.minimal",
            "value": 34329,
            "unit": "bytes",
            "extra": "raw=98275; brotli=31011; initial_gzip=34206"
          },
          {
            "name": "solid-router.full",
            "value": 39347,
            "unit": "bytes",
            "extra": "raw=113388; brotli=35480; initial_gzip=39221"
          },
          {
            "name": "vue-router.minimal",
            "value": 50601,
            "unit": "bytes",
            "extra": "raw=140026; brotli=45893; initial_gzip=50474"
          },
          {
            "name": "vue-router.full",
            "value": 56362,
            "unit": "bytes",
            "extra": "raw=158770; brotli=50892; initial_gzip=56237"
          },
          {
            "name": "react-start.minimal",
            "value": 98504,
            "unit": "bytes",
            "extra": "raw=307883; brotli=85528; initial_gzip=98365"
          },
          {
            "name": "react-start.query-integration",
            "value": 106095,
            "unit": "bytes",
            "extra": "raw=335118; brotli=92094; initial_gzip=105955"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99248,
            "unit": "bytes",
            "extra": "raw=309272; brotli=86209; initial_gzip=98386"
          },
          {
            "name": "react-start.full",
            "value": 101745,
            "unit": "bytes",
            "extra": "raw=317823; brotli=88273; initial_gzip=101605"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102075,
            "unit": "bytes",
            "extra": "raw=318975; brotli=88137; initial_gzip=101901"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102489,
            "unit": "bytes",
            "extra": "raw=319951; brotli=88485; initial_gzip=102320"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105397,
            "unit": "bytes",
            "extra": "raw=329308; brotli=91036; initial_gzip=105223"
          },
          {
            "name": "solid-start.minimal",
            "value": 46875,
            "unit": "bytes",
            "extra": "raw=137335; brotli=41787; initial_gzip=46744"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49997,
            "unit": "bytes",
            "extra": "raw=144879; brotli=44635; initial_gzip=46805"
          },
          {
            "name": "solid-start.full",
            "value": 52131,
            "unit": "bytes",
            "extra": "raw=153045; brotli=46284; initial_gzip=52003"
          },
          {
            "name": "vue-start.minimal",
            "value": 66452,
            "unit": "bytes",
            "extra": "raw=188992; brotli=59367; initial_gzip=66326"
          },
          {
            "name": "vue-start.full",
            "value": 70403,
            "unit": "bytes",
            "extra": "raw=201600; brotli=62738; initial_gzip=70275"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "e81845ff1e4fc66d4e4a87f086be65906f7adb94",
          "message": "fix(start): parse path params before server route handlers (#8434)",
          "timestamp": "2026-09-25T17:02:09+02:00",
          "tree_id": "ea4960410d54ce5e10fe8ae002a884f5ac2c9cba",
          "url": "https://github.com/TanStack/router/commit/e81845ff1e4fc66d4e4a87f086be65906f7adb94"
        },
        "date": 1790348751361,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85949,
            "unit": "bytes",
            "extra": "raw=267602; brotli=74869; initial_gzip=85809"
          },
          {
            "name": "react-router.full",
            "value": 89591,
            "unit": "bytes",
            "extra": "raw=279772; brotli=78150; initial_gzip=89451"
          },
          {
            "name": "solid-router.minimal",
            "value": 34329,
            "unit": "bytes",
            "extra": "raw=98275; brotli=31011; initial_gzip=34206"
          },
          {
            "name": "solid-router.full",
            "value": 39347,
            "unit": "bytes",
            "extra": "raw=113388; brotli=35480; initial_gzip=39221"
          },
          {
            "name": "vue-router.minimal",
            "value": 50601,
            "unit": "bytes",
            "extra": "raw=140026; brotli=45893; initial_gzip=50474"
          },
          {
            "name": "vue-router.full",
            "value": 56362,
            "unit": "bytes",
            "extra": "raw=158770; brotli=50892; initial_gzip=56237"
          },
          {
            "name": "react-start.minimal",
            "value": 98504,
            "unit": "bytes",
            "extra": "raw=307883; brotli=85528; initial_gzip=98365"
          },
          {
            "name": "react-start.query-integration",
            "value": 106095,
            "unit": "bytes",
            "extra": "raw=335118; brotli=92094; initial_gzip=105955"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99248,
            "unit": "bytes",
            "extra": "raw=309272; brotli=86209; initial_gzip=98386"
          },
          {
            "name": "react-start.full",
            "value": 101745,
            "unit": "bytes",
            "extra": "raw=317823; brotli=88273; initial_gzip=101605"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102075,
            "unit": "bytes",
            "extra": "raw=318975; brotli=88137; initial_gzip=101901"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102489,
            "unit": "bytes",
            "extra": "raw=319951; brotli=88485; initial_gzip=102320"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105397,
            "unit": "bytes",
            "extra": "raw=329308; brotli=91036; initial_gzip=105223"
          },
          {
            "name": "solid-start.minimal",
            "value": 46875,
            "unit": "bytes",
            "extra": "raw=137335; brotli=41787; initial_gzip=46744"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49997,
            "unit": "bytes",
            "extra": "raw=144879; brotli=44635; initial_gzip=46805"
          },
          {
            "name": "solid-start.full",
            "value": 52131,
            "unit": "bytes",
            "extra": "raw=153045; brotli=46284; initial_gzip=52003"
          },
          {
            "name": "vue-start.minimal",
            "value": 66452,
            "unit": "bytes",
            "extra": "raw=188992; brotli=59367; initial_gzip=66326"
          },
          {
            "name": "vue-start.full",
            "value": 70403,
            "unit": "bytes",
            "extra": "raw=201600; brotli=62738; initial_gzip=70275"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "bb4423e09872aee4f2544600d0eba3303fc7db56",
          "message": "bench(client-nav): add React and Solid hydration scenarios (#8439)\n\n* bench(client-nav): add React hydration scenario\n\n* fix(benchmarks): await React hydration completion under instrumentation\n\n* bench(client-nav): add Solid and Vue hydration scenarios\n\n* ci: apply automated fixes\n\n* bench(client-nav): split Vue hydration into a separate PR\n\n---------\n\nCo-authored-by: autofix-ci[bot] <114827586+autofix-ci[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-25T20:43:16+02:00",
          "tree_id": "d472e0b84b1ad26f0c916b64f39d7b0b8d051641",
          "url": "https://github.com/TanStack/router/commit/bb4423e09872aee4f2544600d0eba3303fc7db56"
        },
        "date": 1790362003588,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85949,
            "unit": "bytes",
            "extra": "raw=267602; brotli=74869; initial_gzip=85809"
          },
          {
            "name": "react-router.full",
            "value": 89591,
            "unit": "bytes",
            "extra": "raw=279772; brotli=78150; initial_gzip=89451"
          },
          {
            "name": "solid-router.minimal",
            "value": 34329,
            "unit": "bytes",
            "extra": "raw=98275; brotli=31011; initial_gzip=34206"
          },
          {
            "name": "solid-router.full",
            "value": 39347,
            "unit": "bytes",
            "extra": "raw=113388; brotli=35480; initial_gzip=39221"
          },
          {
            "name": "vue-router.minimal",
            "value": 50601,
            "unit": "bytes",
            "extra": "raw=140026; brotli=45893; initial_gzip=50474"
          },
          {
            "name": "vue-router.full",
            "value": 56362,
            "unit": "bytes",
            "extra": "raw=158770; brotli=50892; initial_gzip=56237"
          },
          {
            "name": "react-start.minimal",
            "value": 98504,
            "unit": "bytes",
            "extra": "raw=307883; brotli=85528; initial_gzip=98365"
          },
          {
            "name": "react-start.query-integration",
            "value": 106095,
            "unit": "bytes",
            "extra": "raw=335118; brotli=92094; initial_gzip=105955"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99248,
            "unit": "bytes",
            "extra": "raw=309272; brotli=86209; initial_gzip=98386"
          },
          {
            "name": "react-start.full",
            "value": 101745,
            "unit": "bytes",
            "extra": "raw=317823; brotli=88273; initial_gzip=101605"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102075,
            "unit": "bytes",
            "extra": "raw=318975; brotli=88137; initial_gzip=101901"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102489,
            "unit": "bytes",
            "extra": "raw=319951; brotli=88485; initial_gzip=102320"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105397,
            "unit": "bytes",
            "extra": "raw=329308; brotli=91036; initial_gzip=105223"
          },
          {
            "name": "solid-start.minimal",
            "value": 46875,
            "unit": "bytes",
            "extra": "raw=137335; brotli=41787; initial_gzip=46744"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49997,
            "unit": "bytes",
            "extra": "raw=144879; brotli=44635; initial_gzip=46805"
          },
          {
            "name": "solid-start.full",
            "value": 52131,
            "unit": "bytes",
            "extra": "raw=153045; brotli=46284; initial_gzip=52003"
          },
          {
            "name": "vue-start.minimal",
            "value": 66452,
            "unit": "bytes",
            "extra": "raw=188992; brotli=59367; initial_gzip=66326"
          },
          {
            "name": "vue-start.full",
            "value": 70403,
            "unit": "bytes",
            "extra": "raw=201600; brotli=62738; initial_gzip=70275"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "77802640+CyrilStrone@users.noreply.github.com",
            "name": "Cyril Strone",
            "username": "CyrilStrone"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "763ac8b8add670ccb31887dab6509343e4827d5a",
          "message": "test(react-router): regression for #2072 router context invalidation (#8499)\n\n* test(react-router): add invalidate context regression for #2072\n\n* cover auth logout/login via RouterProvider context with router.invalidate();\n* assert beforeLoad observes fresh context in the same event handler.\n\n* test(react-router): drive #2072 login redirect via beforeLoad\n\n* assert invalidating the active /login match triggers the guard redirect;\n* drop the explicit router.navigate that bypassed invalidation.\n\n* test(react-router): tighten auth invalidation assertions\n\n* test(react-router): clarify login invalidation comment\n\n* test(react-router): assert auth observations without redundant waits\n\n---------\n\nCo-authored-by: Sheraff <me@florianpellet.com>",
          "timestamp": "2026-09-26T13:45:54+02:00",
          "tree_id": "58e8f4b9df957f814c34d16d6948fefd73e42850",
          "url": "https://github.com/TanStack/router/commit/763ac8b8add670ccb31887dab6509343e4827d5a"
        },
        "date": 1790423304902,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85949,
            "unit": "bytes",
            "extra": "raw=267602; brotli=74869; initial_gzip=85809"
          },
          {
            "name": "react-router.full",
            "value": 89591,
            "unit": "bytes",
            "extra": "raw=279772; brotli=78150; initial_gzip=89451"
          },
          {
            "name": "solid-router.minimal",
            "value": 34329,
            "unit": "bytes",
            "extra": "raw=98275; brotli=31011; initial_gzip=34206"
          },
          {
            "name": "solid-router.full",
            "value": 39347,
            "unit": "bytes",
            "extra": "raw=113388; brotli=35480; initial_gzip=39221"
          },
          {
            "name": "vue-router.minimal",
            "value": 50601,
            "unit": "bytes",
            "extra": "raw=140026; brotli=45893; initial_gzip=50474"
          },
          {
            "name": "vue-router.full",
            "value": 56362,
            "unit": "bytes",
            "extra": "raw=158770; brotli=50892; initial_gzip=56237"
          },
          {
            "name": "react-start.minimal",
            "value": 98504,
            "unit": "bytes",
            "extra": "raw=307883; brotli=85528; initial_gzip=98365"
          },
          {
            "name": "react-start.query-integration",
            "value": 106095,
            "unit": "bytes",
            "extra": "raw=335118; brotli=92094; initial_gzip=105955"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99248,
            "unit": "bytes",
            "extra": "raw=309272; brotli=86209; initial_gzip=98386"
          },
          {
            "name": "react-start.full",
            "value": 101745,
            "unit": "bytes",
            "extra": "raw=317823; brotli=88273; initial_gzip=101605"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102075,
            "unit": "bytes",
            "extra": "raw=318975; brotli=88137; initial_gzip=101901"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102489,
            "unit": "bytes",
            "extra": "raw=319951; brotli=88485; initial_gzip=102320"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105397,
            "unit": "bytes",
            "extra": "raw=329308; brotli=91036; initial_gzip=105223"
          },
          {
            "name": "solid-start.minimal",
            "value": 46875,
            "unit": "bytes",
            "extra": "raw=137335; brotli=41787; initial_gzip=46744"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49997,
            "unit": "bytes",
            "extra": "raw=144879; brotli=44635; initial_gzip=46805"
          },
          {
            "name": "solid-start.full",
            "value": 52131,
            "unit": "bytes",
            "extra": "raw=153045; brotli=46284; initial_gzip=52003"
          },
          {
            "name": "vue-start.minimal",
            "value": 66452,
            "unit": "bytes",
            "extra": "raw=188992; brotli=59367; initial_gzip=66326"
          },
          {
            "name": "vue-start.full",
            "value": 70403,
            "unit": "bytes",
            "extra": "raw=201600; brotli=62738; initial_gzip=70275"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "1e113034bdeccf696e6658d0b886439deb023bfd",
          "message": "test: expand compiler correctness coverage (#8506)\n\ntest: port compiler correctness coverage from Yuku migration",
          "timestamp": "2026-09-26T19:31:18+02:00",
          "tree_id": "f65179e605e859e98447531bedac9579b798a29b",
          "url": "https://github.com/TanStack/router/commit/1e113034bdeccf696e6658d0b886439deb023bfd"
        },
        "date": 1790444044269,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85949,
            "unit": "bytes",
            "extra": "raw=267602; brotli=74869; initial_gzip=85809"
          },
          {
            "name": "react-router.full",
            "value": 89591,
            "unit": "bytes",
            "extra": "raw=279772; brotli=78150; initial_gzip=89451"
          },
          {
            "name": "solid-router.minimal",
            "value": 34329,
            "unit": "bytes",
            "extra": "raw=98275; brotli=31011; initial_gzip=34206"
          },
          {
            "name": "solid-router.full",
            "value": 39347,
            "unit": "bytes",
            "extra": "raw=113388; brotli=35480; initial_gzip=39221"
          },
          {
            "name": "vue-router.minimal",
            "value": 50601,
            "unit": "bytes",
            "extra": "raw=140026; brotli=45893; initial_gzip=50474"
          },
          {
            "name": "vue-router.full",
            "value": 56362,
            "unit": "bytes",
            "extra": "raw=158770; brotli=50892; initial_gzip=56237"
          },
          {
            "name": "react-start.minimal",
            "value": 98504,
            "unit": "bytes",
            "extra": "raw=307883; brotli=85528; initial_gzip=98365"
          },
          {
            "name": "react-start.query-integration",
            "value": 106095,
            "unit": "bytes",
            "extra": "raw=335118; brotli=92094; initial_gzip=105955"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99248,
            "unit": "bytes",
            "extra": "raw=309272; brotli=86209; initial_gzip=98386"
          },
          {
            "name": "react-start.full",
            "value": 101745,
            "unit": "bytes",
            "extra": "raw=317823; brotli=88273; initial_gzip=101605"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102075,
            "unit": "bytes",
            "extra": "raw=318975; brotli=88137; initial_gzip=101901"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102489,
            "unit": "bytes",
            "extra": "raw=319951; brotli=88485; initial_gzip=102320"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105397,
            "unit": "bytes",
            "extra": "raw=329308; brotli=91036; initial_gzip=105223"
          },
          {
            "name": "solid-start.minimal",
            "value": 46875,
            "unit": "bytes",
            "extra": "raw=137335; brotli=41787; initial_gzip=46744"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49997,
            "unit": "bytes",
            "extra": "raw=144879; brotli=44635; initial_gzip=46805"
          },
          {
            "name": "solid-start.full",
            "value": 52131,
            "unit": "bytes",
            "extra": "raw=153045; brotli=46284; initial_gzip=52003"
          },
          {
            "name": "vue-start.minimal",
            "value": 66452,
            "unit": "bytes",
            "extra": "raw=188992; brotli=59367; initial_gzip=66326"
          },
          {
            "name": "vue-start.full",
            "value": 70403,
            "unit": "bytes",
            "extra": "raw=201600; brotli=62738; initial_gzip=70275"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "7471fb859101e6c266bac4604035211b21f1426c",
          "message": "chore: update CodSpeed action and Vitest plugin (#8508)",
          "timestamp": "2026-09-26T21:39:51+02:00",
          "tree_id": "ca7a26e0b3b34c0bb61ec311de3fda83482cb743",
          "url": "https://github.com/TanStack/router/commit/7471fb859101e6c266bac4604035211b21f1426c"
        },
        "date": 1790451732618,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85949,
            "unit": "bytes",
            "extra": "raw=267602; brotli=74869; initial_gzip=85809"
          },
          {
            "name": "react-router.full",
            "value": 89591,
            "unit": "bytes",
            "extra": "raw=279772; brotli=78150; initial_gzip=89451"
          },
          {
            "name": "solid-router.minimal",
            "value": 34329,
            "unit": "bytes",
            "extra": "raw=98275; brotli=31011; initial_gzip=34206"
          },
          {
            "name": "solid-router.full",
            "value": 39347,
            "unit": "bytes",
            "extra": "raw=113388; brotli=35480; initial_gzip=39221"
          },
          {
            "name": "vue-router.minimal",
            "value": 50601,
            "unit": "bytes",
            "extra": "raw=140026; brotli=45893; initial_gzip=50474"
          },
          {
            "name": "vue-router.full",
            "value": 56362,
            "unit": "bytes",
            "extra": "raw=158770; brotli=50892; initial_gzip=56237"
          },
          {
            "name": "react-start.minimal",
            "value": 98504,
            "unit": "bytes",
            "extra": "raw=307883; brotli=85528; initial_gzip=98365"
          },
          {
            "name": "react-start.query-integration",
            "value": 106095,
            "unit": "bytes",
            "extra": "raw=335118; brotli=92094; initial_gzip=105955"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99248,
            "unit": "bytes",
            "extra": "raw=309272; brotli=86209; initial_gzip=98386"
          },
          {
            "name": "react-start.full",
            "value": 101745,
            "unit": "bytes",
            "extra": "raw=317823; brotli=88273; initial_gzip=101605"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102075,
            "unit": "bytes",
            "extra": "raw=318975; brotli=88137; initial_gzip=101901"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 102489,
            "unit": "bytes",
            "extra": "raw=319951; brotli=88485; initial_gzip=102320"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 105397,
            "unit": "bytes",
            "extra": "raw=329308; brotli=91036; initial_gzip=105223"
          },
          {
            "name": "solid-start.minimal",
            "value": 46875,
            "unit": "bytes",
            "extra": "raw=137335; brotli=41787; initial_gzip=46744"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 49997,
            "unit": "bytes",
            "extra": "raw=144879; brotli=44635; initial_gzip=46805"
          },
          {
            "name": "solid-start.full",
            "value": 52131,
            "unit": "bytes",
            "extra": "raw=153045; brotli=46284; initial_gzip=52003"
          },
          {
            "name": "vue-start.minimal",
            "value": 66452,
            "unit": "bytes",
            "extra": "raw=188992; brotli=59367; initial_gzip=66326"
          },
          {
            "name": "vue-start.full",
            "value": 70403,
            "unit": "bytes",
            "extra": "raw=201600; brotli=62738; initial_gzip=70275"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "gerrardsarah@gmail.com",
            "name": "Sarah Gerrard",
            "username": "LadyBluenotes"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "488d046a907d330429e2c807ef95326dad87480f",
          "message": "perf(router,start): update Seroval to 1.6.7 (#8297)\n\n* perf(router,start): update Seroval to 1.6.6\n\n* perf(router,start): update Seroval to 1.6.7\n\n* chore: update seroval to 1.6.7\n\nseroval and seroval-plugins were pinned to ^1.6.2 while 1.6.7 is the\ncurrent release. The type surface is additive: two new options\n(maxBase64Length, compactArrayBufferViews) and an isStream export.\n\nBundle (gzip): router-only scenarios unchanged; Start client bundles\ngrow 532-642 bytes from the upstream typed array and base64 handling.\nreact-start.minimal 98504 -> 99039 (+535).\n\nCo-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>\n\n---------\n\nCo-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-09-26T15:55:05-07:00",
          "tree_id": "54db44218b397cab206ebcbdfed50776b9f2f9cc",
          "url": "https://github.com/TanStack/router/commit/488d046a907d330429e2c807ef95326dad87480f"
        },
        "date": 1790463505697,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85949,
            "unit": "bytes",
            "extra": "raw=267602; brotli=74869; initial_gzip=85809"
          },
          {
            "name": "react-router.full",
            "value": 89591,
            "unit": "bytes",
            "extra": "raw=279772; brotli=78150; initial_gzip=89451"
          },
          {
            "name": "solid-router.minimal",
            "value": 34329,
            "unit": "bytes",
            "extra": "raw=98275; brotli=31011; initial_gzip=34206"
          },
          {
            "name": "solid-router.full",
            "value": 39347,
            "unit": "bytes",
            "extra": "raw=113388; brotli=35480; initial_gzip=39221"
          },
          {
            "name": "vue-router.minimal",
            "value": 50601,
            "unit": "bytes",
            "extra": "raw=140026; brotli=45893; initial_gzip=50474"
          },
          {
            "name": "vue-router.full",
            "value": 56362,
            "unit": "bytes",
            "extra": "raw=158770; brotli=50892; initial_gzip=56237"
          },
          {
            "name": "react-start.minimal",
            "value": 99039,
            "unit": "bytes",
            "extra": "raw=309551; brotli=85939; initial_gzip=98900"
          },
          {
            "name": "react-start.query-integration",
            "value": 106686,
            "unit": "bytes",
            "extra": "raw=336795; brotli=92595; initial_gzip=106545"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99780,
            "unit": "bytes",
            "extra": "raw=310940; brotli=86712; initial_gzip=98923"
          },
          {
            "name": "react-start.full",
            "value": 102282,
            "unit": "bytes",
            "extra": "raw=319508; brotli=88766; initial_gzip=102144"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102715,
            "unit": "bytes",
            "extra": "raw=320844; brotli=88646; initial_gzip=102541"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103131,
            "unit": "bytes",
            "extra": "raw=321820; brotli=89071; initial_gzip=102962"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106027,
            "unit": "bytes",
            "extra": "raw=331181; brotli=91517; initial_gzip=105853"
          },
          {
            "name": "solid-start.minimal",
            "value": 47485,
            "unit": "bytes",
            "extra": "raw=139012; brotli=42292; initial_gzip=47355"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50602,
            "unit": "bytes",
            "extra": "raw=146558; brotli=45139; initial_gzip=47413"
          },
          {
            "name": "solid-start.full",
            "value": 52681,
            "unit": "bytes",
            "extra": "raw=154721; brotli=46752; initial_gzip=52550"
          },
          {
            "name": "vue-start.minimal",
            "value": 67031,
            "unit": "bytes",
            "extra": "raw=190671; brotli=59838; initial_gzip=66904"
          },
          {
            "name": "vue-start.full",
            "value": 70982,
            "unit": "bytes",
            "extra": "raw=203279; brotli=63254; initial_gzip=70854"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "3cdd1af04b3e2d6f777797ee7bddf285318dd9d2",
          "message": "fix(router-core): restore native scroll restoration on reload (#8519)\n\n* test: cover scroll restoration lifecycle handoff\n\n* test: remove temporary scroll lifecycle benchmark\n\n* fix(router-core): hand native scroll restoration back on pagehide",
          "timestamp": "2026-09-27T14:31:49+02:00",
          "tree_id": "d311df36602ff4c2bcf0f4675dc7a1fc2c3b49d2",
          "url": "https://github.com/TanStack/router/commit/3cdd1af04b3e2d6f777797ee7bddf285318dd9d2"
        },
        "date": 1790512472869,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85945,
            "unit": "bytes",
            "extra": "raw=267626; brotli=74944; initial_gzip=85807"
          },
          {
            "name": "react-router.full",
            "value": 89588,
            "unit": "bytes",
            "extra": "raw=279793; brotli=78161; initial_gzip=89448"
          },
          {
            "name": "solid-router.minimal",
            "value": 34339,
            "unit": "bytes",
            "extra": "raw=98300; brotli=31058; initial_gzip=34213"
          },
          {
            "name": "solid-router.full",
            "value": 39342,
            "unit": "bytes",
            "extra": "raw=113413; brotli=35502; initial_gzip=39216"
          },
          {
            "name": "vue-router.minimal",
            "value": 50606,
            "unit": "bytes",
            "extra": "raw=140051; brotli=45815; initial_gzip=50480"
          },
          {
            "name": "vue-router.full",
            "value": 56357,
            "unit": "bytes",
            "extra": "raw=158795; brotli=50843; initial_gzip=56230"
          },
          {
            "name": "react-start.minimal",
            "value": 99084,
            "unit": "bytes",
            "extra": "raw=309586; brotli=86040; initial_gzip=98942"
          },
          {
            "name": "react-start.query-integration",
            "value": 106692,
            "unit": "bytes",
            "extra": "raw=336835; brotli=92625; initial_gzip=106553"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99820,
            "unit": "bytes",
            "extra": "raw=310975; brotli=86687; initial_gzip=98965"
          },
          {
            "name": "react-start.full",
            "value": 102297,
            "unit": "bytes",
            "extra": "raw=319527; brotli=88817; initial_gzip=102156"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102719,
            "unit": "bytes",
            "extra": "raw=320888; brotli=88723; initial_gzip=102545"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103136,
            "unit": "bytes",
            "extra": "raw=321864; brotli=89040; initial_gzip=102967"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106041,
            "unit": "bytes",
            "extra": "raw=331225; brotli=91513; initial_gzip=105867"
          },
          {
            "name": "solid-start.minimal",
            "value": 47502,
            "unit": "bytes",
            "extra": "raw=139037; brotli=42356; initial_gzip=47373"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50629,
            "unit": "bytes",
            "extra": "raw=146581; brotli=45137; initial_gzip=47440"
          },
          {
            "name": "solid-start.full",
            "value": 52686,
            "unit": "bytes",
            "extra": "raw=154752; brotli=46677; initial_gzip=52558"
          },
          {
            "name": "vue-start.minimal",
            "value": 67042,
            "unit": "bytes",
            "extra": "raw=190696; brotli=59841; initial_gzip=66915"
          },
          {
            "name": "vue-start.full",
            "value": 70992,
            "unit": "bytes",
            "extra": "raw=203304; brotli=63249; initial_gzip=70866"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "f0e751d325c41f262c16ea9b50f4b96c587bc84a",
          "message": "ci: Version Packages (#8497)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-27T16:03:11+02:00",
          "tree_id": "dbf679baed6fb0fa743f5c580747a8d8e61177bb",
          "url": "https://github.com/TanStack/router/commit/f0e751d325c41f262c16ea9b50f4b96c587bc84a"
        },
        "date": 1790517952006,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85945,
            "unit": "bytes",
            "extra": "raw=267626; brotli=74944; initial_gzip=85807"
          },
          {
            "name": "react-router.full",
            "value": 89588,
            "unit": "bytes",
            "extra": "raw=279793; brotli=78161; initial_gzip=89448"
          },
          {
            "name": "solid-router.minimal",
            "value": 34339,
            "unit": "bytes",
            "extra": "raw=98300; brotli=31058; initial_gzip=34213"
          },
          {
            "name": "solid-router.full",
            "value": 39342,
            "unit": "bytes",
            "extra": "raw=113413; brotli=35502; initial_gzip=39216"
          },
          {
            "name": "vue-router.minimal",
            "value": 50606,
            "unit": "bytes",
            "extra": "raw=140051; brotli=45815; initial_gzip=50480"
          },
          {
            "name": "vue-router.full",
            "value": 56357,
            "unit": "bytes",
            "extra": "raw=158795; brotli=50843; initial_gzip=56230"
          },
          {
            "name": "react-start.minimal",
            "value": 99084,
            "unit": "bytes",
            "extra": "raw=309586; brotli=86040; initial_gzip=98942"
          },
          {
            "name": "react-start.query-integration",
            "value": 106692,
            "unit": "bytes",
            "extra": "raw=336835; brotli=92625; initial_gzip=106553"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99820,
            "unit": "bytes",
            "extra": "raw=310975; brotli=86687; initial_gzip=98965"
          },
          {
            "name": "react-start.full",
            "value": 102297,
            "unit": "bytes",
            "extra": "raw=319527; brotli=88817; initial_gzip=102156"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102719,
            "unit": "bytes",
            "extra": "raw=320888; brotli=88723; initial_gzip=102545"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103136,
            "unit": "bytes",
            "extra": "raw=321864; brotli=89040; initial_gzip=102967"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106041,
            "unit": "bytes",
            "extra": "raw=331225; brotli=91513; initial_gzip=105867"
          },
          {
            "name": "solid-start.minimal",
            "value": 47502,
            "unit": "bytes",
            "extra": "raw=139037; brotli=42356; initial_gzip=47373"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50629,
            "unit": "bytes",
            "extra": "raw=146581; brotli=45137; initial_gzip=47440"
          },
          {
            "name": "solid-start.full",
            "value": 52686,
            "unit": "bytes",
            "extra": "raw=154752; brotli=46677; initial_gzip=52558"
          },
          {
            "name": "vue-start.minimal",
            "value": 67042,
            "unit": "bytes",
            "extra": "raw=190696; brotli=59841; initial_gzip=66915"
          },
          {
            "name": "vue-start.full",
            "value": 70992,
            "unit": "bytes",
            "extra": "raw=203304; brotli=63249; initial_gzip=70866"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "ff66a03df4816f44a48a4a37189fc4021b1c8480",
          "message": "perf(react-router): consolidate root match provider (CodSpeed experiment) (#8530)\n\nperf(react-router): consolidate root match context provider",
          "timestamp": "2026-09-27T21:31:39+02:00",
          "tree_id": "c34ad22a1c046fe03d99757e2d3319976d69bbff",
          "url": "https://github.com/TanStack/router/commit/ff66a03df4816f44a48a4a37189fc4021b1c8480"
        },
        "date": 1790537699212,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85944,
            "unit": "bytes",
            "extra": "raw=267590; brotli=74849; initial_gzip=85803"
          },
          {
            "name": "react-router.full",
            "value": 89586,
            "unit": "bytes",
            "extra": "raw=279756; brotli=78104; initial_gzip=89444"
          },
          {
            "name": "solid-router.minimal",
            "value": 34339,
            "unit": "bytes",
            "extra": "raw=98300; brotli=31058; initial_gzip=34213"
          },
          {
            "name": "solid-router.full",
            "value": 39342,
            "unit": "bytes",
            "extra": "raw=113413; brotli=35502; initial_gzip=39216"
          },
          {
            "name": "vue-router.minimal",
            "value": 50606,
            "unit": "bytes",
            "extra": "raw=140051; brotli=45815; initial_gzip=50480"
          },
          {
            "name": "vue-router.full",
            "value": 56357,
            "unit": "bytes",
            "extra": "raw=158795; brotli=50843; initial_gzip=56230"
          },
          {
            "name": "react-start.minimal",
            "value": 99081,
            "unit": "bytes",
            "extra": "raw=309549; brotli=85967; initial_gzip=98939"
          },
          {
            "name": "react-start.query-integration",
            "value": 106685,
            "unit": "bytes",
            "extra": "raw=336798; brotli=92634; initial_gzip=106544"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99817,
            "unit": "bytes",
            "extra": "raw=310938; brotli=86767; initial_gzip=98961"
          },
          {
            "name": "react-start.full",
            "value": 102293,
            "unit": "bytes",
            "extra": "raw=319490; brotli=88815; initial_gzip=102152"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102718,
            "unit": "bytes",
            "extra": "raw=320851; brotli=88712; initial_gzip=102544"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103134,
            "unit": "bytes",
            "extra": "raw=321827; brotli=89111; initial_gzip=102965"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106036,
            "unit": "bytes",
            "extra": "raw=331188; brotli=91528; initial_gzip=105862"
          },
          {
            "name": "solid-start.minimal",
            "value": 47502,
            "unit": "bytes",
            "extra": "raw=139037; brotli=42356; initial_gzip=47373"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50629,
            "unit": "bytes",
            "extra": "raw=146581; brotli=45137; initial_gzip=47440"
          },
          {
            "name": "solid-start.full",
            "value": 52686,
            "unit": "bytes",
            "extra": "raw=154752; brotli=46677; initial_gzip=52558"
          },
          {
            "name": "vue-start.minimal",
            "value": 67042,
            "unit": "bytes",
            "extra": "raw=190696; brotli=59841; initial_gzip=66915"
          },
          {
            "name": "vue-start.full",
            "value": 70992,
            "unit": "bytes",
            "extra": "raw=203304; brotli=63249; initial_gzip=70866"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "60b8ad1ad00812bf966a8eeee6be238c37ddad74",
          "message": "perf(react-router): omit inactive route wrapper components (#8529)\n\n* perf(react-router): omit inactive route wrapper components\n\n* perf(react-router): omit inactive route wrapper components [Self-Healing CI Rerun]\n\n---------\n\nCo-authored-by: nx-cloud[bot] <71083854+nx-cloud[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-27T22:02:22+02:00",
          "tree_id": "068e2c5edecf56b62252a8cc1dba8826f92b587f",
          "url": "https://github.com/TanStack/router/commit/60b8ad1ad00812bf966a8eeee6be238c37ddad74"
        },
        "date": 1790539528841,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85961,
            "unit": "bytes",
            "extra": "raw=267648; brotli=74919; initial_gzip=85822"
          },
          {
            "name": "react-router.full",
            "value": 89608,
            "unit": "bytes",
            "extra": "raw=279816; brotli=78149; initial_gzip=89469"
          },
          {
            "name": "solid-router.minimal",
            "value": 34339,
            "unit": "bytes",
            "extra": "raw=98300; brotli=31058; initial_gzip=34213"
          },
          {
            "name": "solid-router.full",
            "value": 39342,
            "unit": "bytes",
            "extra": "raw=113413; brotli=35502; initial_gzip=39216"
          },
          {
            "name": "vue-router.minimal",
            "value": 50606,
            "unit": "bytes",
            "extra": "raw=140051; brotli=45815; initial_gzip=50480"
          },
          {
            "name": "vue-router.full",
            "value": 56357,
            "unit": "bytes",
            "extra": "raw=158795; brotli=50843; initial_gzip=56230"
          },
          {
            "name": "react-start.minimal",
            "value": 99102,
            "unit": "bytes",
            "extra": "raw=309607; brotli=86075; initial_gzip=98963"
          },
          {
            "name": "react-start.query-integration",
            "value": 106706,
            "unit": "bytes",
            "extra": "raw=336856; brotli=92698; initial_gzip=106565"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99844,
            "unit": "bytes",
            "extra": "raw=310996; brotli=86750; initial_gzip=98984"
          },
          {
            "name": "react-start.full",
            "value": 102317,
            "unit": "bytes",
            "extra": "raw=319550; brotli=88651; initial_gzip=102178"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102738,
            "unit": "bytes",
            "extra": "raw=320906; brotli=88768; initial_gzip=102564"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103157,
            "unit": "bytes",
            "extra": "raw=321882; brotli=89065; initial_gzip=102988"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106049,
            "unit": "bytes",
            "extra": "raw=331241; brotli=91507; initial_gzip=105875"
          },
          {
            "name": "solid-start.minimal",
            "value": 47502,
            "unit": "bytes",
            "extra": "raw=139037; brotli=42356; initial_gzip=47373"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50629,
            "unit": "bytes",
            "extra": "raw=146581; brotli=45137; initial_gzip=47440"
          },
          {
            "name": "solid-start.full",
            "value": 52686,
            "unit": "bytes",
            "extra": "raw=154752; brotli=46677; initial_gzip=52558"
          },
          {
            "name": "vue-start.minimal",
            "value": 67042,
            "unit": "bytes",
            "extra": "raw=190696; brotli=59841; initial_gzip=66915"
          },
          {
            "name": "vue-start.full",
            "value": 70992,
            "unit": "bytes",
            "extra": "raw=203304; brotli=63249; initial_gzip=70866"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "05223c2ada4d48af4b3881f10e3b6261898b2d40",
          "message": "perf(start): defer sitemap dependencies until generation (#8533)\n\n* perf(start): defer sitemap dependencies until generation\n\n* Delete packages/start-plugin-core/tests/sitemap-import.test.ts\n\n* perf(start): defer sitemap dependencies until generation [Self-Healing CI Rerun]\n\n---------\n\nCo-authored-by: nx-cloud[bot] <71083854+nx-cloud[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-28T00:07:58+02:00",
          "tree_id": "30364763247e26fac3ef452c4e87657a97c64089",
          "url": "https://github.com/TanStack/router/commit/05223c2ada4d48af4b3881f10e3b6261898b2d40"
        },
        "date": 1790547076359,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85961,
            "unit": "bytes",
            "extra": "raw=267648; brotli=74919; initial_gzip=85822"
          },
          {
            "name": "react-router.full",
            "value": 89608,
            "unit": "bytes",
            "extra": "raw=279816; brotli=78149; initial_gzip=89469"
          },
          {
            "name": "solid-router.minimal",
            "value": 34339,
            "unit": "bytes",
            "extra": "raw=98300; brotli=31058; initial_gzip=34213"
          },
          {
            "name": "solid-router.full",
            "value": 39342,
            "unit": "bytes",
            "extra": "raw=113413; brotli=35502; initial_gzip=39216"
          },
          {
            "name": "vue-router.minimal",
            "value": 50606,
            "unit": "bytes",
            "extra": "raw=140051; brotli=45815; initial_gzip=50480"
          },
          {
            "name": "vue-router.full",
            "value": 56357,
            "unit": "bytes",
            "extra": "raw=158795; brotli=50843; initial_gzip=56230"
          },
          {
            "name": "react-start.minimal",
            "value": 99102,
            "unit": "bytes",
            "extra": "raw=309607; brotli=86075; initial_gzip=98963"
          },
          {
            "name": "react-start.query-integration",
            "value": 106706,
            "unit": "bytes",
            "extra": "raw=336856; brotli=92698; initial_gzip=106565"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99844,
            "unit": "bytes",
            "extra": "raw=310996; brotli=86750; initial_gzip=98984"
          },
          {
            "name": "react-start.full",
            "value": 102317,
            "unit": "bytes",
            "extra": "raw=319550; brotli=88651; initial_gzip=102178"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102738,
            "unit": "bytes",
            "extra": "raw=320906; brotli=88768; initial_gzip=102564"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103157,
            "unit": "bytes",
            "extra": "raw=321882; brotli=89065; initial_gzip=102988"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106049,
            "unit": "bytes",
            "extra": "raw=331241; brotli=91507; initial_gzip=105875"
          },
          {
            "name": "solid-start.minimal",
            "value": 47502,
            "unit": "bytes",
            "extra": "raw=139037; brotli=42356; initial_gzip=47373"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50629,
            "unit": "bytes",
            "extra": "raw=146581; brotli=45137; initial_gzip=47440"
          },
          {
            "name": "solid-start.full",
            "value": 52686,
            "unit": "bytes",
            "extra": "raw=154752; brotli=46677; initial_gzip=52558"
          },
          {
            "name": "vue-start.minimal",
            "value": 67042,
            "unit": "bytes",
            "extra": "raw=190696; brotli=59841; initial_gzip=66915"
          },
          {
            "name": "vue-start.full",
            "value": 70992,
            "unit": "bytes",
            "extra": "raw=203304; brotli=63249; initial_gzip=70866"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "bkuzmanoski@icloud.com",
            "name": "bkuzmanoski",
            "username": "bkuzmanoski"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "41ebd288677beacb8eb56953f5f8c26e9d33313e",
          "message": "fix(start-plugin-core): use http scheme for sitemap xmlns (#8127)\n\nfix: use http scheme for sitemap xmlns per sitemaps.org spec",
          "timestamp": "2026-09-28T00:48:33+02:00",
          "tree_id": "fcd61433e1a4934ce2cfdd0099f9c3b333db829c",
          "url": "https://github.com/TanStack/router/commit/41ebd288677beacb8eb56953f5f8c26e9d33313e"
        },
        "date": 1790549616303,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85961,
            "unit": "bytes",
            "extra": "raw=267648; brotli=74919; initial_gzip=85822"
          },
          {
            "name": "react-router.full",
            "value": 89608,
            "unit": "bytes",
            "extra": "raw=279816; brotli=78149; initial_gzip=89469"
          },
          {
            "name": "solid-router.minimal",
            "value": 34339,
            "unit": "bytes",
            "extra": "raw=98300; brotli=31058; initial_gzip=34213"
          },
          {
            "name": "solid-router.full",
            "value": 39342,
            "unit": "bytes",
            "extra": "raw=113413; brotli=35502; initial_gzip=39216"
          },
          {
            "name": "vue-router.minimal",
            "value": 50606,
            "unit": "bytes",
            "extra": "raw=140051; brotli=45815; initial_gzip=50480"
          },
          {
            "name": "vue-router.full",
            "value": 56357,
            "unit": "bytes",
            "extra": "raw=158795; brotli=50843; initial_gzip=56230"
          },
          {
            "name": "react-start.minimal",
            "value": 99102,
            "unit": "bytes",
            "extra": "raw=309607; brotli=86075; initial_gzip=98963"
          },
          {
            "name": "react-start.query-integration",
            "value": 106706,
            "unit": "bytes",
            "extra": "raw=336856; brotli=92698; initial_gzip=106565"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99844,
            "unit": "bytes",
            "extra": "raw=310996; brotli=86750; initial_gzip=98984"
          },
          {
            "name": "react-start.full",
            "value": 102317,
            "unit": "bytes",
            "extra": "raw=319550; brotli=88651; initial_gzip=102178"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102738,
            "unit": "bytes",
            "extra": "raw=320906; brotli=88768; initial_gzip=102564"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103157,
            "unit": "bytes",
            "extra": "raw=321882; brotli=89065; initial_gzip=102988"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106049,
            "unit": "bytes",
            "extra": "raw=331241; brotli=91507; initial_gzip=105875"
          },
          {
            "name": "solid-start.minimal",
            "value": 47502,
            "unit": "bytes",
            "extra": "raw=139037; brotli=42356; initial_gzip=47373"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50629,
            "unit": "bytes",
            "extra": "raw=146581; brotli=45137; initial_gzip=47440"
          },
          {
            "name": "solid-start.full",
            "value": 52686,
            "unit": "bytes",
            "extra": "raw=154752; brotli=46677; initial_gzip=52558"
          },
          {
            "name": "vue-start.minimal",
            "value": 67042,
            "unit": "bytes",
            "extra": "raw=190696; brotli=59841; initial_gzip=66915"
          },
          {
            "name": "vue-start.full",
            "value": 70992,
            "unit": "bytes",
            "extra": "raw=203304; brotli=63249; initial_gzip=70866"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "614bc27034c8ec98747bf305ed41d4a619640949",
          "message": "chore(deps): update TanStack Store to 0.11.2 (#8568)\n\n* chore(deps): update TanStack Store to 0.11.2\n\n* chore(deps): regenerate Store 0.11.2 lockfile",
          "timestamp": "2026-09-30T12:42:07+02:00",
          "tree_id": "ba9fce7de0db6f10fe7560a4fa9def2e40fed2b8",
          "url": "https://github.com/TanStack/router/commit/614bc27034c8ec98747bf305ed41d4a619640949"
        },
        "date": 1790765125796,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85964,
            "unit": "bytes",
            "extra": "raw=267660; brotli=75042; initial_gzip=85823"
          },
          {
            "name": "react-router.full",
            "value": 89610,
            "unit": "bytes",
            "extra": "raw=279828; brotli=78110; initial_gzip=89470"
          },
          {
            "name": "solid-router.minimal",
            "value": 34339,
            "unit": "bytes",
            "extra": "raw=98300; brotli=31058; initial_gzip=34213"
          },
          {
            "name": "solid-router.full",
            "value": 39342,
            "unit": "bytes",
            "extra": "raw=113413; brotli=35502; initial_gzip=39216"
          },
          {
            "name": "vue-router.minimal",
            "value": 50610,
            "unit": "bytes",
            "extra": "raw=140062; brotli=45847; initial_gzip=50484"
          },
          {
            "name": "vue-router.full",
            "value": 56362,
            "unit": "bytes",
            "extra": "raw=158807; brotli=50876; initial_gzip=56235"
          },
          {
            "name": "react-start.minimal",
            "value": 99110,
            "unit": "bytes",
            "extra": "raw=309619; brotli=86023; initial_gzip=98969"
          },
          {
            "name": "react-start.query-integration",
            "value": 106702,
            "unit": "bytes",
            "extra": "raw=336868; brotli=92627; initial_gzip=106562"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99854,
            "unit": "bytes",
            "extra": "raw=311008; brotli=86834; initial_gzip=98991"
          },
          {
            "name": "react-start.full",
            "value": 102324,
            "unit": "bytes",
            "extra": "raw=319561; brotli=88743; initial_gzip=102183"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102742,
            "unit": "bytes",
            "extra": "raw=320917; brotli=88773; initial_gzip=102568"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103162,
            "unit": "bytes",
            "extra": "raw=321893; brotli=89063; initial_gzip=102993"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106056,
            "unit": "bytes",
            "extra": "raw=331252; brotli=91561; initial_gzip=105882"
          },
          {
            "name": "solid-start.minimal",
            "value": 47502,
            "unit": "bytes",
            "extra": "raw=139037; brotli=42356; initial_gzip=47373"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50629,
            "unit": "bytes",
            "extra": "raw=146581; brotli=45137; initial_gzip=47440"
          },
          {
            "name": "solid-start.full",
            "value": 52686,
            "unit": "bytes",
            "extra": "raw=154752; brotli=46677; initial_gzip=52558"
          },
          {
            "name": "vue-start.minimal",
            "value": 67049,
            "unit": "bytes",
            "extra": "raw=190708; brotli=59795; initial_gzip=66922"
          },
          {
            "name": "vue-start.full",
            "value": 70999,
            "unit": "bytes",
            "extra": "raw=203316; brotli=63198; initial_gzip=70873"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "tannerlinsley@gmail.com",
            "name": "Tanner Linsley",
            "username": "tannerlinsley"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "d521abd71c69f1ff010bb3def4d417cb5fa058cb",
          "message": "fix(start): align server function transport behavior (#8573)",
          "timestamp": "2026-09-30T11:29:54-06:00",
          "tree_id": "b6c52c0a4ba160b479bfcd28bfd555e0dec4185e",
          "url": "https://github.com/TanStack/router/commit/d521abd71c69f1ff010bb3def4d417cb5fa058cb"
        },
        "date": 1790789604456,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85964,
            "unit": "bytes",
            "extra": "raw=267660; brotli=75042; initial_gzip=85823"
          },
          {
            "name": "react-router.full",
            "value": 89610,
            "unit": "bytes",
            "extra": "raw=279828; brotli=78110; initial_gzip=89470"
          },
          {
            "name": "solid-router.minimal",
            "value": 34339,
            "unit": "bytes",
            "extra": "raw=98300; brotli=31058; initial_gzip=34213"
          },
          {
            "name": "solid-router.full",
            "value": 39342,
            "unit": "bytes",
            "extra": "raw=113413; brotli=35502; initial_gzip=39216"
          },
          {
            "name": "vue-router.minimal",
            "value": 50610,
            "unit": "bytes",
            "extra": "raw=140062; brotli=45847; initial_gzip=50484"
          },
          {
            "name": "vue-router.full",
            "value": 56362,
            "unit": "bytes",
            "extra": "raw=158807; brotli=50876; initial_gzip=56235"
          },
          {
            "name": "react-start.minimal",
            "value": 99110,
            "unit": "bytes",
            "extra": "raw=309619; brotli=86023; initial_gzip=98969"
          },
          {
            "name": "react-start.query-integration",
            "value": 106702,
            "unit": "bytes",
            "extra": "raw=336868; brotli=92627; initial_gzip=106562"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99854,
            "unit": "bytes",
            "extra": "raw=311008; brotli=86834; initial_gzip=98991"
          },
          {
            "name": "react-start.full",
            "value": 102338,
            "unit": "bytes",
            "extra": "raw=319594; brotli=88862; initial_gzip=102197"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102742,
            "unit": "bytes",
            "extra": "raw=320917; brotli=88773; initial_gzip=102568"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103162,
            "unit": "bytes",
            "extra": "raw=321893; brotli=89063; initial_gzip=102993"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106069,
            "unit": "bytes",
            "extra": "raw=331285; brotli=91550; initial_gzip=105895"
          },
          {
            "name": "solid-start.minimal",
            "value": 47502,
            "unit": "bytes",
            "extra": "raw=139037; brotli=42356; initial_gzip=47373"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50629,
            "unit": "bytes",
            "extra": "raw=146581; brotli=45137; initial_gzip=47440"
          },
          {
            "name": "solid-start.full",
            "value": 52703,
            "unit": "bytes",
            "extra": "raw=154785; brotli=46766; initial_gzip=52573"
          },
          {
            "name": "vue-start.minimal",
            "value": 67049,
            "unit": "bytes",
            "extra": "raw=190708; brotli=59795; initial_gzip=66922"
          },
          {
            "name": "vue-start.full",
            "value": 71012,
            "unit": "bytes",
            "extra": "raw=203349; brotli=63201; initial_gzip=70886"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "57e126e99dbd86f735ead2ba98ba5e98ef0cc668",
          "message": "ci: Version Packages (#8531)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-09-30T11:41:29-06:00",
          "tree_id": "77135e753f79ac9f84cda77c1fa98bf86184261a",
          "url": "https://github.com/TanStack/router/commit/57e126e99dbd86f735ead2ba98ba5e98ef0cc668"
        },
        "date": 1790790234181,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85964,
            "unit": "bytes",
            "extra": "raw=267660; brotli=75042; initial_gzip=85823"
          },
          {
            "name": "react-router.full",
            "value": 89610,
            "unit": "bytes",
            "extra": "raw=279828; brotli=78110; initial_gzip=89470"
          },
          {
            "name": "solid-router.minimal",
            "value": 34339,
            "unit": "bytes",
            "extra": "raw=98300; brotli=31058; initial_gzip=34213"
          },
          {
            "name": "solid-router.full",
            "value": 39342,
            "unit": "bytes",
            "extra": "raw=113413; brotli=35502; initial_gzip=39216"
          },
          {
            "name": "vue-router.minimal",
            "value": 50610,
            "unit": "bytes",
            "extra": "raw=140062; brotli=45847; initial_gzip=50484"
          },
          {
            "name": "vue-router.full",
            "value": 56362,
            "unit": "bytes",
            "extra": "raw=158807; brotli=50876; initial_gzip=56235"
          },
          {
            "name": "react-start.minimal",
            "value": 99110,
            "unit": "bytes",
            "extra": "raw=309619; brotli=86023; initial_gzip=98969"
          },
          {
            "name": "react-start.query-integration",
            "value": 106702,
            "unit": "bytes",
            "extra": "raw=336868; brotli=92627; initial_gzip=106562"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99854,
            "unit": "bytes",
            "extra": "raw=311008; brotli=86834; initial_gzip=98991"
          },
          {
            "name": "react-start.full",
            "value": 102338,
            "unit": "bytes",
            "extra": "raw=319594; brotli=88862; initial_gzip=102197"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102742,
            "unit": "bytes",
            "extra": "raw=320917; brotli=88773; initial_gzip=102568"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103162,
            "unit": "bytes",
            "extra": "raw=321893; brotli=89063; initial_gzip=102993"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106069,
            "unit": "bytes",
            "extra": "raw=331285; brotli=91550; initial_gzip=105895"
          },
          {
            "name": "solid-start.minimal",
            "value": 47502,
            "unit": "bytes",
            "extra": "raw=139037; brotli=42356; initial_gzip=47373"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50629,
            "unit": "bytes",
            "extra": "raw=146581; brotli=45137; initial_gzip=47440"
          },
          {
            "name": "solid-start.full",
            "value": 52703,
            "unit": "bytes",
            "extra": "raw=154785; brotli=46766; initial_gzip=52573"
          },
          {
            "name": "vue-start.minimal",
            "value": 67049,
            "unit": "bytes",
            "extra": "raw=190708; brotli=59795; initial_gzip=66922"
          },
          {
            "name": "vue-start.full",
            "value": 71012,
            "unit": "bytes",
            "extra": "raw=203349; brotli=63201; initial_gzip=70886"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "d35aab425b07b46e222a507c0f0239644669757b",
          "message": "fix(router): cancel pending link preload before navigation (#8579)",
          "timestamp": "2026-10-01T13:52:43+02:00",
          "tree_id": "350c2792d7ead6104f57c921026011c2c00996ec",
          "url": "https://github.com/TanStack/router/commit/d35aab425b07b46e222a507c0f0239644669757b"
        },
        "date": 1790855771903,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85965,
            "unit": "bytes",
            "extra": "raw=267666; brotli=74909; initial_gzip=85826"
          },
          {
            "name": "react-router.full",
            "value": 89608,
            "unit": "bytes",
            "extra": "raw=279834; brotli=78148; initial_gzip=89470"
          },
          {
            "name": "solid-router.minimal",
            "value": 34339,
            "unit": "bytes",
            "extra": "raw=98306; brotli=31121; initial_gzip=34215"
          },
          {
            "name": "solid-router.full",
            "value": 39345,
            "unit": "bytes",
            "extra": "raw=113419; brotli=35473; initial_gzip=39219"
          },
          {
            "name": "vue-router.minimal",
            "value": 50615,
            "unit": "bytes",
            "extra": "raw=140066; brotli=45789; initial_gzip=50487"
          },
          {
            "name": "vue-router.full",
            "value": 56366,
            "unit": "bytes",
            "extra": "raw=158811; brotli=50893; initial_gzip=56237"
          },
          {
            "name": "react-start.minimal",
            "value": 99110,
            "unit": "bytes",
            "extra": "raw=309625; brotli=86043; initial_gzip=98971"
          },
          {
            "name": "react-start.query-integration",
            "value": 106704,
            "unit": "bytes",
            "extra": "raw=336874; brotli=92639; initial_gzip=106563"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99847,
            "unit": "bytes",
            "extra": "raw=311014; brotli=86722; initial_gzip=98993"
          },
          {
            "name": "react-start.full",
            "value": 102336,
            "unit": "bytes",
            "extra": "raw=319599; brotli=88849; initial_gzip=102198"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102743,
            "unit": "bytes",
            "extra": "raw=320923; brotli=88560; initial_gzip=102569"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103162,
            "unit": "bytes",
            "extra": "raw=321899; brotli=89011; initial_gzip=102993"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106070,
            "unit": "bytes",
            "extra": "raw=331291; brotli=91483; initial_gzip=105896"
          },
          {
            "name": "solid-start.minimal",
            "value": 47504,
            "unit": "bytes",
            "extra": "raw=139043; brotli=42342; initial_gzip=47377"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50633,
            "unit": "bytes",
            "extra": "raw=146587; brotli=45094; initial_gzip=47445"
          },
          {
            "name": "solid-start.full",
            "value": 52704,
            "unit": "bytes",
            "extra": "raw=154791; brotli=46745; initial_gzip=52576"
          },
          {
            "name": "vue-start.minimal",
            "value": 67052,
            "unit": "bytes",
            "extra": "raw=190712; brotli=59836; initial_gzip=66925"
          },
          {
            "name": "vue-start.full",
            "value": 71013,
            "unit": "bytes",
            "extra": "raw=203353; brotli=63253; initial_gzip=70889"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "gerrardsarah@gmail.com",
            "name": "Sarah Gerrard",
            "username": "LadyBluenotes"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "1f0f20a3206a28365d74fd2485b9a8eedbf74dd0",
          "message": "chore(react-start-rsc): upgrade Rspack to 2.2.7 (#8542)\n\nCo-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-10-01T20:50:06+02:00",
          "tree_id": "085c03d1b9172ed4a5683d02462c2e664e962b45",
          "url": "https://github.com/TanStack/router/commit/1f0f20a3206a28365d74fd2485b9a8eedbf74dd0"
        },
        "date": 1790880753560,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85965,
            "unit": "bytes",
            "extra": "raw=267666; brotli=74909; initial_gzip=85826"
          },
          {
            "name": "react-router.full",
            "value": 89608,
            "unit": "bytes",
            "extra": "raw=279834; brotli=78148; initial_gzip=89470"
          },
          {
            "name": "solid-router.minimal",
            "value": 34339,
            "unit": "bytes",
            "extra": "raw=98306; brotli=31121; initial_gzip=34215"
          },
          {
            "name": "solid-router.full",
            "value": 39345,
            "unit": "bytes",
            "extra": "raw=113419; brotli=35473; initial_gzip=39219"
          },
          {
            "name": "vue-router.minimal",
            "value": 50615,
            "unit": "bytes",
            "extra": "raw=140066; brotli=45789; initial_gzip=50487"
          },
          {
            "name": "vue-router.full",
            "value": 56366,
            "unit": "bytes",
            "extra": "raw=158811; brotli=50893; initial_gzip=56237"
          },
          {
            "name": "react-start.minimal",
            "value": 99110,
            "unit": "bytes",
            "extra": "raw=309625; brotli=86043; initial_gzip=98971"
          },
          {
            "name": "react-start.query-integration",
            "value": 106704,
            "unit": "bytes",
            "extra": "raw=336874; brotli=92639; initial_gzip=106563"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99847,
            "unit": "bytes",
            "extra": "raw=311014; brotli=86722; initial_gzip=98993"
          },
          {
            "name": "react-start.full",
            "value": 102336,
            "unit": "bytes",
            "extra": "raw=319599; brotli=88849; initial_gzip=102198"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102741,
            "unit": "bytes",
            "extra": "raw=320924; brotli=88679; initial_gzip=102567"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103161,
            "unit": "bytes",
            "extra": "raw=321900; brotli=89155; initial_gzip=102993"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106069,
            "unit": "bytes",
            "extra": "raw=331296; brotli=91549; initial_gzip=105895"
          },
          {
            "name": "solid-start.minimal",
            "value": 47504,
            "unit": "bytes",
            "extra": "raw=139043; brotli=42342; initial_gzip=47377"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50633,
            "unit": "bytes",
            "extra": "raw=146587; brotli=45094; initial_gzip=47445"
          },
          {
            "name": "solid-start.full",
            "value": 52704,
            "unit": "bytes",
            "extra": "raw=154791; brotli=46745; initial_gzip=52576"
          },
          {
            "name": "vue-start.minimal",
            "value": 67052,
            "unit": "bytes",
            "extra": "raw=190712; brotli=59836; initial_gzip=66925"
          },
          {
            "name": "vue-start.full",
            "value": 71013,
            "unit": "bytes",
            "extra": "raw=203353; brotli=63253; initial_gzip=70889"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "2413cc009826fba4f97b166a35a8a50a4a8fe4bb",
          "message": "perf(react-router): reduce component nesting per route match (#8594)\n\n* perf(react-router): reduce component nesting per route match\n\n* make it stable between server and client",
          "timestamp": "2026-10-03T22:33:29+02:00",
          "tree_id": "3813d31f1dd795296aa7f0ebb7a07def2d7064e5",
          "url": "https://github.com/TanStack/router/commit/2413cc009826fba4f97b166a35a8a50a4a8fe4bb"
        },
        "date": 1791059773968,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85956,
            "unit": "bytes",
            "extra": "raw=267639; brotli=75000; initial_gzip=85816"
          },
          {
            "name": "react-router.full",
            "value": 89603,
            "unit": "bytes",
            "extra": "raw=279807; brotli=78196; initial_gzip=89462"
          },
          {
            "name": "solid-router.minimal",
            "value": 34339,
            "unit": "bytes",
            "extra": "raw=98306; brotli=31121; initial_gzip=34215"
          },
          {
            "name": "solid-router.full",
            "value": 39345,
            "unit": "bytes",
            "extra": "raw=113419; brotli=35473; initial_gzip=39219"
          },
          {
            "name": "vue-router.minimal",
            "value": 50615,
            "unit": "bytes",
            "extra": "raw=140066; brotli=45789; initial_gzip=50487"
          },
          {
            "name": "vue-router.full",
            "value": 56366,
            "unit": "bytes",
            "extra": "raw=158811; brotli=50893; initial_gzip=56237"
          },
          {
            "name": "react-start.minimal",
            "value": 99101,
            "unit": "bytes",
            "extra": "raw=309598; brotli=86060; initial_gzip=98962"
          },
          {
            "name": "react-start.query-integration",
            "value": 106705,
            "unit": "bytes",
            "extra": "raw=336847; brotli=92665; initial_gzip=106564"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99840,
            "unit": "bytes",
            "extra": "raw=310987; brotli=86793; initial_gzip=98983"
          },
          {
            "name": "react-start.full",
            "value": 102328,
            "unit": "bytes",
            "extra": "raw=319572; brotli=88792; initial_gzip=102187"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102739,
            "unit": "bytes",
            "extra": "raw=320885; brotli=88735; initial_gzip=102565"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103161,
            "unit": "bytes",
            "extra": "raw=321861; brotli=89105; initial_gzip=102993"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106070,
            "unit": "bytes",
            "extra": "raw=331257; brotli=91480; initial_gzip=105896"
          },
          {
            "name": "solid-start.minimal",
            "value": 47504,
            "unit": "bytes",
            "extra": "raw=139043; brotli=42342; initial_gzip=47377"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50633,
            "unit": "bytes",
            "extra": "raw=146587; brotli=45094; initial_gzip=47445"
          },
          {
            "name": "solid-start.full",
            "value": 52704,
            "unit": "bytes",
            "extra": "raw=154791; brotli=46745; initial_gzip=52576"
          },
          {
            "name": "vue-start.minimal",
            "value": 67052,
            "unit": "bytes",
            "extra": "raw=190712; brotli=59836; initial_gzip=66925"
          },
          {
            "name": "vue-start.full",
            "value": 71013,
            "unit": "bytes",
            "extra": "raw=203353; brotli=63253; initial_gzip=70889"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "dfe3dea88a28400db1677111e2b15ae7914782c2",
          "message": "perf(router-core, history): small parsing and bundle-size cleanups (#8605)\n\n* fix(history): keep a leading query or fragment out of parseHref's pathname\n\nparseHref compared the '?' and '#' indexes with '> 0', so an href that\nstarts with a query or fragment (reachable via hash history '/#?x=1'\nor memory entries) kept it in the pathname as well, and the router\nlocation became '?x=1?x=1'.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(history): read hash-history locations with indexOf/slice\n\nReplace split('#').slice(1)/join('#') with one indexOf and two slices\nwhen reading the hash-history location. Characterization tests from\n#8351 cover nested fragments, encoded '#', and an empty hash.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(router-core,history): use slice where substring bounds are ordered\n\nEvery converted call has non-negative, ordered bounds (fixed offsets,\nindexOf results within the same segment, or guarded by a '<' check).\nextractParams' affix-stripping calls and the wildcard-tail suffix in\nparseSegments keep substring: their bounds can cross.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(router-core,history): drop a duplicated flag and a createHref wrapper\n\nbuildLocation's currentMatch now reads the location through current(),\nwhich already marks the build as location-dependent. Browser history\npasses its createHref directly; createHistory already wraps it.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-04T18:52:45+02:00",
          "tree_id": "3915d93a94ae88a1b9201bfe724b49089f94a326",
          "url": "https://github.com/TanStack/router/commit/dfe3dea88a28400db1677111e2b15ae7914782c2"
        },
        "date": 1791132988121,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85944,
            "unit": "bytes",
            "extra": "raw=267587; brotli=75010; initial_gzip=85804"
          },
          {
            "name": "react-router.full",
            "value": 89588,
            "unit": "bytes",
            "extra": "raw=279755; brotli=78218; initial_gzip=89449"
          },
          {
            "name": "solid-router.minimal",
            "value": 34326,
            "unit": "bytes",
            "extra": "raw=98254; brotli=31015; initial_gzip=34200"
          },
          {
            "name": "solid-router.full",
            "value": 39332,
            "unit": "bytes",
            "extra": "raw=113367; brotli=35500; initial_gzip=39204"
          },
          {
            "name": "vue-router.minimal",
            "value": 50608,
            "unit": "bytes",
            "extra": "raw=140014; brotli=45828; initial_gzip=50480"
          },
          {
            "name": "vue-router.full",
            "value": 56353,
            "unit": "bytes",
            "extra": "raw=158759; brotli=50951; initial_gzip=56226"
          },
          {
            "name": "react-start.minimal",
            "value": 99089,
            "unit": "bytes",
            "extra": "raw=309546; brotli=86110; initial_gzip=98949"
          },
          {
            "name": "react-start.query-integration",
            "value": 106689,
            "unit": "bytes",
            "extra": "raw=336795; brotli=92574; initial_gzip=106549"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99828,
            "unit": "bytes",
            "extra": "raw=310935; brotli=86701; initial_gzip=98969"
          },
          {
            "name": "react-start.full",
            "value": 102317,
            "unit": "bytes",
            "extra": "raw=319520; brotli=88849; initial_gzip=102177"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102731,
            "unit": "bytes",
            "extra": "raw=320839; brotli=88740; initial_gzip=102557"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103152,
            "unit": "bytes",
            "extra": "raw=321815; brotli=89097; initial_gzip=102984"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106061,
            "unit": "bytes",
            "extra": "raw=331211; brotli=91614; initial_gzip=105887"
          },
          {
            "name": "solid-start.minimal",
            "value": 47491,
            "unit": "bytes",
            "extra": "raw=138991; brotli=42261; initial_gzip=47363"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50618,
            "unit": "bytes",
            "extra": "raw=146535; brotli=45230; initial_gzip=47428"
          },
          {
            "name": "solid-start.full",
            "value": 52693,
            "unit": "bytes",
            "extra": "raw=154739; brotli=46711; initial_gzip=52563"
          },
          {
            "name": "vue-start.minimal",
            "value": 67043,
            "unit": "bytes",
            "extra": "raw=190660; brotli=59816; initial_gzip=66916"
          },
          {
            "name": "vue-start.full",
            "value": 71009,
            "unit": "bytes",
            "extra": "raw=203301; brotli=63183; initial_gzip=70882"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "2741b159af279ce6db14c5e85aa8671ddbed1b9e",
          "message": "test(benchmarks): add a client-nav scenario for departing, staying and mounting Links (#8604)\n\n* test(benchmarks): add a client-nav scenario for departing, staying and mounting Links\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(benchmarks): size link-churn to 60 staying and 200 departing Links\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(benchmarks): halve link-churn to 30 staying and 100 departing Links\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-04T19:25:58+02:00",
          "tree_id": "98c9d0a64e73bfb63aab65adbee3bfe319fa2537",
          "url": "https://github.com/TanStack/router/commit/2741b159af279ce6db14c5e85aa8671ddbed1b9e"
        },
        "date": 1791134962683,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85944,
            "unit": "bytes",
            "extra": "raw=267587; brotli=75010; initial_gzip=85804"
          },
          {
            "name": "react-router.full",
            "value": 89588,
            "unit": "bytes",
            "extra": "raw=279755; brotli=78218; initial_gzip=89449"
          },
          {
            "name": "solid-router.minimal",
            "value": 34326,
            "unit": "bytes",
            "extra": "raw=98254; brotli=31015; initial_gzip=34200"
          },
          {
            "name": "solid-router.full",
            "value": 39332,
            "unit": "bytes",
            "extra": "raw=113367; brotli=35500; initial_gzip=39204"
          },
          {
            "name": "vue-router.minimal",
            "value": 50608,
            "unit": "bytes",
            "extra": "raw=140014; brotli=45828; initial_gzip=50480"
          },
          {
            "name": "vue-router.full",
            "value": 56353,
            "unit": "bytes",
            "extra": "raw=158759; brotli=50951; initial_gzip=56226"
          },
          {
            "name": "react-start.minimal",
            "value": 99089,
            "unit": "bytes",
            "extra": "raw=309546; brotli=86110; initial_gzip=98949"
          },
          {
            "name": "react-start.query-integration",
            "value": 106689,
            "unit": "bytes",
            "extra": "raw=336795; brotli=92574; initial_gzip=106549"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99828,
            "unit": "bytes",
            "extra": "raw=310935; brotli=86701; initial_gzip=98969"
          },
          {
            "name": "react-start.full",
            "value": 102317,
            "unit": "bytes",
            "extra": "raw=319520; brotli=88849; initial_gzip=102177"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102731,
            "unit": "bytes",
            "extra": "raw=320839; brotli=88740; initial_gzip=102557"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103152,
            "unit": "bytes",
            "extra": "raw=321815; brotli=89097; initial_gzip=102984"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106061,
            "unit": "bytes",
            "extra": "raw=331211; brotli=91614; initial_gzip=105887"
          },
          {
            "name": "solid-start.minimal",
            "value": 47491,
            "unit": "bytes",
            "extra": "raw=138991; brotli=42261; initial_gzip=47363"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50618,
            "unit": "bytes",
            "extra": "raw=146535; brotli=45230; initial_gzip=47428"
          },
          {
            "name": "solid-start.full",
            "value": 52693,
            "unit": "bytes",
            "extra": "raw=154739; brotli=46711; initial_gzip=52563"
          },
          {
            "name": "vue-start.minimal",
            "value": 67043,
            "unit": "bytes",
            "extra": "raw=190660; brotli=59816; initial_gzip=66916"
          },
          {
            "name": "vue-start.full",
            "value": 71009,
            "unit": "bytes",
            "extra": "raw=203301; brotli=63183; initial_gzip=70882"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "c4cb0e4cae8e3b11cfbaea813a46b76be8f26b34",
          "message": "test(router): Link tests that hold on main, ahead of the departing-Link work (#8611)\n\nTests written for #8602 that already pass on main: rewrites of Link tests\nthat asserted on a detached anchor after its route unmounted, and Link\ndestination tests for Solid, Vue and React (in-place store/reactive inputs,\ninherited params, masks, frozen options, state-only navigations).\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-04T22:46:37+02:00",
          "tree_id": "b47729bae4b8a6345e431189907a1a97a78689be",
          "url": "https://github.com/TanStack/router/commit/c4cb0e4cae8e3b11cfbaea813a46b76be8f26b34"
        },
        "date": 1791146949916,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85944,
            "unit": "bytes",
            "extra": "raw=267587; brotli=75010; initial_gzip=85804"
          },
          {
            "name": "react-router.full",
            "value": 89588,
            "unit": "bytes",
            "extra": "raw=279755; brotli=78218; initial_gzip=89449"
          },
          {
            "name": "solid-router.minimal",
            "value": 34326,
            "unit": "bytes",
            "extra": "raw=98254; brotli=31015; initial_gzip=34200"
          },
          {
            "name": "solid-router.full",
            "value": 39332,
            "unit": "bytes",
            "extra": "raw=113367; brotli=35500; initial_gzip=39204"
          },
          {
            "name": "vue-router.minimal",
            "value": 50608,
            "unit": "bytes",
            "extra": "raw=140014; brotli=45828; initial_gzip=50480"
          },
          {
            "name": "vue-router.full",
            "value": 56353,
            "unit": "bytes",
            "extra": "raw=158759; brotli=50951; initial_gzip=56226"
          },
          {
            "name": "react-start.minimal",
            "value": 99089,
            "unit": "bytes",
            "extra": "raw=309546; brotli=86110; initial_gzip=98949"
          },
          {
            "name": "react-start.query-integration",
            "value": 106689,
            "unit": "bytes",
            "extra": "raw=336795; brotli=92574; initial_gzip=106549"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99828,
            "unit": "bytes",
            "extra": "raw=310935; brotli=86701; initial_gzip=98969"
          },
          {
            "name": "react-start.full",
            "value": 102317,
            "unit": "bytes",
            "extra": "raw=319520; brotli=88849; initial_gzip=102177"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102731,
            "unit": "bytes",
            "extra": "raw=320839; brotli=88740; initial_gzip=102557"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103152,
            "unit": "bytes",
            "extra": "raw=321815; brotli=89097; initial_gzip=102984"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106061,
            "unit": "bytes",
            "extra": "raw=331211; brotli=91614; initial_gzip=105887"
          },
          {
            "name": "solid-start.minimal",
            "value": 47491,
            "unit": "bytes",
            "extra": "raw=138991; brotli=42261; initial_gzip=47363"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50618,
            "unit": "bytes",
            "extra": "raw=146535; brotli=45230; initial_gzip=47428"
          },
          {
            "name": "solid-start.full",
            "value": 52693,
            "unit": "bytes",
            "extra": "raw=154739; brotli=46711; initial_gzip=52563"
          },
          {
            "name": "vue-start.minimal",
            "value": 67043,
            "unit": "bytes",
            "extra": "raw=190660; brotli=59816; initial_gzip=66916"
          },
          {
            "name": "vue-start.full",
            "value": 71009,
            "unit": "bytes",
            "extra": "raw=203301; brotli=63183; initial_gzip=70882"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "efc2042c2d02a9780c3e7efe81f123d066a869eb",
          "message": "perf(router): skip Link work for routes a navigation leaves (#8602)\n\n* test(benchmarks): add departing and retained Link navigation cases\n\nAdd lane-* cases to the React Link performance harness, with per-navigation\nsync, onLoad and total timings in the paired runner.\n\nCo-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>\n\n* perf(react-router): share one location subscription per route's Links\n\nLinks subscribe to a scope owned by their match context instead of each\nsubscribing to the location store. A scope skips a location publication\nwhose navigation leaves its route, so Links that are about to unmount do\nno work. Clicks and preloads resolve from the location a Link displays,\nand mask builds use the same source location as their destination.\n\nCo-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>\n\n* test(benchmarks): add Solid departing and retained Link navigation harness\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(solid-router): hold the location of Links in a departing match\n\nEach Match owns one memo that keeps its Links' source location when the\npublishing navigation leaves the route, so those Links do no work.\nClicks and preloads resolve from that source.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(react-router): trim the Link scope's bundle cost\n\nKey each router's link scopes by route id instead of carrying them in a\n`[routeId, linkScope]` match context tuple. `matchContext` provides the\nroute id again, so `Match`, `Outlet`, `useMatch` and `useParentMatches` /\n`useChildMatches` match main, and the outside-every-match holder becomes\nthe `undefined` key of the same registry. A scope without links still\nreleases its location, so keeping one per route id holds none.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(benchmarks): add Vue departing and retained Link navigation harness\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(vue-router): hold the location of Links in a departing match\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(benchmarks): add a real-browser Link INP harness\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(solid-router): gate departing Links in their own location memo\n\nDrop the per-Match memo and the third match-context slot. Each Link reads\nits route id once at setup and, while the publishing navigation leaves\nthat route, keeps its previous location in the memo it already owns.\nLinks mounting in an already-departing route read the pending location.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(benchmarks): add Vue to the real-browser Link INP harness\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* fix(solid-router): build Link navigations from the live location state\n\nThe Link location memo deduplicated by href, so a same-href navigation that only changed history state left clicks and preloads building from the previous location's state.\nCompare by identity instead; downstream href and active memos still compare by value, so unchanged Links do not touch the DOM.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(react-router): drop the Link scope's reentrant publication re-check\n\nA listener that publishes a new location while a route's Links derive is not a\nsupported use case, so the scope no longer re-reads the store after notifying.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(react-router, router-core): follow-up Link improvements (#8607)\n\n* perf(router-core): cache location-independent masked destinations\n\nA mask that reads the current location already marks the result as\nsource-dependent through the shared usedCurrent flag, and route masks\nbelong to the route tree and options whose updates replace the cache.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(react-router): hydrate hash-sensitive Links through the scope's server snapshot\n\nThe Link's location subscription already has a server-snapshot slot.\nReporting an active hash-sensitive Link as inactive there replaces the\nper-Link useHydrated subscription with identical hydration output.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* fix(react-router): follow href and reloadDocument changes of a mounted Link\n\nThe destination memo did not depend on href, so a Link whose href alone\nchanged kept displaying, preloading and navigating to the old target.\nClicks also navigated with the memo's copy of the options, so a changed\nreloadDocument only applied once another destination prop changed.\nNavigate with the current options and the displayed source location.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(react-router): hold a Link's intent preload timer on its own ref\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(history): avoid copying navigation arguments when checking blockers\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(benchmarks): opt-in intent preloading for the Link lane cases\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* chore: changeset\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(solid-router, vue-router): follow-up Link improvements (#8609)\n\n* test(benchmarks): measure Solid and Vue Link lanes with intent preloading\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(solid-router): reuse a Link-owned destination so fixed Links hit the location cache\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(solid-router): pass navigation controls through the Link-owned options\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(solid-router): cover Link clicks after a state-only navigation\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(solid-router): read Link options directly with a single splitProps\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(solid-router): keep the Link preload timer in a closure\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(solid-router): let the Link observer read the preload mode directly\n\nThe internal useIntersectionObserver no longer returns an unused accessor and\ntakes the preload mode instead of two predicates (its unit test is updated).\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(solid-router): create the Link hydration signal only for SSR routers\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(solid-router): let element insertion track Link children without a memo\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* fix(solid-router): call a Link's ref once per element\n\nThe ref no longer comes from the props memo, so href/active changes do not\nre-run the element's ref effect. Drops the mergeRefs import.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(solid-router): derive a Link's href and active state in one computation\n\nThe destination build, href, external/blocked classification and active state\nshare one memo whose unchanged result keeps its identity, so a navigation that\nleaves a Link as it was notifies nothing downstream. Presentation props only\nrerun the props memo. The server derives the same values once, without memos.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(benchmarks): use the t quantile for the lane comparison's round count\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(solid-router): split a Link's props once\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(vue-router): reuse a Link-owned destination so fixed Links hit the location cache\n\nNavigation controls travel on the same object, so clicks no longer re-list them.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(vue-router): pick a Link's element props with one shared key set\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(vue-router): derive a Link's href and active state in one computed\n\nThe preload effects read a location-independent mode, so a navigation no\nlonger queues them for every Link. A Link whose destination updater navigates\nwhile it derives derives again for the newer location.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(vue-router): keep the Link preload timer in a closure\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(vue-router): drop the unused IntersectionObserver ref per Link\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(vue-router): return plain empty Link props without a router\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(vue-router): render server Links without reactive wrappers\n\nThe server returns shallow refs and reads Link props directly, without the\nattrs snapshot, its update hook, the props computed or a template ref.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(vue-router): drop the deferred re-derivation for updaters that navigate\n\nA search updater that navigates while a Link derives is not a supported use\ncase; remove the retry that existed only for it, and its test.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* chore: add changeset for the Solid and Vue Link follow-up\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>\n\n* chore(benchmarks): remove the real-browser Link INP harness\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* fix(solid-router, vue-router): rebuild masks whose options are stores\n\nRouter core now reuses masked locations built from the same options object\nwhen the mask does not read the current location. Solid and Vue Links keep\none destination object while their navigation options keep their identity,\nand only a store/reactive option value forced a fresh object per location.\nA plain mask object holding a store (e.g. `mask={{ to, params: store }}`)\ntherefore kept the mask built from the store's first value. The mask's own\nvalues are destination options too, so check them for stores as well.\n\nReact has no in-place reactive values: a changed mask prop changes identity\nand rebuilds. Add the equivalent React coverage for prop and inherited masks.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* chore(benchmarks): remove the ad-hoc Link lane harnesses\n\nThe link-churn scenario covers this work in CodSpeed. Removes the Solid and\nVue lane harnesses and restores link-performance to its main content.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* style: name tuple indexes in Link code\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* refactor(react-router): stop treating _fromLocation as a Link prop\n\n`_fromLocation` is an internal router option, not a Link prop: the Link\nalways builds from its own scope's location. It stays among the stripped\nrouter option keys so code that still passes it does not leak an attribute\nto the element.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* refactor(solid-router): stop treating _fromLocation as a Link prop\n\n`_fromLocation` is an internal router option, not a Link prop: the Link\nalways builds from the location its match presents.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* refactor(vue-router): stop treating _fromLocation as a Link prop\n\n`_fromLocation` is an internal router option, not a Link prop: the Link\nalways builds from the location its match presents.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* refactor(react-router): drop _fromLocation from the Link's option keys\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Fable 5.1 <noreply@anthropic.com>",
          "timestamp": "2026-10-05T21:27:33+02:00",
          "tree_id": "0f191614d36399c280d8bbdf29f944e2326aebab",
          "url": "https://github.com/TanStack/router/commit/efc2042c2d02a9780c3e7efe81f123d066a869eb"
        },
        "date": 1791269100164,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85979,
            "unit": "bytes",
            "extra": "raw=267628; brotli=74942; initial_gzip=85838"
          },
          {
            "name": "react-router.full",
            "value": 89627,
            "unit": "bytes",
            "extra": "raw=279789; brotli=78208; initial_gzip=89486"
          },
          {
            "name": "solid-router.minimal",
            "value": 34288,
            "unit": "bytes",
            "extra": "raw=98040; brotli=31029; initial_gzip=34163"
          },
          {
            "name": "solid-router.full",
            "value": 39326,
            "unit": "bytes",
            "extra": "raw=113196; brotli=35495; initial_gzip=39198"
          },
          {
            "name": "vue-router.minimal",
            "value": 50647,
            "unit": "bytes",
            "extra": "raw=139846; brotli=45903; initial_gzip=50521"
          },
          {
            "name": "vue-router.full",
            "value": 56396,
            "unit": "bytes",
            "extra": "raw=158594; brotli=50997; initial_gzip=56269"
          },
          {
            "name": "react-start.minimal",
            "value": 99081,
            "unit": "bytes",
            "extra": "raw=309582; brotli=86095; initial_gzip=98942"
          },
          {
            "name": "react-start.query-integration",
            "value": 106707,
            "unit": "bytes",
            "extra": "raw=336821; brotli=92715; initial_gzip=106567"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99824,
            "unit": "bytes",
            "extra": "raw=310971; brotli=86824; initial_gzip=98964"
          },
          {
            "name": "react-start.full",
            "value": 102331,
            "unit": "bytes",
            "extra": "raw=319590; brotli=88796; initial_gzip=102193"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102791,
            "unit": "bytes",
            "extra": "raw=320842; brotli=88770; initial_gzip=102617"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103212,
            "unit": "bytes",
            "extra": "raw=321818; brotli=89144; initial_gzip=103044"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106117,
            "unit": "bytes",
            "extra": "raw=331210; brotli=91526; initial_gzip=105943"
          },
          {
            "name": "solid-start.minimal",
            "value": 47408,
            "unit": "bytes",
            "extra": "raw=138777; brotli=42187; initial_gzip=47281"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50531,
            "unit": "bytes",
            "extra": "raw=146327; brotli=45102; initial_gzip=47340"
          },
          {
            "name": "solid-start.full",
            "value": 52662,
            "unit": "bytes",
            "extra": "raw=154560; brotli=46716; initial_gzip=52537"
          },
          {
            "name": "vue-start.minimal",
            "value": 67052,
            "unit": "bytes",
            "extra": "raw=190492; brotli=59864; initial_gzip=66924"
          },
          {
            "name": "vue-start.full",
            "value": 70992,
            "unit": "bytes",
            "extra": "raw=203134; brotli=63230; initial_gzip=70865"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "e7ab1570ec3ba461cd1ef2c75d5fab2011cf1043",
          "message": "perf(solid-router): let mergeProps memoize the Link's own props (#8619)\n\n* perf(solid-router): let mergeProps memoize the Link's own props\n\nCo-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>\n\n* test(solid-router): pin how Link element props, state props and handlers reach the anchor\n\nCo-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>\n\n* ci: retrigger benchmarks against refreshed main baselines\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Fable 5.1 <noreply@anthropic.com>",
          "timestamp": "2026-10-06T10:36:08+02:00",
          "tree_id": "e3e3ca771c7111bcead964ccc29f35a66478b868",
          "url": "https://github.com/TanStack/router/commit/e7ab1570ec3ba461cd1ef2c75d5fab2011cf1043"
        },
        "date": 1791275964070,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85979,
            "unit": "bytes",
            "extra": "raw=267628; brotli=74942; initial_gzip=85838"
          },
          {
            "name": "react-router.full",
            "value": 89627,
            "unit": "bytes",
            "extra": "raw=279789; brotli=78208; initial_gzip=89486"
          },
          {
            "name": "solid-router.minimal",
            "value": 34285,
            "unit": "bytes",
            "extra": "raw=98034; brotli=31063; initial_gzip=34159"
          },
          {
            "name": "solid-router.full",
            "value": 39322,
            "unit": "bytes",
            "extra": "raw=113190; brotli=35496; initial_gzip=39197"
          },
          {
            "name": "vue-router.minimal",
            "value": 50647,
            "unit": "bytes",
            "extra": "raw=139846; brotli=45903; initial_gzip=50521"
          },
          {
            "name": "vue-router.full",
            "value": 56396,
            "unit": "bytes",
            "extra": "raw=158594; brotli=50997; initial_gzip=56269"
          },
          {
            "name": "react-start.minimal",
            "value": 99081,
            "unit": "bytes",
            "extra": "raw=309582; brotli=86095; initial_gzip=98942"
          },
          {
            "name": "react-start.query-integration",
            "value": 106707,
            "unit": "bytes",
            "extra": "raw=336821; brotli=92715; initial_gzip=106567"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99824,
            "unit": "bytes",
            "extra": "raw=310971; brotli=86824; initial_gzip=98964"
          },
          {
            "name": "react-start.full",
            "value": 102331,
            "unit": "bytes",
            "extra": "raw=319590; brotli=88796; initial_gzip=102193"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102791,
            "unit": "bytes",
            "extra": "raw=320842; brotli=88770; initial_gzip=102617"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103212,
            "unit": "bytes",
            "extra": "raw=321818; brotli=89144; initial_gzip=103044"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106117,
            "unit": "bytes",
            "extra": "raw=331210; brotli=91526; initial_gzip=105943"
          },
          {
            "name": "solid-start.minimal",
            "value": 47408,
            "unit": "bytes",
            "extra": "raw=138771; brotli=42271; initial_gzip=47279"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50523,
            "unit": "bytes",
            "extra": "raw=146321; brotli=45078; initial_gzip=47336"
          },
          {
            "name": "solid-start.full",
            "value": 52665,
            "unit": "bytes",
            "extra": "raw=154554; brotli=46687; initial_gzip=52536"
          },
          {
            "name": "vue-start.minimal",
            "value": 67052,
            "unit": "bytes",
            "extra": "raw=190492; brotli=59864; initial_gzip=66924"
          },
          {
            "name": "vue-start.full",
            "value": 70992,
            "unit": "bytes",
            "extra": "raw=203134; brotli=63230; initial_gzip=70865"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "793514d5e47b9cacf70620b3a4852536e5498994",
          "message": "test(benchmarks): disable Maglev in CodSpeed memory runs (#8625)\n\nCodSpeed's --no-opt only disables TurboFan on Node 24, so Maglev still\ncompiles. Under --predictable those compiles run synchronously inside the\ntriggering request, and the forced GC before the measured call can discard\noptimized code so recompiles land in the measured window. Maglev's malloc'd\nZone scratch (32 KiB segments) then dominates allocation metrics and varies\nwith per-process feedback state.\n\nThe bimodal +32,792 B / +1 alloc in `mem server error-paths unmatched\n(react)` is one Maglev Zone segment allocated while compiling React Fizz's\nper-request stream `write` closure; ~97% of that bench's allocation was\ncompiler scratch. Retained-object measurements are unaffected (Zone memory\nis freed after each compile).\n\nCo-authored-by: Claude Opus 5.5 (1M context) <noreply@anthropic.com>",
          "timestamp": "2026-10-06T17:33:04+02:00",
          "tree_id": "37d0f71e33b52231d769f7381083b5f5753747a9",
          "url": "https://github.com/TanStack/router/commit/793514d5e47b9cacf70620b3a4852536e5498994"
        },
        "date": 1791300987926,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85979,
            "unit": "bytes",
            "extra": "raw=267628; brotli=74942; initial_gzip=85838"
          },
          {
            "name": "react-router.full",
            "value": 89627,
            "unit": "bytes",
            "extra": "raw=279789; brotli=78208; initial_gzip=89486"
          },
          {
            "name": "solid-router.minimal",
            "value": 34285,
            "unit": "bytes",
            "extra": "raw=98034; brotli=31063; initial_gzip=34159"
          },
          {
            "name": "solid-router.full",
            "value": 39322,
            "unit": "bytes",
            "extra": "raw=113190; brotli=35496; initial_gzip=39197"
          },
          {
            "name": "vue-router.minimal",
            "value": 50647,
            "unit": "bytes",
            "extra": "raw=139846; brotli=45903; initial_gzip=50521"
          },
          {
            "name": "vue-router.full",
            "value": 56396,
            "unit": "bytes",
            "extra": "raw=158594; brotli=50997; initial_gzip=56269"
          },
          {
            "name": "react-start.minimal",
            "value": 99081,
            "unit": "bytes",
            "extra": "raw=309582; brotli=86095; initial_gzip=98942"
          },
          {
            "name": "react-start.query-integration",
            "value": 106707,
            "unit": "bytes",
            "extra": "raw=336821; brotli=92715; initial_gzip=106567"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99824,
            "unit": "bytes",
            "extra": "raw=310971; brotli=86824; initial_gzip=98964"
          },
          {
            "name": "react-start.full",
            "value": 102331,
            "unit": "bytes",
            "extra": "raw=319590; brotli=88796; initial_gzip=102193"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102791,
            "unit": "bytes",
            "extra": "raw=320842; brotli=88770; initial_gzip=102617"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103212,
            "unit": "bytes",
            "extra": "raw=321818; brotli=89144; initial_gzip=103044"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106117,
            "unit": "bytes",
            "extra": "raw=331210; brotli=91526; initial_gzip=105943"
          },
          {
            "name": "solid-start.minimal",
            "value": 47408,
            "unit": "bytes",
            "extra": "raw=138771; brotli=42271; initial_gzip=47279"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50523,
            "unit": "bytes",
            "extra": "raw=146321; brotli=45078; initial_gzip=47336"
          },
          {
            "name": "solid-start.full",
            "value": 52665,
            "unit": "bytes",
            "extra": "raw=154554; brotli=46687; initial_gzip=52536"
          },
          {
            "name": "vue-start.minimal",
            "value": 67052,
            "unit": "bytes",
            "extra": "raw=190492; brotli=59864; initial_gzip=66924"
          },
          {
            "name": "vue-start.full",
            "value": 70992,
            "unit": "bytes",
            "extra": "raw=203134; brotli=63230; initial_gzip=70865"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "ciaran.curley.11.11@gmail.com",
            "name": "Ciarán Curley",
            "username": "DogPawHat"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "df8bbf217fd29e968fa94fd65cc7f7ede2b2c433",
          "message": "docs: use new query methods (#7100)\n\ndocs: use queryClient.query() in guides and agent skills\n\nCo-authored-by: Claude Opus 5.5 (1M context) <noreply@anthropic.com>",
          "timestamp": "2026-10-06T17:59:20+02:00",
          "tree_id": "524c7800a9565d0fa18b3bd3d58d77f305ee00e8",
          "url": "https://github.com/TanStack/router/commit/df8bbf217fd29e968fa94fd65cc7f7ede2b2c433"
        },
        "date": 1791302572991,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85979,
            "unit": "bytes",
            "extra": "raw=267628; brotli=74942; initial_gzip=85838"
          },
          {
            "name": "react-router.full",
            "value": 89627,
            "unit": "bytes",
            "extra": "raw=279789; brotli=78208; initial_gzip=89486"
          },
          {
            "name": "solid-router.minimal",
            "value": 34285,
            "unit": "bytes",
            "extra": "raw=98034; brotli=31063; initial_gzip=34159"
          },
          {
            "name": "solid-router.full",
            "value": 39322,
            "unit": "bytes",
            "extra": "raw=113190; brotli=35496; initial_gzip=39197"
          },
          {
            "name": "vue-router.minimal",
            "value": 50647,
            "unit": "bytes",
            "extra": "raw=139846; brotli=45903; initial_gzip=50521"
          },
          {
            "name": "vue-router.full",
            "value": 56396,
            "unit": "bytes",
            "extra": "raw=158594; brotli=50997; initial_gzip=56269"
          },
          {
            "name": "react-start.minimal",
            "value": 99081,
            "unit": "bytes",
            "extra": "raw=309582; brotli=86095; initial_gzip=98942"
          },
          {
            "name": "react-start.query-integration",
            "value": 106707,
            "unit": "bytes",
            "extra": "raw=336821; brotli=92715; initial_gzip=106567"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99824,
            "unit": "bytes",
            "extra": "raw=310971; brotli=86824; initial_gzip=98964"
          },
          {
            "name": "react-start.full",
            "value": 102331,
            "unit": "bytes",
            "extra": "raw=319590; brotli=88796; initial_gzip=102193"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102791,
            "unit": "bytes",
            "extra": "raw=320842; brotli=88770; initial_gzip=102617"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103212,
            "unit": "bytes",
            "extra": "raw=321818; brotli=89144; initial_gzip=103044"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106117,
            "unit": "bytes",
            "extra": "raw=331210; brotli=91526; initial_gzip=105943"
          },
          {
            "name": "solid-start.minimal",
            "value": 47408,
            "unit": "bytes",
            "extra": "raw=138771; brotli=42271; initial_gzip=47279"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50523,
            "unit": "bytes",
            "extra": "raw=146321; brotli=45078; initial_gzip=47336"
          },
          {
            "name": "solid-start.full",
            "value": 52665,
            "unit": "bytes",
            "extra": "raw=154554; brotli=46687; initial_gzip=52536"
          },
          {
            "name": "vue-start.minimal",
            "value": 67052,
            "unit": "bytes",
            "extra": "raw=190492; brotli=59864; initial_gzip=66924"
          },
          {
            "name": "vue-start.full",
            "value": 70992,
            "unit": "bytes",
            "extra": "raw=203134; brotli=63230; initial_gzip=70865"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "30fc108a5ebbc4eadd48439282bf1c27d55fbb94",
          "message": "test(benchmarks): pin React's scheduler clock in the hydration benchmark (#8621)\n\nReact's scheduler ends a time slice after 5 ms of performance.now(). The\nhydration harness evaluates the client bundle in a jsdom window, whose\nperformance.now() is the real wall clock. Under CodSpeed's CPU simulation\nthe wall clock advances by a runner-dependent amount per instruction, so\nidentical samples yielded a varying number of times, each yield adding a\nscheduler task and event-loop turn (CodSpeed sysCount alternated between\n~3.6k and ~5.4k for the same code).\n\nFreeze the window's performance.now() so React yields only to paint after\ncommits. Date.now(), used by the Router for match timestamps, is unchanged.\nThe hydration test now asserts every sample uses the same number of\nscheduler tasks.\n\nCo-authored-by: Claude Opus 5.5 (1M context) <noreply@anthropic.com>",
          "timestamp": "2026-10-06T18:08:21+02:00",
          "tree_id": "45c690cc4df63ac12857bdc66146994c86f8e796",
          "url": "https://github.com/TanStack/router/commit/30fc108a5ebbc4eadd48439282bf1c27d55fbb94"
        },
        "date": 1791303230023,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85979,
            "unit": "bytes",
            "extra": "raw=267628; brotli=74942; initial_gzip=85838"
          },
          {
            "name": "react-router.full",
            "value": 89627,
            "unit": "bytes",
            "extra": "raw=279789; brotli=78208; initial_gzip=89486"
          },
          {
            "name": "solid-router.minimal",
            "value": 34285,
            "unit": "bytes",
            "extra": "raw=98034; brotli=31063; initial_gzip=34159"
          },
          {
            "name": "solid-router.full",
            "value": 39322,
            "unit": "bytes",
            "extra": "raw=113190; brotli=35496; initial_gzip=39197"
          },
          {
            "name": "vue-router.minimal",
            "value": 50647,
            "unit": "bytes",
            "extra": "raw=139846; brotli=45903; initial_gzip=50521"
          },
          {
            "name": "vue-router.full",
            "value": 56396,
            "unit": "bytes",
            "extra": "raw=158594; brotli=50997; initial_gzip=56269"
          },
          {
            "name": "react-start.minimal",
            "value": 99081,
            "unit": "bytes",
            "extra": "raw=309582; brotli=86095; initial_gzip=98942"
          },
          {
            "name": "react-start.query-integration",
            "value": 106707,
            "unit": "bytes",
            "extra": "raw=336821; brotli=92715; initial_gzip=106567"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99824,
            "unit": "bytes",
            "extra": "raw=310971; brotli=86824; initial_gzip=98964"
          },
          {
            "name": "react-start.full",
            "value": 102331,
            "unit": "bytes",
            "extra": "raw=319590; brotli=88796; initial_gzip=102193"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102791,
            "unit": "bytes",
            "extra": "raw=320842; brotli=88770; initial_gzip=102617"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103212,
            "unit": "bytes",
            "extra": "raw=321818; brotli=89144; initial_gzip=103044"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106117,
            "unit": "bytes",
            "extra": "raw=331210; brotli=91526; initial_gzip=105943"
          },
          {
            "name": "solid-start.minimal",
            "value": 47408,
            "unit": "bytes",
            "extra": "raw=138771; brotli=42271; initial_gzip=47279"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50523,
            "unit": "bytes",
            "extra": "raw=146321; brotli=45078; initial_gzip=47336"
          },
          {
            "name": "solid-start.full",
            "value": 52665,
            "unit": "bytes",
            "extra": "raw=154554; brotli=46687; initial_gzip=52536"
          },
          {
            "name": "vue-start.minimal",
            "value": 67052,
            "unit": "bytes",
            "extra": "raw=190492; brotli=59864; initial_gzip=66924"
          },
          {
            "name": "vue-start.full",
            "value": 70992,
            "unit": "bytes",
            "extra": "raw=203134; brotli=63230; initial_gzip=70865"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "5a641d859c92b97b9c084fdab4de42e82a69f6cb",
          "message": "test: cover compiler output validity and edge cases for code splitting, Hydrate, server functions and the route generator (#8629)\n\n* test(router-plugin, start-plugin-core): cover compiler output regressions\n\nAdd engine-agnostic regression tests for compiler output found while\nreviewing the compiler migration (#8504). They only use the public\ncompiler entry points and validate emitted code with Vite's Oxc\ntransform/parser (TypeScript erased, parsed as a JS module with semantic\nchecks), so they run unchanged against any compiler implementation.\n\nrouter-plugin:\n- every emitted code-splitter module stays valid for re-exported imports,\n  partially exported destructuring and anonymous default exports\n- self-/mutually-referencing side effects stay in the reference module\n- namespace imports used by `import X = ns.X` and decorator placement\n  before `export` are preserved\n- React Refresh hoisting keeps closures in scope, hoists the root route\n  component, and declares hoisted components before use\n\nstart-plugin-core:\n- self-referencing user code survives client and server compilation\n- nested and switch-case createServerFn keep provider modules valid\n- aliased createClientOnlyFn re-exports are transformed in SSR\n- Hydrate split modules: parent/fallback-only bindings are removed, text\n  children render decoded entities, `'use client'` stays first\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test: require hoisting and declared bindings in compiler regression tests\n\n- The React Refresh ordering test now requires the inline pendingComponent\n  to be hoisted instead of passing when it stays inline, since main hoists it\n  and React Refresh needs a top-level binding.\n- The self-referencing side-effect tests also assert that each binding the\n  callbacks use is still declared. The module validator does not report\n  references to undeclared names. The Start variant now validates the module.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(router-plugin, start-plugin-core, router-generator, react-start-rsc): cover compiler edge cases\n\nEngine-agnostic tests through public compiler entry points, passing on\nmain. They cover:\n\n- code-splitter module state shared with exported functions, `var`\n  declared inside top-level statements, long method chains, duplicate\n  split keys, split options that read `Route`, route options declared\n  in a variable, re-exports, type-only syntax, private class members,\n  and namespace JSX tags\n- the code-splitter plugin pipeline: analysis cache keys and eviction,\n  plugin-level `splitBehavior`, config `deleteNodes`, and the\n  non-split HMR plugin for Solid and Vue\n- the route generator transform with parenthesized call parts, and\n  byte-exact edits after a BOM or astral characters\n- the Start compiler: dev-mode server function ids, provider\n  directives, handler name versioning, provider export removal,\n  cross-module factory resolution, invalidation, and diagnostic\n  locations\n- Hydrate children with block-bodied callbacks, self-closing\n  boundaries, captures, split attributes, and the virtual module cache\n- import-protection exports, member-chain boundaries, source-mapped\n  locations, and executed denied-import rewrites\n- RSC CSS transform import shapes and argument unwrapping\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(start-plugin-core): port Next.js server actions fixtures to createServerFn\n\nTranslate the scenarios of Next.js's server-actions transform fixtures\n(crates/next-custom-transforms/tests/fixture/server-actions) to the\ncreateServerFn client, SSR caller and provider outputs: captured module\nbindings, shadowing, destructuring, handler forms, directives, export\nforms, non-ASCII names and client/server-only code side by side.\n\nThe destructuring default and computed-key cases pass on main and fail\nwith the Yuku compiler (#8504), which keeps every sibling of a live\ndestructuring and with it a server-only import in the client output.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(router-plugin): port Next.js SSG and React Router route-chunk splitting scenarios\n\nTranslate edge cases from Next.js's SSG transform fixtures and React Router's\nroute-chunks / remove-exports tests into code-splitter coverage: imports used\nin JSX positions, shadowed names, transitive pruning of every declaration\nkind, destructurings and multi-declarator statements split across groups,\nmutually recursive shared helpers, nested-scope dependency analysis, helpers\nshared with the loader, top-level calls on imports and split chunk source\nmaps. All scenarios already behave correctly; these tests pin them.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(start-plugin-core, router-plugin): port Qwik optimizer extraction edge cases\n\nPort capture and extraction scenarios from the Qwik optimizer test suite\n(QwikDev/qwik, packages/optimizer/core/src/test.rs) to the Hydrate split\ntransform, server function extraction and route code splitting. All of\nthem pass with both the Babel and the Yuku compiler.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(router-plugin, start-plugin-core): cover real-world compiler shapes\n\nAdds regression coverage derived from a differential audit of in-repo\nexamples/e2e apps and open-source TanStack Router/Start apps:\n\n- split chunks import exported route-file bindings instead of copying them\n- declarations and imports only referenced from TypeScript types survive\n  (classic JSX runtime React imports, side-effecting initializers)\n- TypeScript type and value exports sharing a name compile\n- file-level JSX pragmas stay in split chunks and Start compiler output\n- ambient declarations are not imported from the shared module\n- chained comparisons in plain JavaScript route files keep their operands\n- real-world route file names go through the code-splitter plugin pipeline\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(router-plugin, start-plugin-core): port React Compiler fixture shapes\n\nWrap component bodies adapted from the React Compiler fixture corpus into\nroute files and Start modules:\n\n- split route components and Hydrate chunks render like the original for\n  labeled breaks, shadowing catch params and function names, destructuring\n  defaults, getters/computed keys, hoisted functions, optional call chains,\n  tagged templates and classes with static blocks/private fields\n- server function handlers that read a server-only import through unusual\n  syntax positions keep it off the client\n- unused locals with side-effectful initializers (hook calls) in shared route\n  modules and Hydrate chunks still run; these fail on the Yuku migration,\n  which removes them\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test: cover exported route variables in split chunks and JSX pragma forms\n\n- Split chunks import exported route-file variables (contexts, stores and\n  caches built from private bindings) from the route module instead of\n  redeclaring them.\n- The Start compiler keeps JSX pragmas in the Hydrate chunk, line-comment and\n  license-header forms, classic `@jsx` with `@jsxFrag`, and after a\n  `'use client'` directive.\n\nBoth pass on main and on #8504 after its fixes.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(start-plugin-core): port SolidStart directive and Waku allowServer edge cases\n\nTranslate SolidStart's \"use server\" directive compiler tests and helpers\n(type-only import specifiers, rejected server fn positions, captured\nthis/arguments/super/private members, id stability and opacity, Hydrate\nclosure captures) and Waku's allowServer transform tests (dependency\npruning, aliasing, default exports, untouched look-alikes, zero-argument\nfactories, trailing comments) into Start compiler coverage for React and\nSolid.\n\nThe import-alias namespace test passes on main and fails on the Yuku\ncompiler (#8504), which deletes the aliased namespace.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(router-plugin): port React Refresh and solid-refresh scenarios to route HMR\n\nCovers which route component shapes React Refresh registers after the HMR\ntransforms (checked with Vite's Oxc React Refresh transform), hook\nsignatures, @refresh reset, generated-name collisions, and the module shape\nsolid-refresh expects (registrable components, @refresh reload/skip,\ntop-level createContext).\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(router-plugin, start-plugin-core, react-start-rsc): port @vitejs/plugin-rsc transform edge cases\n\nPort scope, hoisting, export-shape, export * and directive scenarios from\n@vitejs/plugin-rsc's transform tests (vitejs/vite-plugin-react, MIT) to the\nStart compiler (server fn providers and callers, env-only functions, Hydrate\nchunks), the route code splitter and the RSC CSS transforms.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test: port babel-dead-code-elimination and Turbopack tree-shaker scenarios\n\nPort dead-code-elimination scenarios (pcattori/babel-dead-code-elimination)\nand Turbopack tree-shaker analyzer fixtures (vercel/next.js) to the code\nsplitter and the Start compiler: import specifier pruning, initially unused\ndeclarations and cycles, SCC removal, write-only bindings, nested patterns\nwith rests and defaults, empty parameter patterns, var declarations nested\nin top-level statements, import attributes, typeof references, enum IIFEs,\nshared mutable state and statement order in the provider.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(router-plugin): share compiler regression test helpers\n\nThe regression suites each re-implemented the same plumbing. Move it into\n`tests/regression-helpers.ts`:\n\n- `compileRouteModules` (reference, virtual chunks and shared module, with\n  optional route HMR, Solid target or file name) and `expectValidModules`,\n  previously copied into 12 files\n- `buildAndRun`, the Vite build-and-run harness copied into 5 files\n- `createCodeSplitterTransforms` and `transformWithRouteHmrPlugin`, which\n  drive the bundler plugins the way a bundler does\n- `evaluateModule`, the JSX-to-text module evaluator copied into 3 files\n\nNo test is added, removed or renamed.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(start-plugin-core): share compiler regression test helpers\n\nThe regression suites each built their own `StartCompiler`, output compiler,\nStart runtime stubs and `<Hydrate>` chunk loader. Move them into\n`tests/regression-helpers.ts`:\n\n- `createStartCompiler`, `compileFor`, `compileCode` and `compileAll` (client,\n  SSR caller and provider outputs, validated), previously built in 10 files\n- `importModule`, `callProvider`, `importSources` and `settle`, with one\n  minimal Start runtime instead of four variants\n- `compileHydrate`, `getChunkParams`, `getChunkIds`, `loadChunk`,\n  `evaluateModule` and `renderChunk`, previously copied into 6 files\n\nNo test is added, removed or renamed.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(react-start-rsc): share the RSC CSS transform compile helper\n\nBoth RSC CSS transform regression suites defined the same compile helper\nand a copy of the module validator; move the helper into\n`tests/regression-helpers.ts` and reuse start-plugin-core's validator.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(router-plugin): merge duplicated compiler regression tests\n\nRemove tests whose input shape and assertions another suite already covers,\nfolding any unique assertion into the surviving test:\n\n- code-splitter-real-world: the two \"split chunks share exported route-file\n  bindings\" compile checks duplicate code-splitter-exported-bindings (the\n  built-app check stays); \"file-level JSX pragmas\" duplicates the\n  @jsxImportSource cases of code-splitter-jsx-pragmas, which now also check\n  that Oxc selects the pragma's JSX runtime for every split chunk.\n- ported-react-compiler-fixtures: \"a catch parameter shadowing a module\n  binding\" duplicates the plugin-rsc \"next to a catch parameter of the same\n  name\" case, which now names both sources.\n- ported-nextjs-ssg: \"moves one declarator of a multi-declarator statement\n  into the split chunk\" duplicates the React Router \"plain declarators\" case,\n  which now also asserts where each declarator is declared.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(start-plugin-core): merge duplicated compiler regression tests\n\n- The SolidStart \"local types used by split children are not passed as\n  props\" Hydrate test duplicates the Qwik \"local types used by the children\n  are not captured as values\" test; the Qwik test now also covers JSX type\n  arguments and asserts that no type is passed as a prop.\n- start-compiler-edge-cases \"does not duplicate a directive the module\n  already has\" becomes a case of the plugin-rsc \"provider module directives\"\n  table, which also checks the prologue and module validity.\n- The single test of aliased-env-only-fns.test.ts moves to the\n  \"cross-module factory resolution\" tests of start-compiler-edge-cases, where\n  its output is also validated.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(router-generator): merge the parenthesized route call transform tests\n\ntransform-parenthesized.test.ts duplicated the `transform` harness of\ntransform-preservation.test.ts; move its tests there.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(router-plugin): keep covering configs without the router plugin\n\nBefore the code-splitter transforms were shared, the real-world file-name\ntest resolved a Vite config that did not list the router plugin, which\ncovers the early return of the plugin-order check. Let the shared helper\ntake the config's plugins and keep that case.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(router-plugin): regroup compiler regression tests by behaviour\n\nDissolve the ported-* and code-splitter edge-case files into behaviour\nfiles (dead code, imports/exports, module state, pragmas, route options,\nscope), drop duplicate cases and vacuous assertions, and replace the five\nreal Vite builds with one.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(start-plugin-core): regroup compiler regression tests by behaviour\n\nDissolve the ported-* and start-compiler edge-case files into behaviour\nfiles (server fn caller dead code, declaration sites, exports and\ndirectives, handler scope, Hydrate captures, factories, user code kept),\ndrop duplicate cases and vacuous assertions, and compile through a single\nharness. The RSC external-transform scope cases move into compiler.test.ts,\nreplacing react-start-rsc's ported-vite-plugin-rsc.test.tsx.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(router-generator): move transform edge cases into transform.test.ts\n\nMerge the five parenthesized-call cases into one test next to the existing\nouter-parens test and fold the remaining preservation cases into\ntransform.test.ts, reusing its makeNode helper.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(react-start-rsc): move RSC CSS transform edge cases into rscCssTransform.test.tsx\n\nKeep the cases with unique coverage (the @tanstack/react-start-rsc import\nsource, transparent JSX wrappers, non-JSX arguments) next to the existing\ntests and drop the separate helper, which imported start-plugin-core tests.\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test: keep regression tests valid once known compiler bugs are fixed\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test: share the build and React Refresh helpers\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n* test(start-plugin-core): link Hydrate chunks to their parent however a fix imports it\n\nCo-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 (1M context) <noreply@anthropic.com>",
          "timestamp": "2026-10-07T16:21:29+02:00",
          "tree_id": "34af25d0f308e070ad10a7a311ecdbd2a1359a5b",
          "url": "https://github.com/TanStack/router/commit/5a641d859c92b97b9c084fdab4de42e82a69f6cb"
        },
        "date": 1791383084664,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85979,
            "unit": "bytes",
            "extra": "raw=267628; brotli=74942; initial_gzip=85838"
          },
          {
            "name": "react-router.full",
            "value": 89627,
            "unit": "bytes",
            "extra": "raw=279789; brotli=78208; initial_gzip=89486"
          },
          {
            "name": "solid-router.minimal",
            "value": 34285,
            "unit": "bytes",
            "extra": "raw=98034; brotli=31063; initial_gzip=34159"
          },
          {
            "name": "solid-router.full",
            "value": 39322,
            "unit": "bytes",
            "extra": "raw=113190; brotli=35496; initial_gzip=39197"
          },
          {
            "name": "vue-router.minimal",
            "value": 50647,
            "unit": "bytes",
            "extra": "raw=139846; brotli=45903; initial_gzip=50521"
          },
          {
            "name": "vue-router.full",
            "value": 56396,
            "unit": "bytes",
            "extra": "raw=158594; brotli=50997; initial_gzip=56269"
          },
          {
            "name": "react-start.minimal",
            "value": 99081,
            "unit": "bytes",
            "extra": "raw=309582; brotli=86095; initial_gzip=98942"
          },
          {
            "name": "react-start.query-integration",
            "value": 106707,
            "unit": "bytes",
            "extra": "raw=336821; brotli=92715; initial_gzip=106567"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99824,
            "unit": "bytes",
            "extra": "raw=310971; brotli=86824; initial_gzip=98964"
          },
          {
            "name": "react-start.full",
            "value": 102331,
            "unit": "bytes",
            "extra": "raw=319590; brotli=88796; initial_gzip=102193"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102791,
            "unit": "bytes",
            "extra": "raw=320842; brotli=88770; initial_gzip=102617"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103212,
            "unit": "bytes",
            "extra": "raw=321818; brotli=89144; initial_gzip=103044"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106117,
            "unit": "bytes",
            "extra": "raw=331210; brotli=91526; initial_gzip=105943"
          },
          {
            "name": "solid-start.minimal",
            "value": 47408,
            "unit": "bytes",
            "extra": "raw=138771; brotli=42271; initial_gzip=47279"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50523,
            "unit": "bytes",
            "extra": "raw=146321; brotli=45078; initial_gzip=47336"
          },
          {
            "name": "solid-start.full",
            "value": 52665,
            "unit": "bytes",
            "extra": "raw=154554; brotli=46687; initial_gzip=52536"
          },
          {
            "name": "vue-start.minimal",
            "value": 67052,
            "unit": "bytes",
            "extra": "raw=190492; brotli=59864; initial_gzip=66924"
          },
          {
            "name": "vue-start.full",
            "value": 70992,
            "unit": "bytes",
            "extra": "raw=203134; brotli=63230; initial_gzip=70865"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "vihaan@clique.so",
            "name": "VihaanAgarwal",
            "username": "VihaanAgarwal"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "663282b0ebbc494aee3595ed95867ee29d01938e",
          "message": "fix(router-core): avoid null bytes in dehydrated SSR match ids (#7654)\n\n* fix(router-core): avoid null bytes in dehydrated SSR match ids\n\ndehydrateSsrMatchId replaced \"/\" with U+0000 so dehydrated ids would not\nlook like crawlable URLs (#6739). U+0000 is forbidden in the HTML input\nstream though, so the inlined hydration payload tripped a\ncontrol-character-in-input-stream parse error and failed markup\nvalidation. Encode with U+FFFD instead, which is valid in HTML and which\nhydrateSsrMatchId already decodes back to \"/\".\n\n* test(router-core): cover legacy null-byte decode in hydrateSsrMatchId\n\nThe codec keeps the U+0000 -> \"/\" decode branch so SSR payloads from a deploy before the U+FFFD switch still hydrate. That branch was the one path the suite didn't exercise, so add a test for it.\n\n* fix(router-core): compare SSR match ids in encoded form\n\nEncode slashes as U+FFFD with no further escaping, and have the client\nencode its own match id instead of decoding the server's. Payload and\nclient always ship from the same build, so the legacy null-byte decode\nand the reversible escape scheme are no longer needed.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(router-core): keep dehydrated SSR match ids one-byte\n\nA U+FFFD delimiter made V8 widen the encoded ids, and every HTML string\nconcatenated with them, to two-byte strings, slowing Solid SSR\nserialization by ~5%. Use ASCII `|` instead.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* fix(router-core): delimit dehydrated SSR match ids with '#'\n\n`|` is a valid static route character, so `/a/b` and `/a|b` encoded to\nthe same id. A decoded pathname keeps `%23` encoded and params encode\n`#`, so a matched id cannot get a '#' from the URL. Seroval emits it\nunescaped and it keeps the HTML one-byte.\n\nTighten the regression test to reject any non-whitespace control\ncharacter and any char above U+00FF in the inlined hydration HTML.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Flo <me@florianpellet.com>\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-08T08:27:20+02:00",
          "tree_id": "b5f22255cc80eed704b66f7dc1d2e65fdb8d7f70",
          "url": "https://github.com/TanStack/router/commit/663282b0ebbc494aee3595ed95867ee29d01938e"
        },
        "date": 1791441039746,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85979,
            "unit": "bytes",
            "extra": "raw=267628; brotli=74942; initial_gzip=85838"
          },
          {
            "name": "react-router.full",
            "value": 89627,
            "unit": "bytes",
            "extra": "raw=279789; brotli=78208; initial_gzip=89486"
          },
          {
            "name": "solid-router.minimal",
            "value": 34285,
            "unit": "bytes",
            "extra": "raw=98034; brotli=31063; initial_gzip=34159"
          },
          {
            "name": "solid-router.full",
            "value": 39322,
            "unit": "bytes",
            "extra": "raw=113190; brotli=35496; initial_gzip=39197"
          },
          {
            "name": "vue-router.minimal",
            "value": 50647,
            "unit": "bytes",
            "extra": "raw=139846; brotli=45903; initial_gzip=50521"
          },
          {
            "name": "vue-router.full",
            "value": 56396,
            "unit": "bytes",
            "extra": "raw=158594; brotli=50997; initial_gzip=56269"
          },
          {
            "name": "react-start.minimal",
            "value": 99029,
            "unit": "bytes",
            "extra": "raw=309480; brotli=85920; initial_gzip=98891"
          },
          {
            "name": "react-start.query-integration",
            "value": 106654,
            "unit": "bytes",
            "extra": "raw=336719; brotli=92576; initial_gzip=106516"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99773,
            "unit": "bytes",
            "extra": "raw=310869; brotli=86677; initial_gzip=98912"
          },
          {
            "name": "react-start.full",
            "value": 102285,
            "unit": "bytes",
            "extra": "raw=319488; brotli=88789; initial_gzip=102146"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102735,
            "unit": "bytes",
            "extra": "raw=320740; brotli=88705; initial_gzip=102561"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103154,
            "unit": "bytes",
            "extra": "raw=321716; brotli=89087; initial_gzip=102986"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106062,
            "unit": "bytes",
            "extra": "raw=331108; brotli=91558; initial_gzip=105888"
          },
          {
            "name": "solid-start.minimal",
            "value": 47358,
            "unit": "bytes",
            "extra": "raw=138669; brotli=42195; initial_gzip=47228"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50476,
            "unit": "bytes",
            "extra": "raw=146219; brotli=45048; initial_gzip=47287"
          },
          {
            "name": "solid-start.full",
            "value": 52614,
            "unit": "bytes",
            "extra": "raw=154452; brotli=46696; initial_gzip=52485"
          },
          {
            "name": "vue-start.minimal",
            "value": 67003,
            "unit": "bytes",
            "extra": "raw=190390; brotli=59842; initial_gzip=66876"
          },
          {
            "name": "vue-start.full",
            "value": 70939,
            "unit": "bytes",
            "extra": "raw=203032; brotli=63238; initial_gzip=70809"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "ff9f753c090c2f8832a06204a1c3b56c4c5d885f",
          "message": "fix: keep server-rendered pending UI of no-SSR routes through hydration (#8643)\n\n* fix: keep server-rendered pending UI of no-SSR routes through hydration\n\nFixes #8640. The server rendered a no-SSR match's pending UI in a\nClientOnly fallback, while the hydrating client renders the presented\npending match through MatchInner. After hydration the switch replaced\n(React: hid and duplicated) the server node. Render the server pending UI\nthrough the same MatchInner pending path and drop the ClientOnly wrapper.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test: cover terminal no-SSR boundaries through hydration\n\nAdd error, notFound and URL not-found cases for `ssr: 'data-only'` and\n`ssr: false` boundaries (plus a terminal child below a data-only boundary)\nin React, Solid and Vue. Each case asserts the server payload, that the\nserver skeleton is the only one and is held for `pendingMinMs`, and that no\nhydration mismatch is reported. The hold check catches mismatches that React\nand Solid error boundaries replace silently.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-09T20:40:06+02:00",
          "tree_id": "e67de0568fe267019ec14427c26afac9d1be993f",
          "url": "https://github.com/TanStack/router/commit/ff9f753c090c2f8832a06204a1c3b56c4c5d885f"
        },
        "date": 1791571396662,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85901,
            "unit": "bytes",
            "extra": "raw=267381; brotli=74844; initial_gzip=85762"
          },
          {
            "name": "react-router.full",
            "value": 89617,
            "unit": "bytes",
            "extra": "raw=279744; brotli=78154; initial_gzip=89477"
          },
          {
            "name": "solid-router.minimal",
            "value": 34205,
            "unit": "bytes",
            "extra": "raw=97587; brotli=30925; initial_gzip=34076"
          },
          {
            "name": "solid-router.full",
            "value": 39260,
            "unit": "bytes",
            "extra": "raw=112888; brotli=35399; initial_gzip=39136"
          },
          {
            "name": "vue-router.minimal",
            "value": 50599,
            "unit": "bytes",
            "extra": "raw=139680; brotli=45798; initial_gzip=50471"
          },
          {
            "name": "vue-router.full",
            "value": 56351,
            "unit": "bytes",
            "extra": "raw=158428; brotli=50853; initial_gzip=56223"
          },
          {
            "name": "react-start.minimal",
            "value": 99008,
            "unit": "bytes",
            "extra": "raw=309347; brotli=85989; initial_gzip=98868"
          },
          {
            "name": "react-start.query-integration",
            "value": 106626,
            "unit": "bytes",
            "extra": "raw=336594; brotli=92583; initial_gzip=106487"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99749,
            "unit": "bytes",
            "extra": "raw=310736; brotli=86729; initial_gzip=98889"
          },
          {
            "name": "react-start.full",
            "value": 102276,
            "unit": "bytes",
            "extra": "raw=319443; brotli=88774; initial_gzip=102136"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102706,
            "unit": "bytes",
            "extra": "raw=320593; brotli=88748; initial_gzip=102532"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103126,
            "unit": "bytes",
            "extra": "raw=321569; brotli=89114; initial_gzip=102958"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106054,
            "unit": "bytes",
            "extra": "raw=331063; brotli=91547; initial_gzip=105880"
          },
          {
            "name": "solid-start.minimal",
            "value": 47283,
            "unit": "bytes",
            "extra": "raw=138224; brotli=42142; initial_gzip=47155"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50388,
            "unit": "bytes",
            "extra": "raw=145768; brotli=44973; initial_gzip=47198"
          },
          {
            "name": "solid-start.full",
            "value": 52563,
            "unit": "bytes",
            "extra": "raw=154153; brotli=46712; initial_gzip=52434"
          },
          {
            "name": "vue-start.minimal",
            "value": 66952,
            "unit": "bytes",
            "extra": "raw=190224; brotli=59842; initial_gzip=66824"
          },
          {
            "name": "vue-start.full",
            "value": 70880,
            "unit": "bytes",
            "extra": "raw=202866; brotli=63176; initial_gzip=70752"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "f6d21de12b69781738c96cfa3b468fa65294e0ef",
          "message": "revert: keep server-rendered pending UI of no-SSR routes through hydration (#8643) (#8646)\n\nThis reverts commit ff9f753c09.\n\n#8643 introduced a React hydration mismatch for `ssr: false` and\n`ssr: 'data-only'` routes without a pending component: the client load can\ncommit before React hydrates the route's Suspense boundary, which then\nhydrates the route component against the server's pending UI. Revert while a\nproper fix is worked on.\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-09T21:41:47+02:00",
          "tree_id": "4c092fdd707c984726b1cb74128e22d8e8a30010",
          "url": "https://github.com/TanStack/router/commit/f6d21de12b69781738c96cfa3b468fa65294e0ef"
        },
        "date": 1791575103827,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 85979,
            "unit": "bytes",
            "extra": "raw=267628; brotli=74942; initial_gzip=85838"
          },
          {
            "name": "react-router.full",
            "value": 89627,
            "unit": "bytes",
            "extra": "raw=279789; brotli=78208; initial_gzip=89486"
          },
          {
            "name": "solid-router.minimal",
            "value": 34285,
            "unit": "bytes",
            "extra": "raw=98034; brotli=31063; initial_gzip=34159"
          },
          {
            "name": "solid-router.full",
            "value": 39322,
            "unit": "bytes",
            "extra": "raw=113190; brotli=35496; initial_gzip=39197"
          },
          {
            "name": "vue-router.minimal",
            "value": 50647,
            "unit": "bytes",
            "extra": "raw=139846; brotli=45903; initial_gzip=50521"
          },
          {
            "name": "vue-router.full",
            "value": 56396,
            "unit": "bytes",
            "extra": "raw=158594; brotli=50997; initial_gzip=56269"
          },
          {
            "name": "react-start.minimal",
            "value": 99029,
            "unit": "bytes",
            "extra": "raw=309480; brotli=85920; initial_gzip=98891"
          },
          {
            "name": "react-start.query-integration",
            "value": 106654,
            "unit": "bytes",
            "extra": "raw=336719; brotli=92576; initial_gzip=106516"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99773,
            "unit": "bytes",
            "extra": "raw=310869; brotli=86677; initial_gzip=98912"
          },
          {
            "name": "react-start.full",
            "value": 102285,
            "unit": "bytes",
            "extra": "raw=319488; brotli=88789; initial_gzip=102146"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102735,
            "unit": "bytes",
            "extra": "raw=320740; brotli=88705; initial_gzip=102561"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103154,
            "unit": "bytes",
            "extra": "raw=321716; brotli=89087; initial_gzip=102986"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106062,
            "unit": "bytes",
            "extra": "raw=331108; brotli=91558; initial_gzip=105888"
          },
          {
            "name": "solid-start.minimal",
            "value": 47358,
            "unit": "bytes",
            "extra": "raw=138669; brotli=42195; initial_gzip=47228"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50476,
            "unit": "bytes",
            "extra": "raw=146219; brotli=45048; initial_gzip=47287"
          },
          {
            "name": "solid-start.full",
            "value": 52614,
            "unit": "bytes",
            "extra": "raw=154452; brotli=46696; initial_gzip=52485"
          },
          {
            "name": "vue-start.minimal",
            "value": 67003,
            "unit": "bytes",
            "extra": "raw=190390; brotli=59842; initial_gzip=66876"
          },
          {
            "name": "vue-start.full",
            "value": 70939,
            "unit": "bytes",
            "extra": "raw=203032; brotli=63238; initial_gzip=70809"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "41916400b93fdb62189722266ed1d77ba9c26be9",
          "message": "fix(start): preserve dev SSR CSS order (#7830)\n\n* fix(start): preserve dev SSR CSS order\n\nfixes #7794\n\n* add e2e tests for solid and vue, handle vue style urls\n\n* test(start): cover bundled dev styles and SSR reload lifecycle\n\n* fix(start): use completed bundled graph for dev SSR styles\n\n* fix(start): preserve import reachability across bundled dev variants\n\n* test(start): cover layered inline CSS without build observers\n\n* test(start): wait for bundled HMR route registration\n\n* test(start): await HMR readiness in both Vite modes\n\n* test(start): trace initial bundled HMR update in CI\n\n* test(start): trace native bundled HMR watcher in CI\n\n* test(start): inspect initial native watch registrations\n\n* fix(start): support the latest bundled dev toolchain",
          "timestamp": "2026-10-10T09:18:39+02:00",
          "tree_id": "39790ad56674ab0a7ce509e15cdb7d1b7409d09a",
          "url": "https://github.com/TanStack/router/commit/41916400b93fdb62189722266ed1d77ba9c26be9"
        },
        "date": 1791616917351,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99087,
            "unit": "bytes",
            "extra": "raw=309580; brotli=86066; initial_gzip=98946"
          },
          {
            "name": "react-start.query-integration",
            "value": 106684,
            "unit": "bytes",
            "extra": "raw=336797; brotli=92617; initial_gzip=106543"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99829,
            "unit": "bytes",
            "extra": "raw=310965; brotli=86718; initial_gzip=98967"
          },
          {
            "name": "react-start.full",
            "value": 102327,
            "unit": "bytes",
            "extra": "raw=319597; brotli=88790; initial_gzip=102188"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102735,
            "unit": "bytes",
            "extra": "raw=320743; brotli=88724; initial_gzip=102562"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103155,
            "unit": "bytes",
            "extra": "raw=321720; brotli=89075; initial_gzip=102988"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106067,
            "unit": "bytes",
            "extra": "raw=331115; brotli=91584; initial_gzip=105894"
          },
          {
            "name": "solid-start.minimal",
            "value": 47260,
            "unit": "bytes",
            "extra": "raw=138286; brotli=42149; initial_gzip=47129"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50370,
            "unit": "bytes",
            "extra": "raw=145794; brotli=44954; initial_gzip=47190"
          },
          {
            "name": "solid-start.full",
            "value": 52504,
            "unit": "bytes",
            "extra": "raw=154087; brotli=46544; initial_gzip=52375"
          },
          {
            "name": "vue-start.minimal",
            "value": 66919,
            "unit": "bytes",
            "extra": "raw=190119; brotli=59714; initial_gzip=66793"
          },
          {
            "name": "vue-start.full",
            "value": 70859,
            "unit": "bytes",
            "extra": "raw=202768; brotli=63167; initial_gzip=70733"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "c79c620bf479cf53d64fb301407c2206922c0b4a",
          "message": "ci: Version Packages (#8580)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-10-10T09:25:30+02:00",
          "tree_id": "595afdb4f83761cde434e754edddd9729ba48418",
          "url": "https://github.com/TanStack/router/commit/c79c620bf479cf53d64fb301407c2206922c0b4a"
        },
        "date": 1791617299605,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99087,
            "unit": "bytes",
            "extra": "raw=309580; brotli=86066; initial_gzip=98946"
          },
          {
            "name": "react-start.query-integration",
            "value": 106684,
            "unit": "bytes",
            "extra": "raw=336797; brotli=92617; initial_gzip=106543"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99829,
            "unit": "bytes",
            "extra": "raw=310965; brotli=86718; initial_gzip=98967"
          },
          {
            "name": "react-start.full",
            "value": 102327,
            "unit": "bytes",
            "extra": "raw=319597; brotli=88790; initial_gzip=102188"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102735,
            "unit": "bytes",
            "extra": "raw=320743; brotli=88724; initial_gzip=102562"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103155,
            "unit": "bytes",
            "extra": "raw=321720; brotli=89075; initial_gzip=102988"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106067,
            "unit": "bytes",
            "extra": "raw=331115; brotli=91584; initial_gzip=105894"
          },
          {
            "name": "solid-start.minimal",
            "value": 47260,
            "unit": "bytes",
            "extra": "raw=138286; brotli=42149; initial_gzip=47129"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50370,
            "unit": "bytes",
            "extra": "raw=145794; brotli=44954; initial_gzip=47190"
          },
          {
            "name": "solid-start.full",
            "value": 52504,
            "unit": "bytes",
            "extra": "raw=154087; brotli=46544; initial_gzip=52375"
          },
          {
            "name": "vue-start.minimal",
            "value": 66919,
            "unit": "bytes",
            "extra": "raw=190119; brotli=59714; initial_gzip=66793"
          },
          {
            "name": "vue-start.full",
            "value": 70859,
            "unit": "bytes",
            "extra": "raw=202768; brotli=63167; initial_gzip=70733"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "42a7914cd5ebcb9fedd07b9bbab8f2b7a92bc579",
          "message": "test: format compiler output before comparing snapshots (#8658)\n\n* test: format compiler output before comparing file snapshots\n\nThe router-plugin and start-plugin-core compiler snapshots record the\nlayout choices of the code generator (object wrapping, blank lines,\nparentheses around JSX) along with the emitted program, so swapping the\ncode generator rewrites most snapshot files even when the output is the\nsame.\n\nFormat the output with Prettier before comparing it: fixed options,\n`objectWrap: 'collapse'`, and blank lines outside template literals\nremoved. Comments are kept. Output that does not parse is compared as is.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test: regenerate compiler snapshots with formatted output\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test: format inline compiler snapshots before comparing them\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-10T14:09:42+02:00",
          "tree_id": "e2b49d79804849070d46f859b86a56b0bd12b485",
          "url": "https://github.com/TanStack/router/commit/42a7914cd5ebcb9fedd07b9bbab8f2b7a92bc579"
        },
        "date": 1791634387962,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99087,
            "unit": "bytes",
            "extra": "raw=309580; brotli=86066; initial_gzip=98946"
          },
          {
            "name": "react-start.query-integration",
            "value": 106684,
            "unit": "bytes",
            "extra": "raw=336797; brotli=92617; initial_gzip=106543"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99829,
            "unit": "bytes",
            "extra": "raw=310965; brotli=86718; initial_gzip=98967"
          },
          {
            "name": "react-start.full",
            "value": 102327,
            "unit": "bytes",
            "extra": "raw=319597; brotli=88790; initial_gzip=102188"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102735,
            "unit": "bytes",
            "extra": "raw=320743; brotli=88724; initial_gzip=102562"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103155,
            "unit": "bytes",
            "extra": "raw=321720; brotli=89075; initial_gzip=102988"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106067,
            "unit": "bytes",
            "extra": "raw=331115; brotli=91584; initial_gzip=105894"
          },
          {
            "name": "solid-start.minimal",
            "value": 47260,
            "unit": "bytes",
            "extra": "raw=138286; brotli=42149; initial_gzip=47129"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50370,
            "unit": "bytes",
            "extra": "raw=145794; brotli=44954; initial_gzip=47190"
          },
          {
            "name": "solid-start.full",
            "value": 52504,
            "unit": "bytes",
            "extra": "raw=154087; brotli=46544; initial_gzip=52375"
          },
          {
            "name": "vue-start.minimal",
            "value": 66919,
            "unit": "bytes",
            "extra": "raw=190119; brotli=59714; initial_gzip=66793"
          },
          {
            "name": "vue-start.full",
            "value": 70859,
            "unit": "bytes",
            "extra": "raw=202768; brotli=63167; initial_gzip=70733"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "4fea98aff82acc928aeb0183defdd6aae07e4c9c",
          "message": "test(start-plugin-core): match Rolldown module ids on Windows in bundled dev styles test (#8660)\n\nRolldown module ids use forward slashes on Windows, so looking up the\nnative entry path never matched and the test waited until it timed out.\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-10T18:27:40+02:00",
          "tree_id": "f06bd5e7c80d7c7677fff0de2da11f0f011e9aab",
          "url": "https://github.com/TanStack/router/commit/4fea98aff82acc928aeb0183defdd6aae07e4c9c"
        },
        "date": 1791649853914,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99087,
            "unit": "bytes",
            "extra": "raw=309580; brotli=86066; initial_gzip=98946"
          },
          {
            "name": "react-start.query-integration",
            "value": 106684,
            "unit": "bytes",
            "extra": "raw=336797; brotli=92617; initial_gzip=106543"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99829,
            "unit": "bytes",
            "extra": "raw=310965; brotli=86718; initial_gzip=98967"
          },
          {
            "name": "react-start.full",
            "value": 102327,
            "unit": "bytes",
            "extra": "raw=319597; brotli=88790; initial_gzip=102188"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102735,
            "unit": "bytes",
            "extra": "raw=320743; brotli=88724; initial_gzip=102562"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103155,
            "unit": "bytes",
            "extra": "raw=321720; brotli=89075; initial_gzip=102988"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106067,
            "unit": "bytes",
            "extra": "raw=331115; brotli=91584; initial_gzip=105894"
          },
          {
            "name": "solid-start.minimal",
            "value": 47260,
            "unit": "bytes",
            "extra": "raw=138286; brotli=42149; initial_gzip=47129"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50370,
            "unit": "bytes",
            "extra": "raw=145794; brotli=44954; initial_gzip=47190"
          },
          {
            "name": "solid-start.full",
            "value": 52504,
            "unit": "bytes",
            "extra": "raw=154087; brotli=46544; initial_gzip=52375"
          },
          {
            "name": "vue-start.minimal",
            "value": 66919,
            "unit": "bytes",
            "extra": "raw=190119; brotli=59714; initial_gzip=66793"
          },
          {
            "name": "vue-start.full",
            "value": 70859,
            "unit": "bytes",
            "extra": "raw=202768; brotli=63167; initial_gzip=70733"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "gurupungavn@gmail.com",
            "name": "Guru 🦄",
            "username": "guru-irl"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "e66da18266859ab49e20a7b8c858232449ee5290",
          "message": "fix(router-plugin): remove redundant string excludes from the reference filter (#8655)\n\n* fix(router-plugin): remove redundant string excludes from the reference filter\n\n* fix(router-plugin): remove unused tsrShared import",
          "timestamp": "2026-10-10T19:51:17+02:00",
          "tree_id": "14633a19de30307ed9536798968135ef4dbd1106",
          "url": "https://github.com/TanStack/router/commit/e66da18266859ab49e20a7b8c858232449ee5290"
        },
        "date": 1791654878731,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99087,
            "unit": "bytes",
            "extra": "raw=309580; brotli=86066; initial_gzip=98946"
          },
          {
            "name": "react-start.query-integration",
            "value": 106684,
            "unit": "bytes",
            "extra": "raw=336797; brotli=92617; initial_gzip=106543"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99829,
            "unit": "bytes",
            "extra": "raw=310965; brotli=86718; initial_gzip=98967"
          },
          {
            "name": "react-start.full",
            "value": 102327,
            "unit": "bytes",
            "extra": "raw=319597; brotli=88790; initial_gzip=102188"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102735,
            "unit": "bytes",
            "extra": "raw=320743; brotli=88724; initial_gzip=102562"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103155,
            "unit": "bytes",
            "extra": "raw=321720; brotli=89075; initial_gzip=102988"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106067,
            "unit": "bytes",
            "extra": "raw=331115; brotli=91584; initial_gzip=105894"
          },
          {
            "name": "solid-start.minimal",
            "value": 47260,
            "unit": "bytes",
            "extra": "raw=138286; brotli=42149; initial_gzip=47129"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50370,
            "unit": "bytes",
            "extra": "raw=145794; brotli=44954; initial_gzip=47190"
          },
          {
            "name": "solid-start.full",
            "value": 52504,
            "unit": "bytes",
            "extra": "raw=154087; brotli=46544; initial_gzip=52375"
          },
          {
            "name": "vue-start.minimal",
            "value": 66919,
            "unit": "bytes",
            "extra": "raw=190119; brotli=59714; initial_gzip=66793"
          },
          {
            "name": "vue-start.full",
            "value": 70859,
            "unit": "bytes",
            "extra": "raw=202768; brotli=63167; initial_gzip=70733"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "57bd1a92f9839af5bf773c3b36d039569fb1a41e",
          "message": "fix(router-generator): don't scaffold over a route file mid in-place save (#8664)\n\n* fix(router-generator): don't scaffold over a route file mid in-place save\n\nAn in-place save truncates the file and then writes it. If the generator\nreads the route file in between, it sees empty content and scaffolds a\ntemplate. Its mtime guard before renaming the template into place does not\ncatch the completed save, because the truncation and the write usually share\none mtime tick on Linux, so the user's content was replaced by the template.\n\nRoute file writes now also confirm the file still has the content the\ngenerator read before replacing it.\n\nThis was the main cause of flaky tanstack-react-start-e2e-hmr runs, where SSR\nrendered `Hello \"/route\"!` after the test restored a route file.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* fix(router-generator): check for concurrent saves right before the rename\n\nsafeFileWrite compared the target's mtime and content before preparing the\ntemporary file's mode and owner, so a save completing during those steps was\nstill replaced. Run the check last, immediately before the rename.\n\nThe regression test now also completes the save during the temporary file\nstat, and keeps the generator's tmpDir inside the test directory so the\nrename never crosses filesystems (EXDEV on CI).\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(router-generator): match generator paths on Windows in concurrent save test\n\nThe generator reads route files through forward-slash paths, also on Windows,\nso compare resolved paths when injecting the concurrent save.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* perf(router-generator): only read files whose content is compared\n\nThe final concurrent-change check before the rename read the whole target\nfile even for the route tree, whose content is never compared. Stat it\ninstead, as before, and read only route files.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-11T10:23:54+02:00",
          "tree_id": "d52ebd038bae16f29581b28e9767e6d85c7a03d4",
          "url": "https://github.com/TanStack/router/commit/57bd1a92f9839af5bf773c3b36d039569fb1a41e"
        },
        "date": 1791707247604,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99087,
            "unit": "bytes",
            "extra": "raw=309580; brotli=86066; initial_gzip=98946"
          },
          {
            "name": "react-start.query-integration",
            "value": 106684,
            "unit": "bytes",
            "extra": "raw=336797; brotli=92617; initial_gzip=106543"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99829,
            "unit": "bytes",
            "extra": "raw=310965; brotli=86718; initial_gzip=98967"
          },
          {
            "name": "react-start.full",
            "value": 102327,
            "unit": "bytes",
            "extra": "raw=319597; brotli=88790; initial_gzip=102188"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102735,
            "unit": "bytes",
            "extra": "raw=320743; brotli=88724; initial_gzip=102562"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103155,
            "unit": "bytes",
            "extra": "raw=321720; brotli=89075; initial_gzip=102988"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106067,
            "unit": "bytes",
            "extra": "raw=331115; brotli=91584; initial_gzip=105894"
          },
          {
            "name": "solid-start.minimal",
            "value": 47260,
            "unit": "bytes",
            "extra": "raw=138286; brotli=42149; initial_gzip=47129"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50370,
            "unit": "bytes",
            "extra": "raw=145794; brotli=44954; initial_gzip=47190"
          },
          {
            "name": "solid-start.full",
            "value": 52504,
            "unit": "bytes",
            "extra": "raw=154087; brotli=46544; initial_gzip=52375"
          },
          {
            "name": "vue-start.minimal",
            "value": 66919,
            "unit": "bytes",
            "extra": "raw=190119; brotli=59714; initial_gzip=66793"
          },
          {
            "name": "vue-start.full",
            "value": 70859,
            "unit": "bytes",
            "extra": "raw=202768; brotli=63167; initial_gzip=70733"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "19524ccdd75870ce1db2f324518eeb3f23cc0f97",
          "message": "fix(start-plugin-core): keep prerender-specific properties out of public pages.json (#8691)\n\n* fix(start-plugin-core): keep prerender credentials out of public pages.json\n\npages.json and sitemap.xml are now built from schema-validated public page\nfields, so prerender headers and extra data returned by prerender.onSuccess\nare stripped from the published files. Invalid sitemap metadata returned by\nprerender.onSuccess now fails the build with an error naming the page and\nthe offending field.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* docs(changeset): describe previous onSuccess sitemap behavior accurately\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-12T19:43:29+02:00",
          "tree_id": "c316e048ceda3fac55de31dc6b3ada5ec6b07204",
          "url": "https://github.com/TanStack/router/commit/19524ccdd75870ce1db2f324518eeb3f23cc0f97"
        },
        "date": 1791827202930,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99087,
            "unit": "bytes",
            "extra": "raw=309580; brotli=86066; initial_gzip=98946"
          },
          {
            "name": "react-start.query-integration",
            "value": 106684,
            "unit": "bytes",
            "extra": "raw=336797; brotli=92617; initial_gzip=106543"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99829,
            "unit": "bytes",
            "extra": "raw=310965; brotli=86718; initial_gzip=98967"
          },
          {
            "name": "react-start.full",
            "value": 102327,
            "unit": "bytes",
            "extra": "raw=319597; brotli=88790; initial_gzip=102188"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102735,
            "unit": "bytes",
            "extra": "raw=320743; brotli=88724; initial_gzip=102562"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103155,
            "unit": "bytes",
            "extra": "raw=321720; brotli=89075; initial_gzip=102988"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106067,
            "unit": "bytes",
            "extra": "raw=331115; brotli=91584; initial_gzip=105894"
          },
          {
            "name": "solid-start.minimal",
            "value": 47260,
            "unit": "bytes",
            "extra": "raw=138286; brotli=42149; initial_gzip=47129"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50370,
            "unit": "bytes",
            "extra": "raw=145794; brotli=44954; initial_gzip=47190"
          },
          {
            "name": "solid-start.full",
            "value": 52504,
            "unit": "bytes",
            "extra": "raw=154087; brotli=46544; initial_gzip=52375"
          },
          {
            "name": "vue-start.minimal",
            "value": 66919,
            "unit": "bytes",
            "extra": "raw=190119; brotli=59714; initial_gzip=66793"
          },
          {
            "name": "vue-start.full",
            "value": 70859,
            "unit": "bytes",
            "extra": "raw=202768; brotli=63167; initial_gzip=70733"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "f3d7ee3374c660e0fe82a03ac580a90ed2e2fa98",
          "message": "fix(start-plugin-core): declare image and news namespaces in sitemap.xml (#8692)\n\nThe sitemap writer emitted image:* and news:* elements, but <urlset> only\ndeclared the default sitemap namespace and xmlns:xhtml. xmlbuilder2\nserialized those elements with xmlns=\"\" and an undeclared prefix, so\nsitemaps with images or news were not namespace-well-formed XML. Declare\nxmlns:image and xmlns:news on <urlset>.\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-12T22:38:03+02:00",
          "tree_id": "d5e158cca6125b510230e97039bed8f92ba3829c",
          "url": "https://github.com/TanStack/router/commit/f3d7ee3374c660e0fe82a03ac580a90ed2e2fa98"
        },
        "date": 1791837659247,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99087,
            "unit": "bytes",
            "extra": "raw=309580; brotli=86066; initial_gzip=98946"
          },
          {
            "name": "react-start.query-integration",
            "value": 106684,
            "unit": "bytes",
            "extra": "raw=336797; brotli=92617; initial_gzip=106543"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99829,
            "unit": "bytes",
            "extra": "raw=310965; brotli=86718; initial_gzip=98967"
          },
          {
            "name": "react-start.full",
            "value": 102327,
            "unit": "bytes",
            "extra": "raw=319597; brotli=88790; initial_gzip=102188"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102735,
            "unit": "bytes",
            "extra": "raw=320743; brotli=88724; initial_gzip=102562"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103155,
            "unit": "bytes",
            "extra": "raw=321720; brotli=89075; initial_gzip=102988"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106067,
            "unit": "bytes",
            "extra": "raw=331115; brotli=91584; initial_gzip=105894"
          },
          {
            "name": "solid-start.minimal",
            "value": 47260,
            "unit": "bytes",
            "extra": "raw=138286; brotli=42149; initial_gzip=47129"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50370,
            "unit": "bytes",
            "extra": "raw=145794; brotli=44954; initial_gzip=47190"
          },
          {
            "name": "solid-start.full",
            "value": 52504,
            "unit": "bytes",
            "extra": "raw=154087; brotli=46544; initial_gzip=52375"
          },
          {
            "name": "vue-start.minimal",
            "value": 66919,
            "unit": "bytes",
            "extra": "raw=190119; brotli=59714; initial_gzip=66793"
          },
          {
            "name": "vue-start.full",
            "value": 70859,
            "unit": "bytes",
            "extra": "raw=202768; brotli=63167; initial_gzip=70733"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "94d6d8e49694e225cb07e2a6777633d08aeeb3c5",
          "message": "response reconciliation (#7588)",
          "timestamp": "2026-10-13T00:01:04+02:00",
          "tree_id": "d5d0ce75e78625d1d23c86b47e32bd736788f78c",
          "url": "https://github.com/TanStack/router/commit/94d6d8e49694e225cb07e2a6777633d08aeeb3c5"
        },
        "date": 1791842667481,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99098,
            "unit": "bytes",
            "extra": "raw=309621; brotli=86114; initial_gzip=98958"
          },
          {
            "name": "react-start.query-integration",
            "value": 106693,
            "unit": "bytes",
            "extra": "raw=336840; brotli=92685; initial_gzip=106553"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99818,
            "unit": "bytes",
            "extra": "raw=311006; brotli=86733; initial_gzip=98957"
          },
          {
            "name": "react-start.full",
            "value": 102265,
            "unit": "bytes",
            "extra": "raw=319212; brotli=88734; initial_gzip=102126"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102743,
            "unit": "bytes",
            "extra": "raw=320745; brotli=88736; initial_gzip=102570"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103164,
            "unit": "bytes",
            "extra": "raw=321722; brotli=89109; initial_gzip=102997"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106026,
            "unit": "bytes",
            "extra": "raw=330768; brotli=91555; initial_gzip=105853"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52429,
            "unit": "bytes",
            "extra": "raw=153713; brotli=46587; initial_gzip=52300"
          },
          {
            "name": "vue-start.minimal",
            "value": 66938,
            "unit": "bytes",
            "extra": "raw=190127; brotli=59741; initial_gzip=66811"
          },
          {
            "name": "vue-start.full",
            "value": 70786,
            "unit": "bytes",
            "extra": "raw=202394; brotli=63120; initial_gzip=70658"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "550f47881070c0558a87e1acce7f38fbc85b9549",
          "message": "refactor(start)!: remove the deprecated inputValidator (#8694)\n\n* refactor(start)!: remove the deprecated inputValidator\n\ncreateServerFn().inputValidator() and createMiddleware().inputValidator()\nwere deprecated aliases of validator(). Remove both, the inputValidator\noption the builders set, and the compiler's deprecation warnings, so\nvalidator() is the only way to declare a validator. Server functions now\nstore their validator under the key middleware reads.\n\nThe compiler test of diagnostic locations across line terminators now\nchecks the code frame of the destructuring diagnostic instead of the\nremoved warning.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* docs(agents): do not test that a removed API is gone\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-13T00:32:10+02:00",
          "tree_id": "ed3fc3ed97b88c848a10f37f7502349dd44eb1a2",
          "url": "https://github.com/TanStack/router/commit/550f47881070c0558a87e1acce7f38fbc85b9549"
        },
        "date": 1791844534376,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99098,
            "unit": "bytes",
            "extra": "raw=309621; brotli=86114; initial_gzip=98958"
          },
          {
            "name": "react-start.query-integration",
            "value": 106693,
            "unit": "bytes",
            "extra": "raw=336840; brotli=92685; initial_gzip=106553"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99818,
            "unit": "bytes",
            "extra": "raw=311006; brotli=86733; initial_gzip=98957"
          },
          {
            "name": "react-start.full",
            "value": 102233,
            "unit": "bytes",
            "extra": "raw=319091; brotli=88754; initial_gzip=102094"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102743,
            "unit": "bytes",
            "extra": "raw=320745; brotli=88736; initial_gzip=102570"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103164,
            "unit": "bytes",
            "extra": "raw=321722; brotli=89109; initial_gzip=102997"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106000,
            "unit": "bytes",
            "extra": "raw=330647; brotli=91471; initial_gzip=105827"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52392,
            "unit": "bytes",
            "extra": "raw=153592; brotli=46452; initial_gzip=52266"
          },
          {
            "name": "vue-start.minimal",
            "value": 66938,
            "unit": "bytes",
            "extra": "raw=190127; brotli=59741; initial_gzip=66811"
          },
          {
            "name": "vue-start.full",
            "value": 70757,
            "unit": "bytes",
            "extra": "raw=202273; brotli=63052; initial_gzip=70629"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "021e05da711df0aaee7fa310efcd1b1807372c5b",
          "message": "chore: remove experimental Nitro v2 Vite plugin (#8537)",
          "timestamp": "2026-10-13T00:42:07+02:00",
          "tree_id": "64fa5034f01ec23fe10f9ce342eec46a65b69d38",
          "url": "https://github.com/TanStack/router/commit/021e05da711df0aaee7fa310efcd1b1807372c5b"
        },
        "date": 1791845147006,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99098,
            "unit": "bytes",
            "extra": "raw=309621; brotli=86114; initial_gzip=98958"
          },
          {
            "name": "react-start.query-integration",
            "value": 106693,
            "unit": "bytes",
            "extra": "raw=336840; brotli=92685; initial_gzip=106553"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99818,
            "unit": "bytes",
            "extra": "raw=311006; brotli=86733; initial_gzip=98957"
          },
          {
            "name": "react-start.full",
            "value": 102233,
            "unit": "bytes",
            "extra": "raw=319091; brotli=88754; initial_gzip=102094"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102743,
            "unit": "bytes",
            "extra": "raw=320745; brotli=88736; initial_gzip=102570"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103164,
            "unit": "bytes",
            "extra": "raw=321722; brotli=89109; initial_gzip=102997"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106000,
            "unit": "bytes",
            "extra": "raw=330647; brotli=91471; initial_gzip=105827"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52392,
            "unit": "bytes",
            "extra": "raw=153592; brotli=46452; initial_gzip=52266"
          },
          {
            "name": "vue-start.minimal",
            "value": 66938,
            "unit": "bytes",
            "extra": "raw=190127; brotli=59741; initial_gzip=66811"
          },
          {
            "name": "vue-start.full",
            "value": 70757,
            "unit": "bytes",
            "extra": "raw=202273; brotli=63052; initial_gzip=70629"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "f243c61e95dae64fe04da4499c0c4ec44f26abae",
          "message": "Start stable (#8696)",
          "timestamp": "2026-10-13T00:45:16+02:00",
          "tree_id": "f03cd888a7139de6614ceae47096b81be5175e05",
          "url": "https://github.com/TanStack/router/commit/f243c61e95dae64fe04da4499c0c4ec44f26abae"
        },
        "date": 1791845345037,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99098,
            "unit": "bytes",
            "extra": "raw=309621; brotli=86114; initial_gzip=98958"
          },
          {
            "name": "react-start.query-integration",
            "value": 106693,
            "unit": "bytes",
            "extra": "raw=336840; brotli=92685; initial_gzip=106553"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99818,
            "unit": "bytes",
            "extra": "raw=311006; brotli=86733; initial_gzip=98957"
          },
          {
            "name": "react-start.full",
            "value": 102233,
            "unit": "bytes",
            "extra": "raw=319091; brotli=88754; initial_gzip=102094"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102743,
            "unit": "bytes",
            "extra": "raw=320745; brotli=88736; initial_gzip=102570"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103164,
            "unit": "bytes",
            "extra": "raw=321722; brotli=89109; initial_gzip=102997"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106000,
            "unit": "bytes",
            "extra": "raw=330647; brotli=91471; initial_gzip=105827"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52392,
            "unit": "bytes",
            "extra": "raw=153592; brotli=46452; initial_gzip=52266"
          },
          {
            "name": "vue-start.minimal",
            "value": 66938,
            "unit": "bytes",
            "extra": "raw=190127; brotli=59741; initial_gzip=66811"
          },
          {
            "name": "vue-start.full",
            "value": 70757,
            "unit": "bytes",
            "extra": "raw=202273; brotli=63052; initial_gzip=70629"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "80e2eabf482ce09aef024d463802e1c4f781c4a1",
          "message": "ci: Version Packages (#8661)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-10-13T01:14:33+02:00",
          "tree_id": "93771c26e854447f51d5d62dc329a3d5fea6c400",
          "url": "https://github.com/TanStack/router/commit/80e2eabf482ce09aef024d463802e1c4f781c4a1"
        },
        "date": 1791847218461,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99098,
            "unit": "bytes",
            "extra": "raw=309621; brotli=86114; initial_gzip=98958"
          },
          {
            "name": "react-start.query-integration",
            "value": 106693,
            "unit": "bytes",
            "extra": "raw=336840; brotli=92685; initial_gzip=106553"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99818,
            "unit": "bytes",
            "extra": "raw=311006; brotli=86733; initial_gzip=98957"
          },
          {
            "name": "react-start.full",
            "value": 102233,
            "unit": "bytes",
            "extra": "raw=319091; brotli=88754; initial_gzip=102094"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102743,
            "unit": "bytes",
            "extra": "raw=320749; brotli=88694; initial_gzip=102568"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103159,
            "unit": "bytes",
            "extra": "raw=321725; brotli=89127; initial_gzip=102990"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106003,
            "unit": "bytes",
            "extra": "raw=330651; brotli=91520; initial_gzip=105828"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52392,
            "unit": "bytes",
            "extra": "raw=153592; brotli=46452; initial_gzip=52266"
          },
          {
            "name": "vue-start.minimal",
            "value": 66938,
            "unit": "bytes",
            "extra": "raw=190127; brotli=59741; initial_gzip=66811"
          },
          {
            "name": "vue-start.full",
            "value": 70757,
            "unit": "bytes",
            "extra": "raw=202273; brotli=63052; initial_gzip=70629"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "740b0ce17737d1f7398740136acdbeabe80df7d8",
          "message": "perf: skip unused Start request setup (#8451)\n\nCreate the request middleware deduplication set only when request\nmiddleware is configured, and pass Start's serialization adapters to the\nrouter without copying them when the router adds none.\n\nServer route handlers and route middleware now receive the router's\ndecoded pathname, the one used for route matching.\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-13T01:33:36+02:00",
          "tree_id": "da8c6a66e99465482002782225cc80313b2df961",
          "url": "https://github.com/TanStack/router/commit/740b0ce17737d1f7398740136acdbeabe80df7d8"
        },
        "date": 1791848275297,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99098,
            "unit": "bytes",
            "extra": "raw=309621; brotli=86114; initial_gzip=98958"
          },
          {
            "name": "react-start.query-integration",
            "value": 106693,
            "unit": "bytes",
            "extra": "raw=336840; brotli=92685; initial_gzip=106553"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99818,
            "unit": "bytes",
            "extra": "raw=311006; brotli=86733; initial_gzip=98957"
          },
          {
            "name": "react-start.full",
            "value": 102233,
            "unit": "bytes",
            "extra": "raw=319091; brotli=88754; initial_gzip=102094"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102743,
            "unit": "bytes",
            "extra": "raw=320749; brotli=88694; initial_gzip=102568"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103159,
            "unit": "bytes",
            "extra": "raw=321725; brotli=89127; initial_gzip=102990"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106003,
            "unit": "bytes",
            "extra": "raw=330651; brotli=91520; initial_gzip=105828"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52392,
            "unit": "bytes",
            "extra": "raw=153592; brotli=46452; initial_gzip=52266"
          },
          {
            "name": "vue-start.minimal",
            "value": 66938,
            "unit": "bytes",
            "extra": "raw=190127; brotli=59741; initial_gzip=66811"
          },
          {
            "name": "vue-start.full",
            "value": 70757,
            "unit": "bytes",
            "extra": "raw=202273; brotli=63052; initial_gzip=70629"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "4ff63eb8a469d5f318dd31579c03c867c88f0384",
          "message": "ci: Version Packages (#8700)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-10-13T01:43:37+02:00",
          "tree_id": "fc078af130168ab061417d4d23a877acb364c6d2",
          "url": "https://github.com/TanStack/router/commit/4ff63eb8a469d5f318dd31579c03c867c88f0384"
        },
        "date": 1791848839222,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99098,
            "unit": "bytes",
            "extra": "raw=309621; brotli=86114; initial_gzip=98958"
          },
          {
            "name": "react-start.query-integration",
            "value": 106693,
            "unit": "bytes",
            "extra": "raw=336840; brotli=92685; initial_gzip=106553"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99818,
            "unit": "bytes",
            "extra": "raw=311006; brotli=86733; initial_gzip=98957"
          },
          {
            "name": "react-start.full",
            "value": 102233,
            "unit": "bytes",
            "extra": "raw=319091; brotli=88754; initial_gzip=102094"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102743,
            "unit": "bytes",
            "extra": "raw=320749; brotli=88694; initial_gzip=102568"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103159,
            "unit": "bytes",
            "extra": "raw=321725; brotli=89127; initial_gzip=102990"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106003,
            "unit": "bytes",
            "extra": "raw=330651; brotli=91520; initial_gzip=105828"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52392,
            "unit": "bytes",
            "extra": "raw=153592; brotli=46452; initial_gzip=52266"
          },
          {
            "name": "vue-start.minimal",
            "value": 66938,
            "unit": "bytes",
            "extra": "raw=190127; brotli=59741; initial_gzip=66811"
          },
          {
            "name": "vue-start.full",
            "value": 70757,
            "unit": "bytes",
            "extra": "raw=202273; brotli=63052; initial_gzip=70629"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "923d98b18b6cd90b6219591e20e86115dc61048e",
          "message": "chore(deps): bump diff to ^9.0.0 (#8709)\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-14T00:28:28+02:00",
          "tree_id": "eebe197ddd82d342beb7487a2b75e8b545cf69c9",
          "url": "https://github.com/TanStack/router/commit/923d98b18b6cd90b6219591e20e86115dc61048e"
        },
        "date": 1791931365991,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99098,
            "unit": "bytes",
            "extra": "raw=309621; brotli=86114; initial_gzip=98958"
          },
          {
            "name": "react-start.query-integration",
            "value": 106693,
            "unit": "bytes",
            "extra": "raw=336840; brotli=92685; initial_gzip=106553"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99818,
            "unit": "bytes",
            "extra": "raw=311006; brotli=86733; initial_gzip=98957"
          },
          {
            "name": "react-start.full",
            "value": 102233,
            "unit": "bytes",
            "extra": "raw=319091; brotli=88754; initial_gzip=102094"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102743,
            "unit": "bytes",
            "extra": "raw=320749; brotli=88694; initial_gzip=102568"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103159,
            "unit": "bytes",
            "extra": "raw=321725; brotli=89127; initial_gzip=102990"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106003,
            "unit": "bytes",
            "extra": "raw=330651; brotli=91520; initial_gzip=105828"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52392,
            "unit": "bytes",
            "extra": "raw=153592; brotli=46452; initial_gzip=52266"
          },
          {
            "name": "vue-start.minimal",
            "value": 66938,
            "unit": "bytes",
            "extra": "raw=190127; brotli=59741; initial_gzip=66811"
          },
          {
            "name": "vue-start.full",
            "value": 70757,
            "unit": "bytes",
            "extra": "raw=202273; brotli=63052; initial_gzip=70629"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "71d9694da6346fbece2cda4ecde92b0b12a7ee08",
          "message": "chore(deps): bump fetchdts to ^0.2.0 (#8710)\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-14T00:53:46+02:00",
          "tree_id": "c13c6a6bcb587793fac20131440d506903bacf12",
          "url": "https://github.com/TanStack/router/commit/71d9694da6346fbece2cda4ecde92b0b12a7ee08"
        },
        "date": 1791932388538,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99098,
            "unit": "bytes",
            "extra": "raw=309621; brotli=86114; initial_gzip=98958"
          },
          {
            "name": "react-start.query-integration",
            "value": 106693,
            "unit": "bytes",
            "extra": "raw=336840; brotli=92685; initial_gzip=106553"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99818,
            "unit": "bytes",
            "extra": "raw=311006; brotli=86733; initial_gzip=98957"
          },
          {
            "name": "react-start.full",
            "value": 102233,
            "unit": "bytes",
            "extra": "raw=319091; brotli=88754; initial_gzip=102094"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102743,
            "unit": "bytes",
            "extra": "raw=320749; brotli=88694; initial_gzip=102568"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103159,
            "unit": "bytes",
            "extra": "raw=321725; brotli=89127; initial_gzip=102990"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106003,
            "unit": "bytes",
            "extra": "raw=330651; brotli=91520; initial_gzip=105828"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52392,
            "unit": "bytes",
            "extra": "raw=153592; brotli=46452; initial_gzip=52266"
          },
          {
            "name": "vue-start.minimal",
            "value": 66938,
            "unit": "bytes",
            "extra": "raw=190127; brotli=59741; initial_gzip=66811"
          },
          {
            "name": "vue-start.full",
            "value": 70757,
            "unit": "bytes",
            "extra": "raw=202273; brotli=63052; initial_gzip=70629"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "fdc10fa13fbac758615f9a3d37075088d1cc1e1f",
          "message": "chore(deps): bump srvx to ^1.0.0 and @vitejs/plugin-rsc to ^0.5.37 (#8708)\n\n* chore(deps): bump srvx to ^1.0.0\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* chore(deps): bump @vitejs/plugin-rsc to ^0.5.37\n\n0.5.37 depends on srvx ^1.0.5, which drops the last srvx 0.11 copy from\nthe lockfile. It is temporarily excluded from minimumReleaseAge until it\nis 24h old.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* chore: drop minimumReleaseAge exclusion for @vitejs/plugin-rsc\n\n0.5.37 is now older than the 24h minimum release age.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(ci): TEMP experiment - rsc e2e on srvx 0.10 (revert before merge)\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* Revert \"test(ci): TEMP experiment - rsc e2e on srvx 0.10 (revert before merge)\"\n\nThis reverts commit 2c7279a0b9.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-14T15:24:04+02:00",
          "tree_id": "74c0accffa86edcd6a6b550b7815bfcb5d31ac8c",
          "url": "https://github.com/TanStack/router/commit/fdc10fa13fbac758615f9a3d37075088d1cc1e1f"
        },
        "date": 1791984439582,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99098,
            "unit": "bytes",
            "extra": "raw=309621; brotli=86114; initial_gzip=98958"
          },
          {
            "name": "react-start.query-integration",
            "value": 106693,
            "unit": "bytes",
            "extra": "raw=336840; brotli=92685; initial_gzip=106553"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99818,
            "unit": "bytes",
            "extra": "raw=311006; brotli=86733; initial_gzip=98957"
          },
          {
            "name": "react-start.full",
            "value": 102233,
            "unit": "bytes",
            "extra": "raw=319091; brotli=88754; initial_gzip=102094"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102743,
            "unit": "bytes",
            "extra": "raw=320749; brotli=88694; initial_gzip=102568"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103159,
            "unit": "bytes",
            "extra": "raw=321725; brotli=89127; initial_gzip=102990"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106003,
            "unit": "bytes",
            "extra": "raw=330651; brotli=91520; initial_gzip=105828"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52392,
            "unit": "bytes",
            "extra": "raw=153592; brotli=46452; initial_gzip=52266"
          },
          {
            "name": "vue-start.minimal",
            "value": 66938,
            "unit": "bytes",
            "extra": "raw=190127; brotli=59741; initial_gzip=66811"
          },
          {
            "name": "vue-start.full",
            "value": 70757,
            "unit": "bytes",
            "extra": "raw=202273; brotli=63052; initial_gzip=70629"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "140efa4347859f04a9d95f8e61031196341d3d78",
          "message": "ci: Version Packages (#8701)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-10-14T16:46:30+02:00",
          "tree_id": "d2dae966f5efdbcd7bc855148f3efc22c953f6fb",
          "url": "https://github.com/TanStack/router/commit/140efa4347859f04a9d95f8e61031196341d3d78"
        },
        "date": 1791989396269,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99098,
            "unit": "bytes",
            "extra": "raw=309621; brotli=86114; initial_gzip=98958"
          },
          {
            "name": "react-start.query-integration",
            "value": 106693,
            "unit": "bytes",
            "extra": "raw=336840; brotli=92685; initial_gzip=106553"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99818,
            "unit": "bytes",
            "extra": "raw=311006; brotli=86733; initial_gzip=98957"
          },
          {
            "name": "react-start.full",
            "value": 102233,
            "unit": "bytes",
            "extra": "raw=319091; brotli=88754; initial_gzip=102094"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102743,
            "unit": "bytes",
            "extra": "raw=320749; brotli=88694; initial_gzip=102568"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103159,
            "unit": "bytes",
            "extra": "raw=321725; brotli=89127; initial_gzip=102990"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106003,
            "unit": "bytes",
            "extra": "raw=330651; brotli=91520; initial_gzip=105828"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52392,
            "unit": "bytes",
            "extra": "raw=153592; brotli=46452; initial_gzip=52266"
          },
          {
            "name": "vue-start.minimal",
            "value": 66938,
            "unit": "bytes",
            "extra": "raw=190127; brotli=59741; initial_gzip=66811"
          },
          {
            "name": "vue-start.full",
            "value": 70757,
            "unit": "bytes",
            "extra": "raw=202273; brotli=63052; initial_gzip=70629"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "7a0672503857283614799a0b480f4a82110e5ab6",
          "message": "chore(deps): upgrade Vitest to 5 and migrate benchmarks to the bench fixture (#8723)",
          "timestamp": "2026-10-16T00:41:32+02:00",
          "tree_id": "faef3819a8fe8a3deaa6bdee64a19315ce44d2f8",
          "url": "https://github.com/TanStack/router/commit/7a0672503857283614799a0b480f4a82110e5ab6"
        },
        "date": 1792104286965,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89666,
            "unit": "bytes",
            "extra": "raw=279879; brotli=78230; initial_gzip=89526"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39158,
            "unit": "bytes",
            "extra": "raw=112648; brotli=35371; initial_gzip=39030"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56311,
            "unit": "bytes",
            "extra": "raw=158323; brotli=50858; initial_gzip=56184"
          },
          {
            "name": "react-start.minimal",
            "value": 99098,
            "unit": "bytes",
            "extra": "raw=309621; brotli=86114; initial_gzip=98958"
          },
          {
            "name": "react-start.query-integration",
            "value": 106693,
            "unit": "bytes",
            "extra": "raw=336840; brotli=92685; initial_gzip=106553"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99818,
            "unit": "bytes",
            "extra": "raw=311006; brotli=86733; initial_gzip=98957"
          },
          {
            "name": "react-start.full",
            "value": 102233,
            "unit": "bytes",
            "extra": "raw=319091; brotli=88754; initial_gzip=102094"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102743,
            "unit": "bytes",
            "extra": "raw=320749; brotli=88694; initial_gzip=102568"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103159,
            "unit": "bytes",
            "extra": "raw=321725; brotli=89127; initial_gzip=102990"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106003,
            "unit": "bytes",
            "extra": "raw=330651; brotli=91520; initial_gzip=105828"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52392,
            "unit": "bytes",
            "extra": "raw=153592; brotli=46452; initial_gzip=52266"
          },
          {
            "name": "vue-start.minimal",
            "value": 66938,
            "unit": "bytes",
            "extra": "raw=190127; brotli=59741; initial_gzip=66811"
          },
          {
            "name": "vue-start.full",
            "value": 70757,
            "unit": "bytes",
            "extra": "raw=202273; brotli=63052; initial_gzip=70629"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@maxkatz.me",
            "name": "Max Katz",
            "username": "maxktz"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "18154b1c45454a70aa77e9d6d27c8a6e0733d031",
          "message": "perf: lower manifest script preload priority (#8212)\n\n* perf: lower manifest script preload priority\n\n* fix(start-server-core): forward fetchPriority into static Early Hints\n\nStatic script hints were built from getScriptPreloadAttrs but copied only\nhref, rel, as and crossOrigin, so Chromium started hinted preloads at\nMEDIUM before the HTML's fetchPriority=\"low\" arrived. Build them with the\nshared addEarlyHintFetchAttrs helper, which the dynamic hint path already\nuses, so fetchPriority (and crossOrigin) are carried into 103 hints and the\nresponse Link header.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test: cover low-priority manifest preloads in Solid and Vue\n\nAdd a Solid server-suite SSR test for module and IIFE preloads and assert\nfetchpriority=\"low\" on rendered preloads in the Solid and Vue HeadContent\ntests.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* docs: note low-priority JavaScript Early Hints\n\nMention that JavaScript Early Hints carry fetchpriority=low and extend the\nchangeset to start-server-core.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Manuel Schiller <6340397+schiller-manuel@users.noreply.github.com>\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-16T15:35:33+02:00",
          "tree_id": "f5eb8c8d2c70809f0bfa7666a976ad95fe9d675a",
          "url": "https://github.com/TanStack/router/commit/18154b1c45454a70aa77e9d6d27c8a6e0733d031"
        },
        "date": 1792157927585,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "caaf32da35e250c1344a350fdd80cfc631c24b3c",
          "message": "ci: Version Packages (#8733)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-10-16T23:05:28+02:00",
          "tree_id": "555d195f1acdb01a59f1cd57fd29eec0ce79eba5",
          "url": "https://github.com/TanStack/router/commit/caaf32da35e250c1344a350fdd80cfc631c24b3c"
        },
        "date": 1792184946073,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "689a7c5419de68bce0aaaef72b9a36f115ea1398",
          "message": "fix(react-router): publish agent skills (#8671)\n\nThe skills added in #6866 were never published for @tanstack/react-router\nbecause its `files` list, unlike the other packages with skills, omitted\n`skills`.\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-17T09:11:16+02:00",
          "tree_id": "b9f4078999e0eb2cc8767bf9006b19cf81e29b47",
          "url": "https://github.com/TanStack/router/commit/689a7c5419de68bce0aaaef72b9a36f115ea1398"
        },
        "date": 1792221276949,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "32a3360cba0e0f884b3215813a48c63467f5a53c",
          "message": "docs(skills): reference cross-package skills by intent ID (#8670)\n\n@tanstack/intent 0.5.4 rejects SKILL.md links that resolve outside the\nowning package, which fails the \"Validate intent skills\" CI job. Replace\nthose relative links with `<package>#<skill>` identifiers that\n`intent load` resolves regardless of node_modules layout.\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-17T11:10:53+02:00",
          "tree_id": "72a28aa4346089843365efd9a0b602d2f692ad24",
          "url": "https://github.com/TanStack/router/commit/32a3360cba0e0f884b3215813a48c63467f5a53c"
        },
        "date": 1792228449271,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "647cb737a5622813d276d6042766692ca5ae67ed",
          "message": "refactor(router-plugin): remove enableRouteGeneration option (#8737)\n\nDisabling route generation also silently disabled autoCodeSplitting,\nbecause the code splitter relies on route metadata populated by the\ngenerator. Remove the option instead of patching the interaction, so the\ngenerator always runs.\n\nCloses #5087\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-17T12:22:15+02:00",
          "tree_id": "373474afb5a7033314cd66bcfd1520aa9a53ba93",
          "url": "https://github.com/TanStack/router/commit/647cb737a5622813d276d6042766692ca5ae67ed"
        },
        "date": 1792232725536,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "76cd9e178d2e2b8c08c9f101dc3e11887dc7d651",
          "message": "ci: keep bundle-size measurement out of the Test workflow (#8669)\n\nThe measurement target was named `build`, so `test:pr`/`test:ci` and\n`build:all` picked it up via `--targets=...,build`. Its cache entry was\nnever reused: the Bundle Size workflow runs with NX_NO_CLOUD and\n--skipRemoteCache. Rename it to `measure` (with explicit `cache: true`,\npreviously inherited from the `build` target default).\n\nSince dependency-only changes no longer reach this target through\n`nx affected`, add `.nvmrc`, `package.json` and `pnpm-lock.yaml` to the\nBundle Size workflow path filters so toolchain bumps are still measured.\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-17T12:35:23+02:00",
          "tree_id": "3c6f2dd8633183774d38e180c0d56faa8d2d85ea",
          "url": "https://github.com/TanStack/router/commit/76cd9e178d2e2b8c08c9f101dc3e11887dc7d651"
        },
        "date": 1792233522400,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "b1b111761bdfa7a0582f28ea78ee81fe7c59ed99",
          "message": "bump node version to 26.10.0 (#8509)\n\n* bump node version to 26.10.0\n\n* run benchmarks on  .nvmrc changes\n\n* Rename client-nav-benchmarks.yml to benchmarks.yml\n\n* chore(ci): update references to the renamed benchmarks workflow\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-10-17T17:04:18+02:00",
          "tree_id": "fbf3165075ee15d23804bf9f59478b32b6554917",
          "url": "https://github.com/TanStack/router/commit/b1b111761bdfa7a0582f28ea78ee81fe7c59ed99"
        },
        "date": 1792249584557,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "34962865+shkumbinhasani@users.noreply.github.com",
            "name": "Shkumbin Hasani",
            "username": "shkumbinhasani"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "d9b07e8d3b724cdbfac0aa2fba4c1f7a3a241100",
          "message": "perf(start-plugin-core): skip resolving member calls on non-namespace receivers (#8758)\n\n* perf(start-plugin-core): skip resolving member calls on non-namespace receivers\n\nA top-level `a.b()` initializer was a direct-call candidate for any `a`, so\n`const Input = z.object({...})` resolved `z` and, in dev, loaded and parsed all\nof zod through `?server-fn-module-lookup` while every compiled file waited.\n\nFor a receiver that is not a namespace import, resolution gives the call the\nkind of the receiver itself, which only yields a candidate when the receiver\nis an env-only factory and the code calls one of its properties. Skip those\ncalls; namespace calls, identifier calls and method chains resolve as before.\n\nRefs #8757\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(start-plugin-core): cover member calls across compiler modes\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>\nCo-authored-by: Sheraff <me@florianpellet.com>",
          "timestamp": "2026-10-18T23:17:05+02:00",
          "tree_id": "b6eb553c6a59e9376719e3dd7d55d02a2728029e",
          "url": "https://github.com/TanStack/router/commit/d9b07e8d3b724cdbfac0aa2fba4c1f7a3a241100"
        },
        "date": 1792358354591,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "gurupungavn@gmail.com",
            "name": "Guru 🦄",
            "username": "guru-irl"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "ed5577593a749b8c7193cc7b5d945fd084bfac2f",
          "message": "fix(start-plugin-core): skip the Rsbuild import-protection loader when disabled (#8748)\n\n* fix(start-plugin-core): skip the Rsbuild import-protection loader when disabled\n\n- With import protection disabled, the Rsbuild integration still added\n  its post loader for every JS and TS module, node_modules included,\n  plus its virtual modules plugin. The loader returned at once, but every\n  module still paid for a loader step.\n- Register nothing when import protection is disabled, as the Vite\n  plugin does.\n\n* test(start-plugin-core): drop the disabled import-protection unit test",
          "timestamp": "2026-10-19T08:51:03+02:00",
          "tree_id": "12d551c5167b6e84774b2914c753a9a0741b5637",
          "url": "https://github.com/TanStack/router/commit/ed5577593a749b8c7193cc7b5d945fd084bfac2f"
        },
        "date": 1792393013018,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "08a419c109ea2739fef0b893e09f4919fbd1b0d8",
          "message": "chore: update Node.js to 26.12.1 (#8779)",
          "timestamp": "2026-10-21T19:28:23+02:00",
          "tree_id": "014beab2f06cbe3b2d4bf7baee248e6623b18e1c",
          "url": "https://github.com/TanStack/router/commit/08a419c109ea2739fef0b893e09f4919fbd1b0d8"
        },
        "date": 1792603849224,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "6b9fe6d29552270836c511bc9b343d73541f4424",
          "message": "ci: Version Packages (#8745)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-10-22T22:05:39+02:00",
          "tree_id": "0d2e37ff1621a71c2916c2837435649302e8836d",
          "url": "https://github.com/TanStack/router/commit/6b9fe6d29552270836c511bc9b343d73541f4424"
        },
        "date": 1792699732748,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "nic.beaussart@gmail.com",
            "name": "Nicolas Beaussart",
            "username": "beaussan"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "da2adec76dbe6c0da6d6a0d5640f7b9388217f45",
          "message": "ci: upgrade Nx and migrate worker configuration (#8807)",
          "timestamp": "2026-10-25T01:21:10+02:00",
          "tree_id": "119f5d5a3724a86af15b952ecd7e8ab9e58e9ee8",
          "url": "https://github.com/TanStack/router/commit/da2adec76dbe6c0da6d6a0d5640f7b9388217f45"
        },
        "date": 1792884229137,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "f723f3b8be0699746e6e3192a16e3a8aaf3ce121",
          "message": "update generated route trees (#8841)",
          "timestamp": "2026-11-01T23:36:36+01:00",
          "tree_id": "43f17f3dc776ca238b95e8d45d54650265af1edf",
          "url": "https://github.com/TanStack/router/commit/f723f3b8be0699746e6e3192a16e3a8aaf3ce121"
        },
        "date": 1793572762168,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "c28c7ebb386b2024c338d8264cf09a99555b51af",
          "message": "test(router-utils): re-enable unit tests (#8849)\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-03T16:07:57+01:00",
          "tree_id": "db3ed5d1866a4f5a204f7c808d878078cb2869a5",
          "url": "https://github.com/TanStack/router/commit/c28c7ebb386b2024c338d8264cf09a99555b51af"
        },
        "date": 1793718728155,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "d25081952dd04a5f5a44db7c8df5cbbf50fad054",
          "message": "chore(router-plugin): require Vite 6 or later in the peer range (#8851)\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-03T16:28:45+01:00",
          "tree_id": "ea8e9c1eb1aa56ce2a316d5b7b33dd3bb6eed05c",
          "url": "https://github.com/TanStack/router/commit/d25081952dd04a5f5a44db7c8df5cbbf50fad054"
        },
        "date": 1793719877244,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "94f36c4a9ecf3062b326a8eb772e73b00c0644d9",
          "message": "fix(router-plugin): throw on autoCodeSplitting with esbuild (#8852)\n\n* fix(router-plugin): throw on autoCodeSplitting with esbuild\n\nThe esbuild plugin silently bundled every route without splitting when\n`autoCodeSplitting` was enabled. It now throws a clear error, and\n`TanStackRouterCodeSplitterEsbuild` always throws. Route generation is\nunchanged. Extracted from #8817.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* docs(router-plugin): drop autoCodeSplitting from the esbuild skill example\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-03T17:11:14+01:00",
          "tree_id": "66d7f50779f0a1808ee67e9e1a369ef1b8540a0d",
          "url": "https://github.com/TanStack/router/commit/94f36c4a9ecf3062b326a8eb772e73b00c0644d9"
        },
        "date": 1793722491492,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "13b625683030ea4ab359495ecda570e05e472587",
          "message": "refactor(router-plugin): remove `compilerPlugins` and splitter internals from the root entry (#8853)\n\n* refactor(router-plugin)!: remove `compilerPlugins` and splitter internals from the root entry\n\nRemove the experimental `codeSplittingOptions.compilerPlugins` hook and\nstop exporting the Babel splitter's internals from the package root:\n`unpluginRouterCodeSplitterFactory`, `getObjectPropertyKeyName`,\n`CodeSplitCompilerPlugin`, `ReferenceRouteCompilerPlugin`,\n`ReferenceRouteCompilerPluginContext` and\n`VirtualRouteSplitNodeCompilerPluginContext`.\n\nSplit out of #8817.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* chore: make the changeset a patch\n\nThe removed option and exports were internal, not public API.\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-03T17:38:08+01:00",
          "tree_id": "e5fea0d2a46fe36dc839c354bb00ce4eb207c12d",
          "url": "https://github.com/TanStack/router/commit/13b625683030ea4ab359495ecda570e05e472587"
        },
        "date": 1793724127437,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "533ca2704452f36c5fef5c5fe084554d9b5db1ab",
          "message": "refactor(router-plugin): remove `plugin.hmr.style` and `HmrOptions` (#8856)\n\nThe option was undocumented. The webpack and Rspack entries overwrote it\nwith `'webpack'`, and on Vite `'webpack'` emitted `import.meta.webpackHot`,\nwhich broke route HMR. The HMR style is now an internal parameter: the\ncomposed plugin derives it from the bundler unplugin reports, and the\nstandalone webpack/Rspack code-splitter entries pass `'webpack'`.\n\nSplit out of #8817.\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-03T18:54:15+01:00",
          "tree_id": "981b467a9b6cb6c158577c97c77ba523af507583",
          "url": "https://github.com/TanStack/router/commit/533ca2704452f36c5fef5c5fe084554d9b5db1ab"
        },
        "date": 1793729310783,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "446ce1b30650d85f1fc78f2d1ee42712e40b75c6",
          "message": "chore: require Node ^20.19.0 || >=22.12.0 in engines (#8855)\n\n* chore: require Node ^20.19.0 || >=22.12.0 in engines\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* chore: say why the Node engines range narrows in the changeset\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-03T19:15:33+01:00",
          "tree_id": "9e750128ea1b846f392e9035ac42ae943b795a48",
          "url": "https://github.com/TanStack/router/commit/446ce1b30650d85f1fc78f2d1ee42712e40b75c6"
        },
        "date": 1793730154221,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "ad5b3b7a0990eed7351d672ea6695d341108e0d6",
          "message": "fix(router-generator): type route-group layouts with full path `'/'` (#8857)\n\n* fix(router-generator): type route-group layouts with full path `'/'`\n\nA pathless layout inside a route group (`/(group)/_layout`) strips down\nto `/`, and dropping the trailing slash left `''` in `FileRoutesByPath`.\nThe router gives that layout the full path `/` at runtime, as it does for\na pathless layout outside a group.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* fix(router-generator): a childless route-group layout next to the index route still generates\n\nWith route-group layouts now typed with the full path `/`, a layout\nwithout child routes yet (`(group)/_layout.tsx` or `(group)/route.tsx`)\nnext to `index.tsx` failed generation with \"Conflicting configuration\npaths\", where it used to generate. Pathless and route-group layouts match\nno URL of their own, so the full-path uniqueness check skips them, as\n#8817 does. This also lets a childless `_auth.tsx` next to the index\nroute generate.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* fix(router-generator): a pathless layout that carries a path still conflicts\n\n`foo/_layout.tsx` without `foo.tsx` is given `path: '/foo'`, so it\nmatches `/foo` like `(group)/foo.tsx` or `foo_.tsx` does. Main rejected\nthat pair as conflicting; the previous commit skipped every pathless\nlayout in the full-path uniqueness check and let both through. Skip only\nthe layouts the route tree gives no `path`, using the same condition the\ntree printer uses.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* fix(router-generator): keep main's full-path conflicts, change only the types\n\nThe route tree lists the index route before a pathless layout, and the\nrouter then matches `/` to a childless `_auth.tsx` instead of the index\nroute. Main refused that pair; skipping pathless layouts in the\nuniqueness check let it through. Keep the check on main's key instead: the\nstripped full path, which is `''` for a route group's layout, so a\nchildless group layout still generates next to the index route as on\nmain. Only the types use `'/'`.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-03T19:54:33+01:00",
          "tree_id": "b481a7fdc16a384d073f61778453a860940974ab",
          "url": "https://github.com/TanStack/router/commit/ad5b3b7a0990eed7351d672ea6695d341108e0d6"
        },
        "date": 1793732506932,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311026; brotli=86735; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102754,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88706; initial_gzip=102579"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103170,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89060; initial_gzip=103001"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106013,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91525; initial_gzip=105838"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "da8c28c498230a5730ce75b2693baeeb3ef68ac1",
          "message": "fix(start-plugin-core): pass Start's router options through to the generator and code splitter (#8861)\n\n* fix(start-plugin-core): pass Start's router options through to the generator and splitter\n\n- `router.plugins` reach the route generator (#7768): one shared\n  `startGeneratorConfig` (from #8817) appends them after Start's own\n  generator plugins, on Vite and Rsbuild.\n- A function-form `routeTreeFileFooter` is called at every print; Vite\n  no longer caches its first result.\n- Rsbuild's server build keeps `codeSplittingOptions.deleteNodes`.\n- Vite matches the client route tree by its exact id (#8839), not by an\n  unescaped `new RegExp(path)`.\n\nRegression tests build and serve real Start apps with the built\n`@tanstack/react-start` plugins (`tests/integration/start-app.ts`).\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(start-plugin-core): link the test apps' packages with junctions on Windows\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(start-plugin-core): run the real-build tests in their own test:integration target\n\nThe cross-platform unit-test job (Linux arm64, Windows) timed out in the\nVite dev footer test: the dev server never picked up the new route file.\n`test:unit` goes back to main's dependencies (`^build`); the real-build\ntests move to a `test:integration` target that builds this package and\n`@tanstack/react-start` first. `test:pr`/`test:ci` run it, so it runs in\nthe Linux `Test` job only.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(start-plugin-core): wait for the dev server's file watcher before adding a route\n\nThe generator prints the first route tree in `configResolved`, before\nVite creates its watcher, so the first tree says nothing about the\nwatcher being ready. A route file written during the watcher's initial\nscan is taken as an existing file and never reported (no `add`), which\nis how the footer test timed out on Linux arm64 and Windows. The test\nnow writes a file the generator ignores until the watcher reports it,\nthen adds the route once.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-03T21:39:54+01:00",
          "tree_id": "4564711beeaa5b4dfbee7bb5896722679876a2c7",
          "url": "https://github.com/TanStack/router/commit/da8c28c498230a5730ce75b2693baeeb3ef68ac1"
        },
        "date": 1793738701285,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311028; brotli=86742; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102763,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88727; initial_gzip=102589"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103184,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89063; initial_gzip=103016"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106020,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91408; initial_gzip=105846"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "01fab5a6c8aed70d61d82c64bc344cbac66c240c",
          "message": "fix(start-plugin-core): keep the app's server.compress on Rsbuild (#8863)\n\n* fix(start-plugin-core): keep the app's server.compress on Rsbuild\n\nThe Rsbuild plugin always set `server.compress: false`, so an app's\n`server: { compress: true }` had no effect (#8544). It now sets it only\nwhen the app leaves it unset: a compressed streamed page reaches the\nbrowser only once the stream ends.\n\nFrom #8817. Rsbuild merges its defaults (`compress: true`) into the\nconfig before `modifyRsbuildConfig`, so the check reads the app's own\nconfig through `api.getRsbuildConfig('original')`.\n\nFixes #8544\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* fix(start-plugin-core): require @rsbuild/core ^2.0.5 for Start's Rsbuild plugin\n\nNow that an app's `server.compress: true` takes effect, Rsbuild 2.0.0 to\n2.0.4 would corrupt SSR response headers: their compression middleware\nreads the raw header array `writeHead` form as an object. Rsbuild 2.0.5\nfixed it (web-infra-dev/rsbuild#7613). Raise the optional peer of\nstart-plugin-core, react-start, solid-start and vue-start to ^2.0.5.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-04T08:10:22+01:00",
          "tree_id": "c03eb547b477b363160ccd00d6e2ae1efc756833",
          "url": "https://github.com/TanStack/router/commit/01fab5a6c8aed70d61d82c64bc344cbac66c240c"
        },
        "date": 1793776423293,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311028; brotli=86742; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102763,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88727; initial_gzip=102589"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103184,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89063; initial_gzip=103016"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106020,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91408; initial_gzip=105846"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "gerrardsarah@gmail.com",
            "name": "Sarah Gerrard",
            "username": "LadyBluenotes"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "1ba19a04456983ee0f8adffd038b6b1194441e15",
          "message": "fix(router-plugin): omit browser warnings from production bundles (#8269)\n\n* fix(router-plugin): omit browser warnings from production bundles\n\n* fix(router-plugin): only the bundler's mode keeps the warning out of the page\n\nThe code splitter always passes isProduction, so the NODE_ENV fallback in the compiler was reachable only from direct test calls. The changeset now names the bug users see.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(router-plugin): real webpack and Rspack production builds ship no splitter warning\n\nBuilds an app whose route exports its component, with mode 'production' and with mode left out, and checks that no emitted JS names the app's absolute path. Fails on main. Replaces the fake-compiler matrix in router-plugin-context.test.ts.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Sheraff <me@florianpellet.com>\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-04T11:30:55+01:00",
          "tree_id": "09a99e1d9e9ad58c5a1e68755127dcbe72992337",
          "url": "https://github.com/TanStack/router/commit/1ba19a04456983ee0f8adffd038b6b1194441e15"
        },
        "date": 1793788388329,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311028; brotli=86742; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102763,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88727; initial_gzip=102589"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103184,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89063; initial_gzip=103016"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106020,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91408; initial_gzip=105846"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "545a8d3790989ca502153c3292c6b1e8063257f4",
          "message": "fix(start-plugin-core): require exsolve ^1.1.3, and see new entry files after a dev server restart (#8871)\n\n* fix(start-plugin-core): require exsolve ^1.1.3 and bypass its cache for entry lookups\n\nexsolve caches a failed `try: true` lookup as an Error in its\nprocess-wide cache. Before 1.1.2 that Error kept its call sites, and\nwith them its callers, alive for the life of the process (unjs/exsolve#63),\nso each build in one process left its objects behind. Require ^1.1.3.\n\nThe cache also kept misses: Start looks up its optional entries\n(`src/start.ts`, `src/client.tsx`, `src/server.ts`) once per plugin\ninstance, and a dev server restart got the cached miss for an entry\ncreated since. Entry lookups now pass `cache: false`.\n\nFrom #8817.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* docs(changeset): narrow the exsolve memory claim\n\nexsolve still caches lookups, and other packages in an app's build (for\nexample Nitro, which bundles an older exsolve) share its process-wide\ncache. Say what the bump fixes: Start's cached failed lookups no longer\nkeep each build's objects alive.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-04T13:28:02+01:00",
          "tree_id": "43a9cc947bb70da736e39349ec4e2a040e68100d",
          "url": "https://github.com/TanStack/router/commit/545a8d3790989ca502153c3292c6b1e8063257f4"
        },
        "date": 1793795448471,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311028; brotli=86742; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102763,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88727; initial_gzip=102589"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103184,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89063; initial_gzip=103016"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106020,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91408; initial_gzip=105846"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "f420d4a6dacfaa81d306b7bbc9af8f1010d1a1bc",
          "message": "fix(router-plugin): write `import.meta.hot.accept(` out in Vite route HMR (#8870)\n\n* fix(router-plugin): write `import.meta.hot.accept(` out in Vite route HMR\n\nVite's import analysis marks a module as a hot boundary only when its\ncode spells `import.meta.hot.accept(` out. The route HMR code called it\nthrough `const hot = import.meta.hot`, so a route module no framework\nplugin accepted (a `.ts` route file, or an app without\n`@vitejs/plugin-react`) reloaded the page on every edit.\n\nThe React HMR code also declared a top-level `const hot`, which made a\nroute file with its own `hot` binding fail with `Duplicate declaration\n\"hot\"`. Both now read `import.meta.hot` directly.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(router-plugin): keep the user's `hot` binding in the module under test\n\nSplit, the component reading `hot` moves to its chunk, and with it the\nuser's `const hot`, so the served route module no longer holds the\nbinding the HMR code could collide with. Serve the route unsplit and\nassert the declaration is still there.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-04T13:31:55+01:00",
          "tree_id": "aaacdb6037285ab60b7ceb53023bfb5304a81cf0",
          "url": "https://github.com/TanStack/router/commit/f420d4a6dacfaa81d306b7bbc9af8f1010d1a1bc"
        },
        "date": 1793795656335,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311028; brotli=86742; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102763,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88727; initial_gzip=102589"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103184,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89063; initial_gzip=103016"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106020,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91408; initial_gzip=105846"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "d05c6c66e7efc659286f37a56b3b1d4d267139e7",
          "message": "fix(vue-start): pre-bundle @tanstack/vue-store so a cold dev start doesn't reload the page (#8869)\n\nfix(vue-start): pre-bundle @tanstack/vue-store so a cold dev start doesn't reload\n\nVue Start excludes `@tanstack/vue-router` from optimization, so Vite's\nscanner never sees its `@tanstack/vue-store` import. Discovered while the\nfirst page loads, it imports `vue` and re-chunks the already optimized\n`vue`: Vite logs \"optimized dependencies changed. reloading\" and reloads\nthe page on every cold start. Declare it through `optimizeDeps.include`,\nas React Start does for `@tanstack/react-store`.\n\nFrom #8817.\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-04T13:38:11+01:00",
          "tree_id": "57b33805b89d6a40ce79980c38c57a97e98786de",
          "url": "https://github.com/TanStack/router/commit/d05c6c66e7efc659286f37a56b3b1d4d267139e7"
        },
        "date": 1793796130045,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311028; brotli=86742; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102763,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88727; initial_gzip=102589"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103184,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89063; initial_gzip=103016"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106020,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91408; initial_gzip=105846"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "pujitha.rathna@gmail.com",
            "name": "Pujitha Paladugu",
            "username": "pujitha24"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "c5320d7ca23eca82d720ac5629d2bad5cf7d9b02",
          "message": "fix(start-plugin-core): define TSS_SHELL in Rsbuild dev for SPA mode (#8805)\n\n* fix(start-plugin-core): define TSS_SHELL in Rsbuild dev for SPA mode\n\nIn Rsbuild dev mode, `source.define` now sets `process.env.TSS_SHELL` and `import.meta.env.TSS_SHELL` from `startConfig.spa?.enabled` (`\"true\"` when SPA mode is enabled, `\"false\"` otherwise). Before this, Rsbuild dev never defined `TSS_SHELL`, so with `spa: { enabled: true }` it server-rendered the matched route and ran its loader on the server instead of serving only the shell. Build and preview are unchanged: the define is added only when `isDev` is true.\n\nChanges:\n- `packages/start-plugin-core/src/rsbuild/plugin.ts`: add the dev-only `TSS_SHELL` defines to the Rsbuild define block.\n- `packages/start-plugin-core/tests/rsbuild/spa-shell-define.test.ts`: new test that calls the plugin's `modifyRsbuildConfig` hook. It checks that `TSS_SHELL` is `\"true\"` in dev with SPA enabled, `\"false\"` in dev without SPA, and not defined in build.\n- `.changeset/rsbuild-spa-dev-shell.md`: patch changeset for `@tanstack/start-plugin-core`.\n\nFixes #8543\n\nSigned-off-by: Pujitha Paladugu <10557236+pujitha24@users.noreply.github.com>\nAssisted-by: claude-sonnet-5-5 (via Claude Code)\n\n* test(start-plugin-core): check the SPA shell on a real Rsbuild dev server\n\n- `src/rsbuild/plugin.ts`: the `TSS_SHELL` define gets #8817's comment.\n- The regression test serves a real app with `rsbuild dev` (a new\n  `startRsbuildDevServer` in `tests/integration/start-app.ts`) and fetches\n  its `/` route: with `spa.enabled` the loader no longer runs on the\n  server; without it, the control still renders the route there. This is\n  #8817's `integration/rsbuild/dev-server-config.test.ts` scenario, and it\n  replaces the unit test that stubbed the plugin API.\n- The changeset says what users see.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(start-plugin-core): the SPA dev test checks the shell and counts loader runs\n\nThe SPA test only checked a 200 without `MARK_SERVER`, which an empty\nanswer or a loader run whose output the shell drops would also pass.\nThe root route now renders its own text, so the SPA answer must hold it\nwithout the `/` route's; the loader counts its runs on `globalThis`\n(Rsbuild dev runs the server bundle in the test's process), so the SPA\ntest asserts none and the control asserts one.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(react-start): check the dev SPA shell with an e2e on Vite and Rsbuild\n\nReplace the synthetic Rsbuild integration test with one e2e in\ne2e/react-start/basic, run against both dev servers:\ntest:e2e--vite-spa--dev and test:e2e--rsbuild-spa--dev\n(playwrightModes with E2E_DEV_SERVER, no app build, the shared dev\nserver prewarm). spa-shell.spec.ts checks that the raw document is the\nshell, that the route's loader and beforeLoad run in the browser, and\nthat client navigation works from the shell. It runs in the prod SPA\nmode too.\n\ntests/integration/start-app.ts is back to main's.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nSigned-off-by: Pujitha Paladugu <10557236+pujitha24@users.noreply.github.com>\nCo-authored-by: Pujitha Paladugu <10557236+pujitha24@users.noreply.github.com>\nCo-authored-by: Sheraff <me@florianpellet.com>\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-04T20:28:58+01:00",
          "tree_id": "63e82f8a028cdb3e9c9851ccba6956f54d1a7e13",
          "url": "https://github.com/TanStack/router/commit/c5320d7ca23eca82d720ac5629d2bad5cf7d9b02"
        },
        "date": 1793820832659,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311028; brotli=86742; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102763,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88727; initial_gzip=102589"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103184,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89063; initial_gzip=103016"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106020,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91408; initial_gzip=105846"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "bbf9b75808d8eee497a6dd1663f0cf08426512e0",
          "message": "fix(router-devtools-core): restore embedded panel styling (#8888)\n\n* fix(router-devtools-core): restore embedded panel styling\n\nAll devtools size tokens are `calc(var(--tsrd-font-size) * n)`, but only the\nfloating devtools set `--tsrd-font-size` (via JS). The embedded\nTanStackRouterDevtoolsPanel never had it defined, so every size declaration\nwas dropped: inherited font sizes, zero padding/gap/indentation and invisible\nroute status dots. Regressed in #1222 (v1.17.0).\n\nFall back to `1rem` when the variable is unset. Floating behavior is unchanged.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(react-router): read devtools mode from a validated search param\n\nUse root route validateSearch + useSearch instead of raw URLSearchParams,\nand render the shadow DOM panel through a portal instead of mounting the\nwhole app in a shadow root.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(react-router): validate devtools search param with zod\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* test(react-router): add links to switch devtools variants\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-08T01:55:41+01:00",
          "tree_id": "baca60bf71343ae03e35d7f02376fb32147e8671",
          "url": "https://github.com/TanStack/router/commit/bbf9b75808d8eee497a6dd1663f0cf08426512e0"
        },
        "date": 1794099500759,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311028; brotli=86742; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102763,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88727; initial_gzip=102589"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103184,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89063; initial_gzip=103016"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106020,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91408; initial_gzip=105846"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "7dbce0807db1ba4bbc2c630335e515e70a4e98d3",
          "message": "ci: Version Packages (#8854)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-11-08T02:00:36+01:00",
          "tree_id": "cb98756b8dc017e4f5f9459f9aa7c8875c89c350",
          "url": "https://github.com/TanStack/router/commit/7dbce0807db1ba4bbc2c630335e515e70a4e98d3"
        },
        "date": 1794099846914,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311028; brotli=86742; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102763,
            "unit": "bytes",
            "extra": "raw=320769; brotli=88727; initial_gzip=102589"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103184,
            "unit": "bytes",
            "extra": "raw=321745; brotli=89063; initial_gzip=103016"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106020,
            "unit": "bytes",
            "extra": "raw=330671; brotli=91408; initial_gzip=105846"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "3f226869e0af211ff7f1de5d7343e43462dbb101",
          "message": "fix(start-plugin-core): include CSS in Rsbuild dev SSR when the server runs in workerd (#8889)\n\nfix(start-plugin-core): write Rsbuild dev manifest into the server module\n\nIn Rsbuild dev, the start manifest was stored on the build process's\nglobalThis and read from there by the SSR manifest module. When the server\nenvironment runs in another runtime, such as workerd with\nrsbuild-plugin-cloudflare, that global is invisible, so SSR fell back to a\nmanifest without CSS and pages rendered unstyled.\n\nWrite the dev manifest into the server's manifest virtual module instead,\nonly when its content changes. Add rsbuild dev variants (Node and workerd)\nto the css-modules e2e app to cover it.\n\nFixes #8886\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-08T09:05:42+01:00",
          "tree_id": "5a34eab939a4749839adbcf4e07ffa9cbc5c8028",
          "url": "https://github.com/TanStack/router/commit/3f226869e0af211ff7f1de5d7343e43462dbb101"
        },
        "date": 1794125299078,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311028; brotli=86742; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102753,
            "unit": "bytes",
            "extra": "raw=320767; brotli=88781; initial_gzip=102578"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103171,
            "unit": "bytes",
            "extra": "raw=321743; brotli=89104; initial_gzip=103002"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106010,
            "unit": "bytes",
            "extra": "raw=330669; brotli=91472; initial_gzip=105835"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "559c7ded6e2a6eeda3f91c80d8c03f4cfeb9a206",
          "message": "fix(start-plugin-core): restore CSS in Rsbuild RSC dev SSR (#8892)\n\nfix(start-plugin-core): rebuild the Rsbuild RSC dev manifest after the client build\n\n#8889 moved the Rsbuild dev manifest from a build-process global into the\nserver's manifest module. With React Server Components the client and server\ncompile concurrently, so the manifest is written while the server\ncompilation is already running, and dev SSR kept the fallback manifest\nwithout CSS.\n\nRun the existing RSC finishMake manifest rebuild in dev too. In dev it only\nrebuilds when the manifest was written since this compiler last rebuilt it.\n\nAdd an Rsbuild dev mode to the rsc e2e app (test:e2e:dev:rsbuild). On main,\nnine CSS tests fail in it; with this change the full suite passes. Also\naccept Rsbuild dev's CSS module class names in the scoped-class assertion.\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-08T10:33:30+01:00",
          "tree_id": "7208f97a0e0f18cb4a1b1f4ed29834156ef92eef",
          "url": "https://github.com/TanStack/router/commit/559c7ded6e2a6eeda3f91c80d8c03f4cfeb9a206"
        },
        "date": 1794130627190,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311028; brotli=86742; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 102753,
            "unit": "bytes",
            "extra": "raw=320767; brotli=88781; initial_gzip=102578"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 103171,
            "unit": "bytes",
            "extra": "raw=321743; brotli=89104; initial_gzip=103002"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 106010,
            "unit": "bytes",
            "extra": "raw=330669; brotli=91472; initial_gzip=105835"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "ed86c440c5cab6ee294d4bade2debcd48a384d73",
          "message": "ci: Version Packages (#8891)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-11-08T10:47:39+01:00",
          "tree_id": "499f10b0e251578087e228f7d4b35f010224feee",
          "url": "https://github.com/TanStack/router/commit/ed86c440c5cab6ee294d4bade2debcd48a384d73"
        },
        "date": 1794131503023,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311028; brotli=86742; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 98981,
            "unit": "bytes",
            "extra": "raw=305438; brotli=85441; initial_gzip=98823"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99386,
            "unit": "bytes",
            "extra": "raw=306416; brotli=85697; initial_gzip=99227"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102355,
            "unit": "bytes",
            "extra": "raw=315311; brotli=88210; initial_gzip=102197"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "70bbd11025143665ab5a391ddb44cb3917e4d2e3",
          "message": "fix(start-plugin-core): restore the build of the Rsbuild virtual modules (#8907)\n\n#8889 wrote the Rsbuild dev manifest with the eager `paths.manifest`.\n#8868, merged after it, replaced `paths` with the lazy `pathsOf()`, which\nbuilds the virtual paths from the resolved root on first use. Neither PR\nsaw the other, so main fails to type-check with \"Cannot find name 'paths'\".\n\nRead the manifest path through `pathsOf()`, like every other use.\n`updateManifest` runs after a client compile, so the root is resolved by\nthen, and the path is the same one `manifestPath` returns for the RSC\nmanifest rebuild.\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-08T18:34:35+01:00",
          "tree_id": "ff6530f7efdb5df3115e548733f15933e20785c8",
          "url": "https://github.com/TanStack/router/commit/70bbd11025143665ab5a391ddb44cb3917e4d2e3"
        },
        "date": 1794159432579,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311028; brotli=86742; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 98981,
            "unit": "bytes",
            "extra": "raw=305438; brotli=85441; initial_gzip=98823"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99386,
            "unit": "bytes",
            "extra": "raw=306416; brotli=85697; initial_gzip=99227"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102355,
            "unit": "bytes",
            "extra": "raw=315311; brotli=88210; initial_gzip=102197"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "113b1a1f08e330ff8c7dca5a0d419772035050ba",
          "message": "chore(pnpm): upgrade to pnpm 12 (#8912)\n\n* chore(pnpm): upgrade to pnpm 12\n\n* ci: use native pnpm 12 bootstrap for compiler jobs\n\n* fix(benchmarks): invoke the Nx CLI directly\n\n* refactor(benchmarks): run Nx through pnpm exec",
          "timestamp": "2026-11-09T13:24:08+01:00",
          "tree_id": "49391601ed77c661dcc7019f5d458bbbcbeeb3eb",
          "url": "https://github.com/TanStack/router/commit/113b1a1f08e330ff8c7dca5a0d419772035050ba"
        },
        "date": 1794227178319,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86048,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75041; initial_gzip=85907"
          },
          {
            "name": "react-router.full",
            "value": 89678,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78231; initial_gzip=89538"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86129; initial_gzip=98970"
          },
          {
            "name": "react-start.query-integration",
            "value": 106710,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92658; initial_gzip=106568"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99831,
            "unit": "bytes",
            "extra": "raw=311028; brotli=86742; initial_gzip=98970"
          },
          {
            "name": "react-start.full",
            "value": 102249,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88633; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 98981,
            "unit": "bytes",
            "extra": "raw=305438; brotli=85441; initial_gzip=98823"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99386,
            "unit": "bytes",
            "extra": "raw=306416; brotli=85697; initial_gzip=99227"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102355,
            "unit": "bytes",
            "extra": "raw=315311; brotli=88210; initial_gzip=102197"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "ciaran.curley.11.11@gmail.com",
            "name": "Ciarán Curley",
            "username": "DogPawHat"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "e7358c36d8cde5275fc3c32cd5fd5bbf7ecc30f9",
          "message": "fix(react-start-rsc): bump RSC bundler deps for RSC (#8919)\n\nfix(react-start-rsc): bump RSC bundler deps for React Server Components advisories\n\nRaise @vitejs/plugin-rsc to ^0.5.39 (peer >=0.5.38) and\nreact-server-dom-rspack to ^0.1.1 (peer >=0.1.1) so both bundled React\nFlight runtimes include the fixes for GHSA-xqc2-xf4c-x3h3\n(CVE-2026-126187, unauthenticated RCE) and GHSA-h3gv-c5rc-p453 (server\nfunction DoS).\n\nBump the react/react-dom catalog to ~19.2.9. Stay on 19.2.x because\nReact 19.3 currently fails the rsc-deferred-hydration e2e suite.",
          "timestamp": "2026-11-12T09:33:28+01:00",
          "tree_id": "f262a74c9401ac053e2d6fa8496d614805a2d396",
          "url": "https://github.com/TanStack/router/commit/e7358c36d8cde5275fc3c32cd5fd5bbf7ecc30f9"
        },
        "date": 1794472535434,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86046,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75049; initial_gzip=85908"
          },
          {
            "name": "react-router.full",
            "value": 89677,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78239; initial_gzip=89539"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86031; initial_gzip=98969"
          },
          {
            "name": "react-start.query-integration",
            "value": 106707,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92617; initial_gzip=106567"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99834,
            "unit": "bytes",
            "extra": "raw=311028; brotli=86830; initial_gzip=98971"
          },
          {
            "name": "react-start.full",
            "value": 102248,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88719; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 98996,
            "unit": "bytes",
            "extra": "raw=305444; brotli=85425; initial_gzip=98835"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99397,
            "unit": "bytes",
            "extra": "raw=306422; brotli=85817; initial_gzip=99237"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102363,
            "unit": "bytes",
            "extra": "raw=315317; brotli=88171; initial_gzip=102202"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "0b6d4f3f6b42e704555d9ff0014ddbf8b44f8e09",
          "message": "perf(start-plugin-core): count imported modules once in the Rsbuild manifest pass (#8926)\n\nThe static-dependency pass behind the Rsbuild Start manifest runs after\nevery client compilation, dev updates included. It walked every\nconnection of every module of every chunk and read the imported module's\nchunks each time. Count an imported module once per chunk, from its\nfirst active connection, and read a module's chunks once per\ncompilation (memoized on the resolver created per compilation).\n\nThe manifest is unchanged.\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-13T14:28:55+01:00",
          "tree_id": "ef31632b19a8d0c0959a4eba32d5205f8305a6ff",
          "url": "https://github.com/TanStack/router/commit/0b6d4f3f6b42e704555d9ff0014ddbf8b44f8e09"
        },
        "date": 1794576676852,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86046,
            "unit": "bytes",
            "extra": "raw=267729; brotli=75049; initial_gzip=85908"
          },
          {
            "name": "react-router.full",
            "value": 89677,
            "unit": "bytes",
            "extra": "raw=279899; brotli=78239; initial_gzip=89539"
          },
          {
            "name": "solid-router.minimal",
            "value": 34131,
            "unit": "bytes",
            "extra": "raw=97503; brotli=30895; initial_gzip=34004"
          },
          {
            "name": "solid-router.full",
            "value": 39172,
            "unit": "bytes",
            "extra": "raw=112668; brotli=35317; initial_gzip=39044"
          },
          {
            "name": "vue-router.minimal",
            "value": 50603,
            "unit": "bytes",
            "extra": "raw=139733; brotli=45875; initial_gzip=50476"
          },
          {
            "name": "vue-router.full",
            "value": 56325,
            "unit": "bytes",
            "extra": "raw=158343; brotli=50891; initial_gzip=56198"
          },
          {
            "name": "react-start.minimal",
            "value": 99109,
            "unit": "bytes",
            "extra": "raw=309641; brotli=86031; initial_gzip=98969"
          },
          {
            "name": "react-start.query-integration",
            "value": 106707,
            "unit": "bytes",
            "extra": "raw=336860; brotli=92617; initial_gzip=106567"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99834,
            "unit": "bytes",
            "extra": "raw=311028; brotli=86830; initial_gzip=98971"
          },
          {
            "name": "react-start.full",
            "value": 102248,
            "unit": "bytes",
            "extra": "raw=319111; brotli=88719; initial_gzip=102108"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 98996,
            "unit": "bytes",
            "extra": "raw=305444; brotli=85425; initial_gzip=98835"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99397,
            "unit": "bytes",
            "extra": "raw=306422; brotli=85817; initial_gzip=99237"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102363,
            "unit": "bytes",
            "extra": "raw=315317; brotli=88171; initial_gzip=102202"
          },
          {
            "name": "solid-start.minimal",
            "value": 47268,
            "unit": "bytes",
            "extra": "raw=138294; brotli=42120; initial_gzip=47141"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50387,
            "unit": "bytes",
            "extra": "raw=145802; brotli=44953; initial_gzip=47202"
          },
          {
            "name": "solid-start.full",
            "value": 52405,
            "unit": "bytes",
            "extra": "raw=153612; brotli=46552; initial_gzip=52278"
          },
          {
            "name": "vue-start.minimal",
            "value": 66954,
            "unit": "bytes",
            "extra": "raw=190147; brotli=59850; initial_gzip=66825"
          },
          {
            "name": "vue-start.full",
            "value": 70768,
            "unit": "bytes",
            "extra": "raw=202293; brotli=63102; initial_gzip=70643"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "ciaran.curley.11.11@gmail.com",
            "name": "Ciarán Curley",
            "username": "DogPawHat"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "11b3bcb36dbadbb46a8943f15abb0a0b80dd78d9",
          "message": "chore(deps): update vite to 8.3.8 for GHSA-p4f5-76q4-ffq7 (#8955)\n\n- bump the workspace catalog 'vite' from '^8.3.4' to '^8.3.8'; the 'vite: catalog:'\n  override routes every workspace and transitive 'vite' through it, so the lockfile\n  now resolves only 'vite@8.3.8'\n- 'vite@8.3.8' pulls in 'rolldown@1.2.19', which carries the fix for the\n  '__vite-browser-external' / '__vite-optional-peer-dep' injection\n- the lockfile refresh also moves 'router-plugin's dev 'vite-plugin-solid' from\n  2.11.11 to 2.11.16 within its existing range\n\nNo changeset: published packages only declare 'vite' as a peer dependency.",
          "timestamp": "2026-11-18T23:47:54Z",
          "tree_id": "29f5880f3134e4ed9483e0fbb3c33fa69b932b31",
          "url": "https://github.com/TanStack/router/commit/11b3bcb36dbadbb46a8943f15abb0a0b80dd78d9"
        },
        "date": 1795045794591,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86065,
            "unit": "bytes",
            "extra": "raw=267805; brotli=75054; initial_gzip=85925"
          },
          {
            "name": "react-router.full",
            "value": 89702,
            "unit": "bytes",
            "extra": "raw=279988; brotli=78281; initial_gzip=89563"
          },
          {
            "name": "solid-router.minimal",
            "value": 34181,
            "unit": "bytes",
            "extra": "raw=97578; brotli=30918; initial_gzip=34054"
          },
          {
            "name": "solid-router.full",
            "value": 39191,
            "unit": "bytes",
            "extra": "raw=112740; brotli=35392; initial_gzip=39064"
          },
          {
            "name": "vue-router.minimal",
            "value": 50656,
            "unit": "bytes",
            "extra": "raw=139776; brotli=45864; initial_gzip=50529"
          },
          {
            "name": "vue-router.full",
            "value": 56379,
            "unit": "bytes",
            "extra": "raw=158387; brotli=50871; initial_gzip=56254"
          },
          {
            "name": "react-start.minimal",
            "value": 99119,
            "unit": "bytes",
            "extra": "raw=309703; brotli=86171; initial_gzip=98979"
          },
          {
            "name": "react-start.query-integration",
            "value": 106720,
            "unit": "bytes",
            "extra": "raw=336925; brotli=92648; initial_gzip=106580"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99862,
            "unit": "bytes",
            "extra": "raw=311090; brotli=86853; initial_gzip=99000"
          },
          {
            "name": "react-start.full",
            "value": 102260,
            "unit": "bytes",
            "extra": "raw=319192; brotli=88777; initial_gzip=102121"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 99001,
            "unit": "bytes",
            "extra": "raw=305450; brotli=85440; initial_gzip=98839"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99402,
            "unit": "bytes",
            "extra": "raw=306428; brotli=85823; initial_gzip=99241"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102369,
            "unit": "bytes",
            "extra": "raw=315323; brotli=88118; initial_gzip=102207"
          },
          {
            "name": "solid-start.minimal",
            "value": 47340,
            "unit": "bytes",
            "extra": "raw=138363; brotli=42181; initial_gzip=47211"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50439,
            "unit": "bytes",
            "extra": "raw=145859; brotli=44999; initial_gzip=47267"
          },
          {
            "name": "solid-start.full",
            "value": 52470,
            "unit": "bytes",
            "extra": "raw=153685; brotli=46504; initial_gzip=52340"
          },
          {
            "name": "vue-start.minimal",
            "value": 67001,
            "unit": "bytes",
            "extra": "raw=190191; brotli=59776; initial_gzip=66872"
          },
          {
            "name": "vue-start.full",
            "value": 70830,
            "unit": "bytes",
            "extra": "raw=202341; brotli=63141; initial_gzip=70703"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "bb11d90332edca7d897174546769622826431ee3",
          "message": "feat(router-devtools): add a trustedTypesPolicy option (#8959)\n\n* test(react-start): render the router devtools under Trusted Types\n\nAdd an e2e app that serves `require-trusted-types-for 'script'` and renders\nthe router devtools. It fails for now: Solid's template() assigns a string\nto innerHTML, which the page blocks.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* feat(router-devtools): add a trustedTypesPolicy option\n\nPass the policy to Solid's setTrustedTypesPolicy before rendering, so the\ndevtools' templates assign TrustedHTML. The React, Solid and Vue devtools\nforward it, and the Trusted Types e2e app now passes one.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-19T10:16:23+01:00",
          "tree_id": "f7d605a2c1ea09512bcfa6b4a3ba5488a5b265f7",
          "url": "https://github.com/TanStack/router/commit/bb11d90332edca7d897174546769622826431ee3"
        },
        "date": 1795079944116,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86065,
            "unit": "bytes",
            "extra": "raw=267805; brotli=75054; initial_gzip=85925"
          },
          {
            "name": "react-router.full",
            "value": 89702,
            "unit": "bytes",
            "extra": "raw=279988; brotli=78281; initial_gzip=89563"
          },
          {
            "name": "solid-router.minimal",
            "value": 34181,
            "unit": "bytes",
            "extra": "raw=97578; brotli=30918; initial_gzip=34054"
          },
          {
            "name": "solid-router.full",
            "value": 39191,
            "unit": "bytes",
            "extra": "raw=112740; brotli=35392; initial_gzip=39064"
          },
          {
            "name": "vue-router.minimal",
            "value": 50656,
            "unit": "bytes",
            "extra": "raw=139776; brotli=45864; initial_gzip=50529"
          },
          {
            "name": "vue-router.full",
            "value": 56379,
            "unit": "bytes",
            "extra": "raw=158387; brotli=50871; initial_gzip=56254"
          },
          {
            "name": "react-start.minimal",
            "value": 99119,
            "unit": "bytes",
            "extra": "raw=309703; brotli=86171; initial_gzip=98979"
          },
          {
            "name": "react-start.query-integration",
            "value": 106720,
            "unit": "bytes",
            "extra": "raw=336925; brotli=92648; initial_gzip=106580"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99862,
            "unit": "bytes",
            "extra": "raw=311090; brotli=86853; initial_gzip=99000"
          },
          {
            "name": "react-start.full",
            "value": 102260,
            "unit": "bytes",
            "extra": "raw=319192; brotli=88777; initial_gzip=102121"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 99001,
            "unit": "bytes",
            "extra": "raw=305450; brotli=85440; initial_gzip=98839"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99402,
            "unit": "bytes",
            "extra": "raw=306428; brotli=85823; initial_gzip=99241"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102369,
            "unit": "bytes",
            "extra": "raw=315323; brotli=88118; initial_gzip=102207"
          },
          {
            "name": "solid-start.minimal",
            "value": 47340,
            "unit": "bytes",
            "extra": "raw=138363; brotli=42181; initial_gzip=47211"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50439,
            "unit": "bytes",
            "extra": "raw=145859; brotli=44999; initial_gzip=47267"
          },
          {
            "name": "solid-start.full",
            "value": 52470,
            "unit": "bytes",
            "extra": "raw=153685; brotli=46504; initial_gzip=52340"
          },
          {
            "name": "vue-start.minimal",
            "value": 67001,
            "unit": "bytes",
            "extra": "raw=190191; brotli=59776; initial_gzip=66872"
          },
          {
            "name": "vue-start.full",
            "value": 70830,
            "unit": "bytes",
            "extra": "raw=202341; brotli=63141; initial_gzip=70703"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "ce46b21b901fefbfe629180820860a0116f10c9c",
          "message": "ci: Version Packages (#8894)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-11-19T11:21:17+01:00",
          "tree_id": "c22d0769414217bb29752d2ee12fc72d412a2e51",
          "url": "https://github.com/TanStack/router/commit/ce46b21b901fefbfe629180820860a0116f10c9c"
        },
        "date": 1795083829937,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86065,
            "unit": "bytes",
            "extra": "raw=267805; brotli=75054; initial_gzip=85925"
          },
          {
            "name": "react-router.full",
            "value": 89702,
            "unit": "bytes",
            "extra": "raw=279988; brotli=78281; initial_gzip=89563"
          },
          {
            "name": "solid-router.minimal",
            "value": 34181,
            "unit": "bytes",
            "extra": "raw=97578; brotli=30918; initial_gzip=34054"
          },
          {
            "name": "solid-router.full",
            "value": 39191,
            "unit": "bytes",
            "extra": "raw=112740; brotli=35392; initial_gzip=39064"
          },
          {
            "name": "vue-router.minimal",
            "value": 50656,
            "unit": "bytes",
            "extra": "raw=139776; brotli=45864; initial_gzip=50529"
          },
          {
            "name": "vue-router.full",
            "value": 56379,
            "unit": "bytes",
            "extra": "raw=158387; brotli=50871; initial_gzip=56254"
          },
          {
            "name": "react-start.minimal",
            "value": 99119,
            "unit": "bytes",
            "extra": "raw=309703; brotli=86171; initial_gzip=98979"
          },
          {
            "name": "react-start.query-integration",
            "value": 106720,
            "unit": "bytes",
            "extra": "raw=336925; brotli=92648; initial_gzip=106580"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99862,
            "unit": "bytes",
            "extra": "raw=311090; brotli=86853; initial_gzip=99000"
          },
          {
            "name": "react-start.full",
            "value": 102260,
            "unit": "bytes",
            "extra": "raw=319192; brotli=88777; initial_gzip=102121"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 99001,
            "unit": "bytes",
            "extra": "raw=305450; brotli=85440; initial_gzip=98839"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99402,
            "unit": "bytes",
            "extra": "raw=306428; brotli=85823; initial_gzip=99241"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102369,
            "unit": "bytes",
            "extra": "raw=315323; brotli=88118; initial_gzip=102207"
          },
          {
            "name": "solid-start.minimal",
            "value": 47340,
            "unit": "bytes",
            "extra": "raw=138363; brotli=42181; initial_gzip=47211"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50439,
            "unit": "bytes",
            "extra": "raw=145859; brotli=44999; initial_gzip=47267"
          },
          {
            "name": "solid-start.full",
            "value": 52470,
            "unit": "bytes",
            "extra": "raw=153685; brotli=46504; initial_gzip=52340"
          },
          {
            "name": "vue-start.minimal",
            "value": 67001,
            "unit": "bytes",
            "extra": "raw=190191; brotli=59776; initial_gzip=66872"
          },
          {
            "name": "vue-start.full",
            "value": 70830,
            "unit": "bytes",
            "extra": "raw=202341; brotli=63141; initial_gzip=70703"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "10b22c276ea785fcc9cc051011a4a1541ec2d0b4",
          "message": "test(benchmarks): add link-mount client-nav scenario (#8999)\n\n* test(benchmarks): add link-mount client-nav scenario\n\nMeasures mounting and unmounting 300 Links without navigating, in React,\nSolid and Vue, with the default preload setting and with 'intent'.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* test(benchmarks): register link-mount React toggle in a layout effect\n\nuseSyncExternalStore subscribes in a passive effect, which can still be\npending when the first warm-up step runs. Under the CodSpeed instrument's\nV8 flags it was, so flushSync rendered nothing and the step saw 0 Links.\nA layout effect runs in the same commit as the ready marker.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* test(benchmarks): run one link-mount lap per iteration\n\nCodSpeed simulation runs setup, the warm-up lap and one iteration 8 times\nwithin a single test timeout. Vue's link-mount took 33 s of the 60 s budget\nwith two laps per iteration; one lap matches link-churn.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n---------\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-11-27T14:47:54+01:00",
          "tree_id": "ef026aa0b72eccd2f2046c96b4163047002e2eae",
          "url": "https://github.com/TanStack/router/commit/10b22c276ea785fcc9cc051011a4a1541ec2d0b4"
        },
        "date": 1795787430928,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86065,
            "unit": "bytes",
            "extra": "raw=267805; brotli=75054; initial_gzip=85925"
          },
          {
            "name": "react-router.full",
            "value": 89702,
            "unit": "bytes",
            "extra": "raw=279988; brotli=78281; initial_gzip=89563"
          },
          {
            "name": "solid-router.minimal",
            "value": 34181,
            "unit": "bytes",
            "extra": "raw=97578; brotli=30918; initial_gzip=34054"
          },
          {
            "name": "solid-router.full",
            "value": 39191,
            "unit": "bytes",
            "extra": "raw=112740; brotli=35392; initial_gzip=39064"
          },
          {
            "name": "vue-router.minimal",
            "value": 50656,
            "unit": "bytes",
            "extra": "raw=139776; brotli=45864; initial_gzip=50529"
          },
          {
            "name": "vue-router.full",
            "value": 56379,
            "unit": "bytes",
            "extra": "raw=158387; brotli=50871; initial_gzip=56254"
          },
          {
            "name": "react-start.minimal",
            "value": 99119,
            "unit": "bytes",
            "extra": "raw=309703; brotli=86171; initial_gzip=98979"
          },
          {
            "name": "react-start.query-integration",
            "value": 106720,
            "unit": "bytes",
            "extra": "raw=336925; brotli=92648; initial_gzip=106580"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99862,
            "unit": "bytes",
            "extra": "raw=311090; brotli=86853; initial_gzip=99000"
          },
          {
            "name": "react-start.full",
            "value": 102260,
            "unit": "bytes",
            "extra": "raw=319192; brotli=88777; initial_gzip=102121"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 99001,
            "unit": "bytes",
            "extra": "raw=305450; brotli=85440; initial_gzip=98839"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99402,
            "unit": "bytes",
            "extra": "raw=306428; brotli=85823; initial_gzip=99241"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102369,
            "unit": "bytes",
            "extra": "raw=315323; brotli=88118; initial_gzip=102207"
          },
          {
            "name": "solid-start.minimal",
            "value": 47340,
            "unit": "bytes",
            "extra": "raw=138363; brotli=42181; initial_gzip=47211"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50439,
            "unit": "bytes",
            "extra": "raw=145859; brotli=44999; initial_gzip=47267"
          },
          {
            "name": "solid-start.full",
            "value": 52470,
            "unit": "bytes",
            "extra": "raw=153685; brotli=46504; initial_gzip=52340"
          },
          {
            "name": "vue-start.minimal",
            "value": 67001,
            "unit": "bytes",
            "extra": "raw=190191; brotli=59776; initial_gzip=66872"
          },
          {
            "name": "vue-start.full",
            "value": 70830,
            "unit": "bytes",
            "extra": "raw=202341; brotli=63141; initial_gzip=70703"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "611b364f8ddaa42da11f3506c14c5e2521810ba9",
          "message": "feat(start): run Start's Vite plugin in Vitest test runs (#8965)\n\n* feat(start): run Start's Vite plugin in Vitest test runs\n\nWith `tanstackStart()` in a config that Vitest loads, test files are\ncompiled as the app's code is: for the client in browser mode, jsdom and\nhappy-dom, for the server in Node. A test run sets up no dev server,\npreview server or build.\n\n- A test run is the `serve` command in mode `test` with `VITEST` set. The\n  plugins that serve or build the app are left out.\n- A project needs no router entry and no routes. A configured router entry\n  still has to exist. Without one, a placeholder answers the import of the\n  router entry, so that Start's server code loads in a server test.\n- The route tree is generated once, when Vitest starts, and only for a\n  project with a router entry and a root route. Route files are never\n  written: `Generator` takes `writeRouteFiles: false`, and an outdated or\n  empty route file gets a warning. `tanstackRouterGenerator` and\n  `tanStackRouterCodeSplitter` take options for a plugin that embeds them.\n- A route module that the generator does not know still loses `server`,\n  `ssr` and `headers` in client code.\n- Vitest 5.1.1 or later: earlier versions' translation of the wildcards in\n  `resolve.noExternal` misses Start's package names with a dash.\n- A browser test run pre-bundles Router Core's browser dependencies up\n  front; Vite found them late and reloaded the page.\n- `@tanstack/react-start` pre-bundles `@tanstack/react-store` by a path that\n  also resolves from a project that depends on Start only.\n- `scripts/e2e/run-as-installed.mjs` runs an e2e project from a\n  `pnpm deploy` copy, where `@tanstack/*` are installed as in a user's\n  project. `postcss` resolves to one version, so that `deploy` works.\n- `e2e/react-start/vitest-library` (Start only) and `vitest-app` run in\n  browser mode, jsdom and Node, with an empty and a warm Vitest cache and\n  as installed. They include module mocks of server functions.\n- Docs: a Testing guide for React Start, marked experimental.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* chore(start): declare Vitest 5.1.1 as an optional peer\n\nTest runs need Vitest 5.1.1 or later. `@tanstack/start-plugin-core`,\n`@tanstack/react-start`, `@tanstack/solid-start` and `@tanstack/vue-start`\ndeclare it as an optional peer dependency next to `vite`, so a project with\nan older Vitest gets a peer warning at install.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* fix(router-plugin): apply the watch host option to new files under webpack and rspack\n\nThe chokidar `add` listeners of the webpack and rspack plugins called the\ngenerator without the check that `watchChange` had. The check now sits in\nthe generator call for file events, so it covers all three.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* docs(e2e): drop the installed type-check claim\n\nThe Vitest projects type-check in the workspace here.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n\n* chore(start): drop the Vitest optional peer\n\nAn optional peer is enforced when the package is installed, so a project\nwith an older Vitest that never uses Start in its tests would have been\nasked to upgrade.\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>\n\n* chore(e2e): take @vitest/browser-playwright from the catalog\n\nIt was pinned to 5.1.1 next to a `vitest` from the catalog, so the two\nwould have drifted apart on the next Vitest bump.\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>\n\n* fix(vue-start): pre-bundle the store by a path that resolves from a project with Start only\n\n`@tanstack/vue-router > @tanstack/vue-store` only resolves from a project\nthat depends on the router. Vite warned, found the store late and reloaded\nthe page. The integration harness takes the framework of the app for the\nregression test.\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>\n\n* fix(e2e): quote arguments with a space for the Windows shell in run-as-installed\n\nNode joins the arguments of a shell command without quoting them, so a\ntemporary directory with a space in its path broke `pnpm deploy`.\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>\n\n* fix(start-plugin-core): keep the client route tree out of Vitest's module cache\n\nIn client code Start serves a route tree without the routes that only the\nserver uses, built from all route files. Vitest keys a cached module by its\nown file, and the generated route tree lists every route: when a route got\nits first client option, jsdom and happy-dom tests kept the route tree of\nan earlier run without that route, until the cache was cleared.\n\nThe plugin's `configureVitest` hook now excludes the module from the cache.\nThe integration test runs the Vitest CLI twice on a temporary app.\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>\n\n* refactor(start): run the Vitest e2e projects only as installed and drop the Router Core pre-bundle list\n\nThe list of Router Core's dependencies in the test-run config only served\nthe run of `vitest-app` inside this repository, where Start's packages are\nlinks and Vite finds what they import late. In an installed project Vite\npre-bundles nothing late, with or without the list.\n\nBoth projects now run their tests only in the installed copy, twice: with\nan empty Vitest cache and from the warm cache.\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>\n\n* docs(e2e): explain how to run the vitest-app tests and why a first run in place fails\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>\n\n* refactor(start): simplify the test-run support\n\n- One entry plan: a test run makes the router entry optional through an\n  option, and an absent entry is an empty string everywhere.\n- `excludeFromTestRuns` only wraps the dev server plugins. The post-build,\n  preview and dev client entry plugins have no hook a test run calls.\n- The client route tree plugin tests a module id in one place.\n- An unknown route module that names no route option to delete is not parsed.\n- The integration harness takes options instead of positional arguments.\n- `run-as-installed.mjs` runs a script of the project.\n- Removed: tests of the generator's host options under webpack and rspack,\n  which no entry point can pass them to, and the Vitest cache path of the\n  e2e projects, which is the default in the installed copy.\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>\n\n* refactor(start): one host options function for the route generator, no root route lookup\n\nThe plugin that embeds the route generator passes one function that gets the\ngenerator's config and returns `enabled`, `watch` and `writeRouteFiles`,\ninstead of three callbacks.\n\nIn a test run Start generates a route tree for a project with a router entry\nand a routes directory (or a virtual route config). It no longer looks for\nthe root route file itself, which repeated a part of the generator's rules.\nA project with a routes directory and no root route now gets the generator's\nerror, as in the dev server.\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>\n\n* refactor(router-plugin): make deleting nodes in unknown routes an internal code splitting option\n\n`deleteNodesInUnknownRoutes` is a field of `codeSplittingOptions` marked\n`@internal`, which `stripInternal` leaves out of the published types. The\ncode splitter no longer takes host options as a fourth argument, and\n`tanStackRouterCodeSplitter` has its two arguments again. Start sets the\nfield with a type assertion, since it compiles against the published types.\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>\n\n* fix(start-plugin-core): serve the dev server in the test mode\n\nThe dev server plugin installed no middleware when Vite's mode was `test`,\nso `vite dev --mode test` answered \"404 Cannot GET /\". The check kept\nStart's dev middleware out of a Vitest server. A Vitest run now leaves the\ndev server plugins out as a whole, so the check only broke the dev server.\n\nSame change as #8654, #5181 and #4642.\n\nFixes #4620\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-28T19:50:12+01:00",
          "tree_id": "a8496a535e04aeacdfba09c496dadaf2614cf2ce",
          "url": "https://github.com/TanStack/router/commit/611b364f8ddaa42da11f3506c14c5e2521810ba9"
        },
        "date": 1795891948905,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86065,
            "unit": "bytes",
            "extra": "raw=267805; brotli=75054; initial_gzip=85925"
          },
          {
            "name": "react-router.full",
            "value": 89702,
            "unit": "bytes",
            "extra": "raw=279988; brotli=78281; initial_gzip=89563"
          },
          {
            "name": "solid-router.minimal",
            "value": 34181,
            "unit": "bytes",
            "extra": "raw=97578; brotli=30918; initial_gzip=34054"
          },
          {
            "name": "solid-router.full",
            "value": 39191,
            "unit": "bytes",
            "extra": "raw=112740; brotli=35392; initial_gzip=39064"
          },
          {
            "name": "vue-router.minimal",
            "value": 50656,
            "unit": "bytes",
            "extra": "raw=139776; brotli=45864; initial_gzip=50529"
          },
          {
            "name": "vue-router.full",
            "value": 56379,
            "unit": "bytes",
            "extra": "raw=158387; brotli=50871; initial_gzip=56254"
          },
          {
            "name": "react-start.minimal",
            "value": 99119,
            "unit": "bytes",
            "extra": "raw=309703; brotli=86171; initial_gzip=98979"
          },
          {
            "name": "react-start.query-integration",
            "value": 106720,
            "unit": "bytes",
            "extra": "raw=336925; brotli=92648; initial_gzip=106580"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99862,
            "unit": "bytes",
            "extra": "raw=311090; brotli=86853; initial_gzip=99000"
          },
          {
            "name": "react-start.full",
            "value": 102260,
            "unit": "bytes",
            "extra": "raw=319192; brotli=88777; initial_gzip=102121"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 99001,
            "unit": "bytes",
            "extra": "raw=305450; brotli=85440; initial_gzip=98839"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99402,
            "unit": "bytes",
            "extra": "raw=306428; brotli=85823; initial_gzip=99241"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102369,
            "unit": "bytes",
            "extra": "raw=315323; brotli=88118; initial_gzip=102207"
          },
          {
            "name": "solid-start.minimal",
            "value": 47340,
            "unit": "bytes",
            "extra": "raw=138363; brotli=42181; initial_gzip=47211"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50439,
            "unit": "bytes",
            "extra": "raw=145859; brotli=44999; initial_gzip=47267"
          },
          {
            "name": "solid-start.full",
            "value": 52470,
            "unit": "bytes",
            "extra": "raw=153685; brotli=46504; initial_gzip=52340"
          },
          {
            "name": "vue-start.minimal",
            "value": 67001,
            "unit": "bytes",
            "extra": "raw=190191; brotli=59776; initial_gzip=66872"
          },
          {
            "name": "vue-start.full",
            "value": 70830,
            "unit": "bytes",
            "extra": "raw=202341; brotli=63141; initial_gzip=70703"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "54dfe7ff714de9ee434491d1a38d4b7625a1a5d6",
          "message": "ci: Version Packages (#9027)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-11-28T20:20:51+01:00",
          "tree_id": "dc39d072bc78b20d374c8042b55c7cda01037402",
          "url": "https://github.com/TanStack/router/commit/54dfe7ff714de9ee434491d1a38d4b7625a1a5d6"
        },
        "date": 1795893788403,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86065,
            "unit": "bytes",
            "extra": "raw=267805; brotli=75054; initial_gzip=85925"
          },
          {
            "name": "react-router.full",
            "value": 89702,
            "unit": "bytes",
            "extra": "raw=279988; brotli=78281; initial_gzip=89563"
          },
          {
            "name": "solid-router.minimal",
            "value": 34181,
            "unit": "bytes",
            "extra": "raw=97578; brotli=30918; initial_gzip=34054"
          },
          {
            "name": "solid-router.full",
            "value": 39191,
            "unit": "bytes",
            "extra": "raw=112740; brotli=35392; initial_gzip=39064"
          },
          {
            "name": "vue-router.minimal",
            "value": 50656,
            "unit": "bytes",
            "extra": "raw=139776; brotli=45864; initial_gzip=50529"
          },
          {
            "name": "vue-router.full",
            "value": 56379,
            "unit": "bytes",
            "extra": "raw=158387; brotli=50871; initial_gzip=56254"
          },
          {
            "name": "react-start.minimal",
            "value": 99119,
            "unit": "bytes",
            "extra": "raw=309703; brotli=86171; initial_gzip=98979"
          },
          {
            "name": "react-start.query-integration",
            "value": 106720,
            "unit": "bytes",
            "extra": "raw=336925; brotli=92648; initial_gzip=106580"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99862,
            "unit": "bytes",
            "extra": "raw=311090; brotli=86853; initial_gzip=99000"
          },
          {
            "name": "react-start.full",
            "value": 102260,
            "unit": "bytes",
            "extra": "raw=319192; brotli=88777; initial_gzip=102121"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 99001,
            "unit": "bytes",
            "extra": "raw=305450; brotli=85440; initial_gzip=98839"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99402,
            "unit": "bytes",
            "extra": "raw=306428; brotli=85823; initial_gzip=99241"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102369,
            "unit": "bytes",
            "extra": "raw=315323; brotli=88118; initial_gzip=102207"
          },
          {
            "name": "solid-start.minimal",
            "value": 47340,
            "unit": "bytes",
            "extra": "raw=138363; brotli=42181; initial_gzip=47211"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50439,
            "unit": "bytes",
            "extra": "raw=145859; brotli=44999; initial_gzip=47267"
          },
          {
            "name": "solid-start.full",
            "value": 52470,
            "unit": "bytes",
            "extra": "raw=153685; brotli=46504; initial_gzip=52340"
          },
          {
            "name": "vue-start.minimal",
            "value": 67001,
            "unit": "bytes",
            "extra": "raw=190191; brotli=59776; initial_gzip=66872"
          },
          {
            "name": "vue-start.full",
            "value": 70830,
            "unit": "bytes",
            "extra": "raw=202341; brotli=63141; initial_gzip=70703"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "75fe8bb8a62f0096ac933e1ed99523f780a0fadb",
          "message": "test(benchmarks): bump jsdom to 31.0.1 (#9015)\n\nBumps jsdom in client-nav, memory-client, memory-server and ssr.\njsdom 31 replaces its CSS dependency stack with an integrated\nimplementation, cutting per-file jsdom environment setup.\n\njsdom 31 queues DOMContentLoaded and load as separate tasks, so the\nhydration setup now waits for the window load event instead of a\nsingle turn before opening the measure.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-11-29T00:31:27+01:00",
          "tree_id": "de09a3fa78072b7089b90a1eab2c3cdfd468a528",
          "url": "https://github.com/TanStack/router/commit/75fe8bb8a62f0096ac933e1ed99523f780a0fadb"
        },
        "date": 1795908869814,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86065,
            "unit": "bytes",
            "extra": "raw=267805; brotli=75054; initial_gzip=85925"
          },
          {
            "name": "react-router.full",
            "value": 89702,
            "unit": "bytes",
            "extra": "raw=279988; brotli=78281; initial_gzip=89563"
          },
          {
            "name": "solid-router.minimal",
            "value": 34181,
            "unit": "bytes",
            "extra": "raw=97578; brotli=30918; initial_gzip=34054"
          },
          {
            "name": "solid-router.full",
            "value": 39191,
            "unit": "bytes",
            "extra": "raw=112740; brotli=35392; initial_gzip=39064"
          },
          {
            "name": "vue-router.minimal",
            "value": 50656,
            "unit": "bytes",
            "extra": "raw=139776; brotli=45864; initial_gzip=50529"
          },
          {
            "name": "vue-router.full",
            "value": 56379,
            "unit": "bytes",
            "extra": "raw=158387; brotli=50871; initial_gzip=56254"
          },
          {
            "name": "react-start.minimal",
            "value": 99119,
            "unit": "bytes",
            "extra": "raw=309703; brotli=86171; initial_gzip=98979"
          },
          {
            "name": "react-start.query-integration",
            "value": 106720,
            "unit": "bytes",
            "extra": "raw=336925; brotli=92648; initial_gzip=106580"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99862,
            "unit": "bytes",
            "extra": "raw=311090; brotli=86853; initial_gzip=99000"
          },
          {
            "name": "react-start.full",
            "value": 102260,
            "unit": "bytes",
            "extra": "raw=319192; brotli=88777; initial_gzip=102121"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 99001,
            "unit": "bytes",
            "extra": "raw=305450; brotli=85440; initial_gzip=98839"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99402,
            "unit": "bytes",
            "extra": "raw=306428; brotli=85823; initial_gzip=99241"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102369,
            "unit": "bytes",
            "extra": "raw=315323; brotli=88118; initial_gzip=102207"
          },
          {
            "name": "solid-start.minimal",
            "value": 47340,
            "unit": "bytes",
            "extra": "raw=138363; brotli=42181; initial_gzip=47211"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50439,
            "unit": "bytes",
            "extra": "raw=145859; brotli=44999; initial_gzip=47267"
          },
          {
            "name": "solid-start.full",
            "value": 52470,
            "unit": "bytes",
            "extra": "raw=153685; brotli=46504; initial_gzip=52340"
          },
          {
            "name": "vue-start.minimal",
            "value": 67001,
            "unit": "bytes",
            "extra": "raw=190191; brotli=59776; initial_gzip=66872"
          },
          {
            "name": "vue-start.full",
            "value": 70830,
            "unit": "bytes",
            "extra": "raw=202341; brotli=63141; initial_gzip=70703"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "982e6263335f362d53d21d86116553e9b22c0589",
          "message": "fix(router-devtools): lay out the embedded panel in a fixed-height container (#9028)\n\n* fix(router-devtools): lay out the embedded panel in a fixed-height container\n\n- Fill a sized container: the panel gets a zero-specificity `height: 100%`\n  and the React, Solid and Vue panel wrappers use `display: contents`, so\n  each column scrolls on its own.\n- Wrap long match IDs (e.g. cached matches with large loaderDeps) instead of\n  painting them under the age column, and keep the age column from shrinking.\n- Wrap the Match Details ID instead of overflowing the column.\n- Only render the close tab when the floating devtools provide a drag handle.\n- Style the search params copy button.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* fix(router-devtools): label the logo close control and fit narrow stacked sections\n\n- The logo is now the embedded panel's only close control, so drop\n  `aria-hidden` and give it an accessible name.\n- At widths of 700px or less, the stacked sections share a sized panel's\n  height instead of overflowing it. Wider layouts are unchanged.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n---------\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-11-29T01:05:17+01:00",
          "tree_id": "182014e97b0f9ebe19936740cc5533baf39b0b56",
          "url": "https://github.com/TanStack/router/commit/982e6263335f362d53d21d86116553e9b22c0589"
        },
        "date": 1795910839442,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86065,
            "unit": "bytes",
            "extra": "raw=267805; brotli=75054; initial_gzip=85925"
          },
          {
            "name": "react-router.full",
            "value": 89702,
            "unit": "bytes",
            "extra": "raw=279988; brotli=78281; initial_gzip=89563"
          },
          {
            "name": "solid-router.minimal",
            "value": 34181,
            "unit": "bytes",
            "extra": "raw=97578; brotli=30918; initial_gzip=34054"
          },
          {
            "name": "solid-router.full",
            "value": 39191,
            "unit": "bytes",
            "extra": "raw=112740; brotli=35392; initial_gzip=39064"
          },
          {
            "name": "vue-router.minimal",
            "value": 50656,
            "unit": "bytes",
            "extra": "raw=139776; brotli=45864; initial_gzip=50529"
          },
          {
            "name": "vue-router.full",
            "value": 56379,
            "unit": "bytes",
            "extra": "raw=158387; brotli=50871; initial_gzip=56254"
          },
          {
            "name": "react-start.minimal",
            "value": 99119,
            "unit": "bytes",
            "extra": "raw=309703; brotli=86171; initial_gzip=98979"
          },
          {
            "name": "react-start.query-integration",
            "value": 106720,
            "unit": "bytes",
            "extra": "raw=336925; brotli=92648; initial_gzip=106580"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99862,
            "unit": "bytes",
            "extra": "raw=311090; brotli=86853; initial_gzip=99000"
          },
          {
            "name": "react-start.full",
            "value": 102260,
            "unit": "bytes",
            "extra": "raw=319192; brotli=88777; initial_gzip=102121"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 99001,
            "unit": "bytes",
            "extra": "raw=305450; brotli=85440; initial_gzip=98839"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99402,
            "unit": "bytes",
            "extra": "raw=306428; brotli=85823; initial_gzip=99241"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102369,
            "unit": "bytes",
            "extra": "raw=315323; brotli=88118; initial_gzip=102207"
          },
          {
            "name": "solid-start.minimal",
            "value": 47340,
            "unit": "bytes",
            "extra": "raw=138363; brotli=42181; initial_gzip=47211"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50439,
            "unit": "bytes",
            "extra": "raw=145859; brotli=44999; initial_gzip=47267"
          },
          {
            "name": "solid-start.full",
            "value": 52470,
            "unit": "bytes",
            "extra": "raw=153685; brotli=46504; initial_gzip=52340"
          },
          {
            "name": "vue-start.minimal",
            "value": 67001,
            "unit": "bytes",
            "extra": "raw=190191; brotli=59776; initial_gzip=66872"
          },
          {
            "name": "vue-start.full",
            "value": 70830,
            "unit": "bytes",
            "extra": "raw=202341; brotli=63141; initial_gzip=70703"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "98948357+hai-x@users.noreply.github.com",
            "name": "hai-x",
            "username": "hai-x"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "75f1d84f17c92f275cc7c16e9a4c004e1229edc6",
          "message": "fix(react-router): guard React.use lookup with an `in` check (#9011)\n\nfix(react-router): guard optional React.use lookup with an in check",
          "timestamp": "2026-11-29T11:14:47+01:00",
          "tree_id": "90c86e23c5eaf55d5588513f6deba61197642ad9",
          "url": "https://github.com/TanStack/router/commit/75f1d84f17c92f275cc7c16e9a4c004e1229edc6"
        },
        "date": 1795947443005,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86071,
            "unit": "bytes",
            "extra": "raw=267822; brotli=75067; initial_gzip=85932"
          },
          {
            "name": "react-router.full",
            "value": 89711,
            "unit": "bytes",
            "extra": "raw=280005; brotli=78225; initial_gzip=89571"
          },
          {
            "name": "solid-router.minimal",
            "value": 34181,
            "unit": "bytes",
            "extra": "raw=97578; brotli=30918; initial_gzip=34054"
          },
          {
            "name": "solid-router.full",
            "value": 39191,
            "unit": "bytes",
            "extra": "raw=112740; brotli=35392; initial_gzip=39064"
          },
          {
            "name": "vue-router.minimal",
            "value": 50656,
            "unit": "bytes",
            "extra": "raw=139776; brotli=45864; initial_gzip=50529"
          },
          {
            "name": "vue-router.full",
            "value": 56379,
            "unit": "bytes",
            "extra": "raw=158387; brotli=50871; initial_gzip=56254"
          },
          {
            "name": "react-start.minimal",
            "value": 99125,
            "unit": "bytes",
            "extra": "raw=309720; brotli=86181; initial_gzip=98986"
          },
          {
            "name": "react-start.query-integration",
            "value": 106732,
            "unit": "bytes",
            "extra": "raw=336942; brotli=92691; initial_gzip=106590"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99870,
            "unit": "bytes",
            "extra": "raw=311107; brotli=86865; initial_gzip=99008"
          },
          {
            "name": "react-start.full",
            "value": 102272,
            "unit": "bytes",
            "extra": "raw=319209; brotli=88853; initial_gzip=102131"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 99001,
            "unit": "bytes",
            "extra": "raw=305450; brotli=85440; initial_gzip=98839"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99402,
            "unit": "bytes",
            "extra": "raw=306428; brotli=85823; initial_gzip=99241"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102369,
            "unit": "bytes",
            "extra": "raw=315323; brotli=88118; initial_gzip=102207"
          },
          {
            "name": "solid-start.minimal",
            "value": 47340,
            "unit": "bytes",
            "extra": "raw=138363; brotli=42181; initial_gzip=47211"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50439,
            "unit": "bytes",
            "extra": "raw=145859; brotli=44999; initial_gzip=47267"
          },
          {
            "name": "solid-start.full",
            "value": 52470,
            "unit": "bytes",
            "extra": "raw=153685; brotli=46504; initial_gzip=52340"
          },
          {
            "name": "vue-start.minimal",
            "value": 67001,
            "unit": "bytes",
            "extra": "raw=190191; brotli=59776; initial_gzip=66872"
          },
          {
            "name": "vue-start.full",
            "value": 70830,
            "unit": "bytes",
            "extra": "raw=202341; brotli=63141; initial_gzip=70703"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "a47dc36d03103e3868b97005bab0905c993875ab",
          "message": "chore: upgrade @tanstack/vite-config to 0.7.1 (#9030)\n\n* chore: upgrade @tanstack/vite-config to 0.6.0\n\n0.6.0 moves to vite-plugin-dts 5 and passes it the renamed `outDirs`\noption, which 4.2.3 does not have, so the `vite-plugin-dts: 4.2.3`\noverride is removed.\n\n- Emitted JavaScript, source maps and `.d.cts` files are byte-identical\n  to a build with 0.5.2 across all 41 packages.\n- `@tanstack/react-start-rsc` now gets its declarations in `dist/esm`\n  instead of `dist/esm/src`, with the same contents. Its `types` paths\n  are updated.\n\nNot ready to merge: `test:build` fails for `@tanstack/react-start`,\n`@tanstack/solid-start` and `@tanstack/vue-start`. vite-plugin-dts 5\nturns tsconfig `paths` into import aliases even without a `baseUrl`, so\ntheir `server-entry` declaration imports `RequestHandler` from\n`'../server.tsx'`, which is not in the package. The fix belongs in\n`@tanstack/vite-config`.\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>\n\n* chore: upgrade @tanstack/vite-config to 0.7.0\n\n0.7.0 passes `pathsToAliases: false` to vite-plugin-dts, so the\n`server-entry` declarations of the Start packages keep their package\nspecifier again. The version is younger than `minimumReleaseAge`, so it\nis listed in `minimumReleaseAgeExclude`.\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>\n\n* chore: upgrade @tanstack/vite-config to 0.7.1\n\n0.7.1 also keeps tsconfig path specifiers in the declarations that\n`internalDeclarations` writes. The `minimumReleaseAgeExclude` entry\nmoves to this version.\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>\n\n---------\n\nCo-authored-by: Claude Fable 5.2 <noreply@anthropic.com>",
          "timestamp": "2026-11-29T16:36:57+01:00",
          "tree_id": "32f1a16b19034caba16f93a0e90e647a0d933db4",
          "url": "https://github.com/TanStack/router/commit/a47dc36d03103e3868b97005bab0905c993875ab"
        },
        "date": 1795966760265,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86071,
            "unit": "bytes",
            "extra": "raw=267822; brotli=75067; initial_gzip=85932"
          },
          {
            "name": "react-router.full",
            "value": 89711,
            "unit": "bytes",
            "extra": "raw=280005; brotli=78225; initial_gzip=89571"
          },
          {
            "name": "solid-router.minimal",
            "value": 34181,
            "unit": "bytes",
            "extra": "raw=97578; brotli=30918; initial_gzip=34054"
          },
          {
            "name": "solid-router.full",
            "value": 39191,
            "unit": "bytes",
            "extra": "raw=112740; brotli=35392; initial_gzip=39064"
          },
          {
            "name": "vue-router.minimal",
            "value": 50656,
            "unit": "bytes",
            "extra": "raw=139776; brotli=45864; initial_gzip=50529"
          },
          {
            "name": "vue-router.full",
            "value": 56379,
            "unit": "bytes",
            "extra": "raw=158387; brotli=50871; initial_gzip=56254"
          },
          {
            "name": "react-start.minimal",
            "value": 99125,
            "unit": "bytes",
            "extra": "raw=309720; brotli=86181; initial_gzip=98986"
          },
          {
            "name": "react-start.query-integration",
            "value": 106732,
            "unit": "bytes",
            "extra": "raw=336942; brotli=92691; initial_gzip=106590"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99870,
            "unit": "bytes",
            "extra": "raw=311107; brotli=86865; initial_gzip=99008"
          },
          {
            "name": "react-start.full",
            "value": 102272,
            "unit": "bytes",
            "extra": "raw=319209; brotli=88853; initial_gzip=102131"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 98988,
            "unit": "bytes",
            "extra": "raw=305446; brotli=85527; initial_gzip=98829"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99394,
            "unit": "bytes",
            "extra": "raw=306424; brotli=85788; initial_gzip=99235"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102353,
            "unit": "bytes",
            "extra": "raw=315317; brotli=88207; initial_gzip=102194"
          },
          {
            "name": "solid-start.minimal",
            "value": 47340,
            "unit": "bytes",
            "extra": "raw=138363; brotli=42181; initial_gzip=47211"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50439,
            "unit": "bytes",
            "extra": "raw=145859; brotli=44999; initial_gzip=47267"
          },
          {
            "name": "solid-start.full",
            "value": 52470,
            "unit": "bytes",
            "extra": "raw=153685; brotli=46504; initial_gzip=52340"
          },
          {
            "name": "vue-start.minimal",
            "value": 67001,
            "unit": "bytes",
            "extra": "raw=190191; brotli=59776; initial_gzip=66872"
          },
          {
            "name": "vue-start.full",
            "value": 70830,
            "unit": "bytes",
            "extra": "raw=202341; brotli=63141; initial_gzip=70703"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "7d3d3cac8c8d89a117a2c9eb879593e0b73c3fbe",
          "message": "refactor(router): remove the unimplemented preloadIntentProximity options (#9031)\n\n`preloadIntentProximity` (link) and `defaultPreloadIntentProximity`\n(router) were declared but never read. Drop the types, the entries in the\nReact, Solid and Vue lists of props kept off the DOM element, and the\nmatching test entries.\n\nCo-authored-by: Claude Opus 5.5 <noreply@anthropic.com>",
          "timestamp": "2026-11-30T10:50:44+01:00",
          "tree_id": "dc32acfdbb005c6ec67e074b79cdf2bebd56e9c3",
          "url": "https://github.com/TanStack/router/commit/7d3d3cac8c8d89a117a2c9eb879593e0b73c3fbe"
        },
        "date": 1796032377246,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86056,
            "unit": "bytes",
            "extra": "raw=267797; brotli=75028; initial_gzip=85918"
          },
          {
            "name": "react-router.full",
            "value": 89695,
            "unit": "bytes",
            "extra": "raw=279980; brotli=78183; initial_gzip=89557"
          },
          {
            "name": "solid-router.minimal",
            "value": 34168,
            "unit": "bytes",
            "extra": "raw=97553; brotli=30875; initial_gzip=34042"
          },
          {
            "name": "solid-router.full",
            "value": 39177,
            "unit": "bytes",
            "extra": "raw=112715; brotli=35394; initial_gzip=39050"
          },
          {
            "name": "vue-router.minimal",
            "value": 50644,
            "unit": "bytes",
            "extra": "raw=139726; brotli=45856; initial_gzip=50518"
          },
          {
            "name": "vue-router.full",
            "value": 56364,
            "unit": "bytes",
            "extra": "raw=158337; brotli=50862; initial_gzip=56239"
          },
          {
            "name": "react-start.minimal",
            "value": 99115,
            "unit": "bytes",
            "extra": "raw=309695; brotli=86163; initial_gzip=98975"
          },
          {
            "name": "react-start.query-integration",
            "value": 106718,
            "unit": "bytes",
            "extra": "raw=336917; brotli=92744; initial_gzip=106578"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99858,
            "unit": "bytes",
            "extra": "raw=311082; brotli=86735; initial_gzip=98997"
          },
          {
            "name": "react-start.full",
            "value": 102258,
            "unit": "bytes",
            "extra": "raw=319184; brotli=88826; initial_gzip=102117"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 98975,
            "unit": "bytes",
            "extra": "raw=305421; brotli=85501; initial_gzip=98816"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99380,
            "unit": "bytes",
            "extra": "raw=306399; brotli=85685; initial_gzip=99221"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102340,
            "unit": "bytes",
            "extra": "raw=315292; brotli=88264; initial_gzip=102181"
          },
          {
            "name": "solid-start.minimal",
            "value": 47329,
            "unit": "bytes",
            "extra": "raw=138338; brotli=42075; initial_gzip=47199"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50429,
            "unit": "bytes",
            "extra": "raw=145834; brotli=44964; initial_gzip=47255"
          },
          {
            "name": "solid-start.full",
            "value": 52451,
            "unit": "bytes",
            "extra": "raw=153660; brotli=46484; initial_gzip=52324"
          },
          {
            "name": "vue-start.minimal",
            "value": 66987,
            "unit": "bytes",
            "extra": "raw=190141; brotli=59740; initial_gzip=66859"
          },
          {
            "name": "vue-start.full",
            "value": 70813,
            "unit": "bytes",
            "extra": "raw=202291; brotli=63040; initial_gzip=70687"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "43ade9fe4dd649b629e999e0625611908104b560",
          "message": "test(benchmarks): stabilize memory benchmark peaks (#9054)\n\n- Run memory workers with --minor-ms. The default Scavenger left GC\n  bookkeeping inside the measured call on one of several levels per process.\n- Send the error-paths redirect batch concurrently so its peak no longer\n  flips between two levels.\n- Document that the peak is native malloc memory and misses most JS-heap\n  retention.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-12-03T13:04:40+01:00",
          "tree_id": "78430d08963943e12f2976799302d53fd13fcf03",
          "url": "https://github.com/TanStack/router/commit/43ade9fe4dd649b629e999e0625611908104b560"
        },
        "date": 1796299622437,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86056,
            "unit": "bytes",
            "extra": "raw=267797; brotli=75028; initial_gzip=85918"
          },
          {
            "name": "react-router.full",
            "value": 89695,
            "unit": "bytes",
            "extra": "raw=279980; brotli=78183; initial_gzip=89557"
          },
          {
            "name": "solid-router.minimal",
            "value": 34168,
            "unit": "bytes",
            "extra": "raw=97553; brotli=30875; initial_gzip=34042"
          },
          {
            "name": "solid-router.full",
            "value": 39177,
            "unit": "bytes",
            "extra": "raw=112715; brotli=35394; initial_gzip=39050"
          },
          {
            "name": "vue-router.minimal",
            "value": 50644,
            "unit": "bytes",
            "extra": "raw=139726; brotli=45856; initial_gzip=50518"
          },
          {
            "name": "vue-router.full",
            "value": 56364,
            "unit": "bytes",
            "extra": "raw=158337; brotli=50862; initial_gzip=56239"
          },
          {
            "name": "react-start.minimal",
            "value": 99115,
            "unit": "bytes",
            "extra": "raw=309695; brotli=86163; initial_gzip=98975"
          },
          {
            "name": "react-start.query-integration",
            "value": 106718,
            "unit": "bytes",
            "extra": "raw=336917; brotli=92744; initial_gzip=106578"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99858,
            "unit": "bytes",
            "extra": "raw=311082; brotli=86735; initial_gzip=98997"
          },
          {
            "name": "react-start.full",
            "value": 102258,
            "unit": "bytes",
            "extra": "raw=319184; brotli=88826; initial_gzip=102117"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 98975,
            "unit": "bytes",
            "extra": "raw=305421; brotli=85501; initial_gzip=98816"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99380,
            "unit": "bytes",
            "extra": "raw=306399; brotli=85685; initial_gzip=99221"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102340,
            "unit": "bytes",
            "extra": "raw=315292; brotli=88264; initial_gzip=102181"
          },
          {
            "name": "solid-start.minimal",
            "value": 47329,
            "unit": "bytes",
            "extra": "raw=138338; brotli=42075; initial_gzip=47199"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50429,
            "unit": "bytes",
            "extra": "raw=145834; brotli=44964; initial_gzip=47255"
          },
          {
            "name": "solid-start.full",
            "value": 52451,
            "unit": "bytes",
            "extra": "raw=153660; brotli=46484; initial_gzip=52324"
          },
          {
            "name": "vue-start.minimal",
            "value": 66987,
            "unit": "bytes",
            "extra": "raw=190141; brotli=59740; initial_gzip=66859"
          },
          {
            "name": "vue-start.full",
            "value": 70813,
            "unit": "bytes",
            "extra": "raw=202291; brotli=63040; initial_gzip=70687"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "6621955a6cb8cab1fde9dbd3aae7038595db4986",
          "message": "test(benchmarks): add local real-browser navigation benchmark harness (#9073)\n\n* chore: bump Playwright to 1.65.1\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* test(benchmarks): add local real-browser navigation benchmark harness\n\nbenchmarks/browser-nav measures TanStack Router click-to-paint latency in\nChromium with Playwright and CDP: interleaved ABBA replicas of a baseline\n(merge-base, git ref, pin, or path) against the worktree, per code-splitting\nkind and asset state (cold, HTTP-cached, warm), with CPU and network\nthrottling, paired t-CIs and verdicts, a selftest, and a manual DevTools\nmode. Local only; only its type check and unit tests run in CI.\n\nAdds the browser-nav-benchmark skill.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* test(benchmarks): fix browser-nav harness issues from trial; add load gate\n\n- Load gate: sample CPU busy before building and before each replica,\n  wait up to --load-wait, then exit 4 (finished sections kept);\n  --max-busy, --allow-load; record busy per replica.\n- Holm-adjusted verdicts in three families per section (aggregate,\n  gating per-step, other per-step); fixed A/A selftest criterion.\n- Validate auto-discovered scenarios before building; opt-in scenarios\n  probe, swr, traverse, links-fetch.\n- --no-build refuses stale builds; loaderEnd for async loaders;\n  bench.mount for cached renders; --trace for every asset state;\n  chunkStart/chunkEnd metrics and a lifecycle timeline table.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* test(benchmarks): cover search, preload, interrupted and non-Link navigations\n\n- Step fields `hoverMs` (hover dwell before the click) and `interrupts`\n  (a navigation the click supersedes), validated at load time.\n- Collector: clicks on buttons; `bench.loader(work, context)` keeps\n  preloads apart and records aborts while the loader runs;\n  `delay(ms, signal)` rejects on abort.\n- Timeline columns for preload start/end and the superseded loader's\n  abort/settle times.\n- Opt-in scenarios: search (search/hash changes with and without a\n  loader, loaderDeps in and out), interrupt, preload (none, intent with\n  0/100/300 ms dwells, viewport), entry (router.navigate(), redirects\n  from beforeLoad and loaders, form submit).\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* test(benchmarks): compare browser modes in the browser-nav harness\n\n- `--browser-mode A[,B]` (headless, headless-shell, headed) runs the\n  baseline and candidate arms in different modes, interleaved.\n- Record each mode's version, command line and GPU feature status, each\n  arm's frame interval and display state; note arms whose frame\n  intervals differ.\n- New metrics: per-click `frame` interval and the Event Timing split\n  (inputDelay, processing, presentationDelay).\n- `selftest` checks the `--candidate` build.\n- Document the measured headless vs headed differences.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* chore(benchmarks): drop the browser-nav harness plan from the repository\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* test(benchmarks): address browser-nav review findings\n\n- Reject pin names that resolve to the pins directory or above it.\n- Lock: publish the owner atomically (link), take over empty or dead\n  locks, and give a replaced lock back to its owner.\n- Server: 400 for malformed paths; handle asset stream errors.\n- Validate scenario shape errors and hover+interrupt steps at startup;\n  require interrupted navigations to have started before the second\n  click.\n- Student-t critical values beyond df 30; coverage over all expected\n  steps; null trace metrics without renderer metadata; replace traces\n  left in a reused --out; mark aggregate rows as gating only for\n  network runs.\n- CLI: own NETWORK presets only, cap --timeout below Node's timer limit,\n  lock `clean`, flush stdout before exit, exit 1 when interrupted during\n  cleanup; manual throttles before loading.\n- Load gate sleeps no longer than the time left.\n- Scenarios: instrument the redirecting loader; remember only committed\n  hashes.\n- Include e18e's MIT notice; clarify headed paint wording.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* ci(benchmarks): skip CodSpeed for browser-nav-only pull requests\n\nThe browser-nav harness is local-only and never run by CodSpeed, so a\npull request that only changes benchmarks/browser-nav/** should not\ntrigger the CodSpeed matrix. The push trigger on main stays broad so\nevery merge-base keeps its baseline run.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n---------\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-12-04T23:58:21+01:00",
          "tree_id": "cbd9e7b982ee6ed882b246e2a7791ddd0eb217a4",
          "url": "https://github.com/TanStack/router/commit/6621955a6cb8cab1fde9dbd3aae7038595db4986"
        },
        "date": 1796425232852,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86056,
            "unit": "bytes",
            "extra": "raw=267797; brotli=75028; initial_gzip=85918"
          },
          {
            "name": "react-router.full",
            "value": 89695,
            "unit": "bytes",
            "extra": "raw=279980; brotli=78183; initial_gzip=89557"
          },
          {
            "name": "solid-router.minimal",
            "value": 34168,
            "unit": "bytes",
            "extra": "raw=97553; brotli=30875; initial_gzip=34042"
          },
          {
            "name": "solid-router.full",
            "value": 39177,
            "unit": "bytes",
            "extra": "raw=112715; brotli=35394; initial_gzip=39050"
          },
          {
            "name": "vue-router.minimal",
            "value": 50644,
            "unit": "bytes",
            "extra": "raw=139726; brotli=45856; initial_gzip=50518"
          },
          {
            "name": "vue-router.full",
            "value": 56364,
            "unit": "bytes",
            "extra": "raw=158337; brotli=50862; initial_gzip=56239"
          },
          {
            "name": "react-start.minimal",
            "value": 99115,
            "unit": "bytes",
            "extra": "raw=309695; brotli=86163; initial_gzip=98975"
          },
          {
            "name": "react-start.query-integration",
            "value": 106718,
            "unit": "bytes",
            "extra": "raw=336917; brotli=92744; initial_gzip=106578"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99858,
            "unit": "bytes",
            "extra": "raw=311082; brotli=86735; initial_gzip=98997"
          },
          {
            "name": "react-start.full",
            "value": 102258,
            "unit": "bytes",
            "extra": "raw=319184; brotli=88826; initial_gzip=102117"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 98975,
            "unit": "bytes",
            "extra": "raw=305421; brotli=85501; initial_gzip=98816"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99380,
            "unit": "bytes",
            "extra": "raw=306399; brotli=85685; initial_gzip=99221"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102340,
            "unit": "bytes",
            "extra": "raw=315292; brotli=88264; initial_gzip=102181"
          },
          {
            "name": "solid-start.minimal",
            "value": 47329,
            "unit": "bytes",
            "extra": "raw=138338; brotli=42075; initial_gzip=47199"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50429,
            "unit": "bytes",
            "extra": "raw=145834; brotli=44964; initial_gzip=47255"
          },
          {
            "name": "solid-start.full",
            "value": 52451,
            "unit": "bytes",
            "extra": "raw=153660; brotli=46484; initial_gzip=52324"
          },
          {
            "name": "vue-start.minimal",
            "value": 66987,
            "unit": "bytes",
            "extra": "raw=190141; brotli=59740; initial_gzip=66859"
          },
          {
            "name": "vue-start.full",
            "value": 70813,
            "unit": "bytes",
            "extra": "raw=202291; brotli=63040; initial_gzip=70687"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "430068e494b44e5289d40523455f29e2fbd9bd6f",
          "message": "feat(eslint-plugin-router): add React-only no-unselected-router-state rule and React configs (#9077)\n\n* feat(eslint-plugin-router): add React-only router state and structuralSharing rules\n\nAdd two React-only ESLint rules to @tanstack/eslint-plugin-router targeting\n@tanstack/react-router hooks, exposed via dedicated react-recommended and\nflat/react-recommended configs while keeping recommended and flat/recommended\nframework-agnostic:\n\n- @tanstack/router/no-unselected-router-state\n- @tanstack/router/require-structural-sharing\n\nUpgrade import detection to resolve aliased named imports, namespace imports,\nand lexical shadowing, and add unit tests and rule documentation.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* fix(eslint-plugin-router): handle spreads and expand require-structural-sharing\n\n- Fix spread-element crash and non-identifier/computed property preservation in create-route-property-order\n- Support same-file selector references and bounded helper calls in require-structural-sharing\n- Support Route.use* and getRouteApi(...).use* for the 5 route-bound selector hooks\n- Detect .reduce()/.reduceRight() with fresh object, array, or collection initial values\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* chore: add changeset for @tanstack/eslint-plugin-router React rules\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* fix(eslint-plugin-router): address PR review feedback\n\n- Withhold autofix in create-route-property-order when reordering crosses\n  a spread, computed key, or quoted checked property\n- Resolve call-site References before falling back to findVariable so\n  default-parameter scopes resolve to TanStack Router imports\n- Unwrap TypeScript expressions on computed property and member keys\n- Handle locally shadowed undefined and getter/setter option properties\n- Refine require-structural-sharing for Object.assign targets, new Object,\n  local const string receivers, and Variable identity backtracking\n- Tighten rule docs and diagnostic wording and add regression tests\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* refactor(eslint-plugin-router): remove require-structural-sharing rule\n\nRemove the require-structural-sharing ESLint rule, its tests, docs,\nand config entry from PR #9077 so this PR focuses on the React-only\nno-unselected-router-state rule, React recommended configs, and the\ncreate-route-property-order spread and barrier autofix fixes.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* refactor(eslint-plugin-router): simplify no-unselected-router-state and property order barriers\n\nResolve state hook calls from import references via ESLint scope analysis\ninstead of visiting every CallExpression, drop the shared AST helpers and\nscope-aware import detection changes, and trim redundant tests.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n---------\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-12-05T00:01:53+01:00",
          "tree_id": "72364b468880d36d066e7427a73a93985b6941c5",
          "url": "https://github.com/TanStack/router/commit/430068e494b44e5289d40523455f29e2fbd9bd6f"
        },
        "date": 1796425481269,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86056,
            "unit": "bytes",
            "extra": "raw=267797; brotli=75028; initial_gzip=85918"
          },
          {
            "name": "react-router.full",
            "value": 89695,
            "unit": "bytes",
            "extra": "raw=279980; brotli=78183; initial_gzip=89557"
          },
          {
            "name": "solid-router.minimal",
            "value": 34168,
            "unit": "bytes",
            "extra": "raw=97553; brotli=30875; initial_gzip=34042"
          },
          {
            "name": "solid-router.full",
            "value": 39177,
            "unit": "bytes",
            "extra": "raw=112715; brotli=35394; initial_gzip=39050"
          },
          {
            "name": "vue-router.minimal",
            "value": 50644,
            "unit": "bytes",
            "extra": "raw=139726; brotli=45856; initial_gzip=50518"
          },
          {
            "name": "vue-router.full",
            "value": 56364,
            "unit": "bytes",
            "extra": "raw=158337; brotli=50862; initial_gzip=56239"
          },
          {
            "name": "react-start.minimal",
            "value": 99115,
            "unit": "bytes",
            "extra": "raw=309695; brotli=86163; initial_gzip=98975"
          },
          {
            "name": "react-start.query-integration",
            "value": 106718,
            "unit": "bytes",
            "extra": "raw=336917; brotli=92744; initial_gzip=106578"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99858,
            "unit": "bytes",
            "extra": "raw=311082; brotli=86735; initial_gzip=98997"
          },
          {
            "name": "react-start.full",
            "value": 102258,
            "unit": "bytes",
            "extra": "raw=319184; brotli=88826; initial_gzip=102117"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 98975,
            "unit": "bytes",
            "extra": "raw=305421; brotli=85501; initial_gzip=98816"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99380,
            "unit": "bytes",
            "extra": "raw=306399; brotli=85685; initial_gzip=99221"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102340,
            "unit": "bytes",
            "extra": "raw=315292; brotli=88264; initial_gzip=102181"
          },
          {
            "name": "solid-start.minimal",
            "value": 47329,
            "unit": "bytes",
            "extra": "raw=138338; brotli=42075; initial_gzip=47199"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50429,
            "unit": "bytes",
            "extra": "raw=145834; brotli=44964; initial_gzip=47255"
          },
          {
            "name": "solid-start.full",
            "value": 52451,
            "unit": "bytes",
            "extra": "raw=153660; brotli=46484; initial_gzip=52324"
          },
          {
            "name": "vue-start.minimal",
            "value": 66987,
            "unit": "bytes",
            "extra": "raw=190141; brotli=59740; initial_gzip=66859"
          },
          {
            "name": "vue-start.full",
            "value": 70813,
            "unit": "bytes",
            "extra": "raw=202291; brotli=63040; initial_gzip=70687"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "53169f5942f6b8d4461a95dd34d0f4a73851d078",
          "message": "feat(react-router): add structuralSharing option to useRouteContext and clarify docs (#9081)\n\n* fix(react-router): disable structural sharing in useRouteContext and clarify docs\n\n- Pass structuralSharing: false from useRouteContext to useMatch so defaultStructuralSharing: true does not run replaceEqualDeep on route context values or select results.\n- Add regression tests covering unselected useRouteContext forms and select with defaultStructuralSharing: true.\n- Update TanStack Router structural sharing guide and hook API docs to accurately reflect core, React, and Solid behavior.\n- Add patch changeset for @tanstack/react-router.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n* feat(react-router): add typed structuralSharing option to useRouteContext\n\nRevert hardcoding structuralSharing: false in useRouteContext and add full StructuralSharingOption and ValidateSelected support in @tanstack/react-router, matching useMatch, useSearch, useParams, useLoaderData, and useLoaderDeps (0 B runtime overhead vs main).\n\nAlso re-export ResolveUseRouteContext from @tanstack/router-core, add runtime and type tests across all useRouteContext wrappers, update the changeset with a migration note for defaultStructuralSharing: true apps, and update TanStack Router structural sharing docs (including accurate replaceEqualDeep and ValidateJSON caveats).\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>\n\n---------\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-12-05T19:42:35+01:00",
          "tree_id": "c789e5928fbc115075c14ca7c5c6210b61835ace",
          "url": "https://github.com/TanStack/router/commit/53169f5942f6b8d4461a95dd34d0f4a73851d078"
        },
        "date": 1796496300423,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86056,
            "unit": "bytes",
            "extra": "raw=267797; brotli=75028; initial_gzip=85918"
          },
          {
            "name": "react-router.full",
            "value": 89695,
            "unit": "bytes",
            "extra": "raw=279980; brotli=78183; initial_gzip=89557"
          },
          {
            "name": "solid-router.minimal",
            "value": 34168,
            "unit": "bytes",
            "extra": "raw=97553; brotli=30875; initial_gzip=34042"
          },
          {
            "name": "solid-router.full",
            "value": 39177,
            "unit": "bytes",
            "extra": "raw=112715; brotli=35394; initial_gzip=39050"
          },
          {
            "name": "vue-router.minimal",
            "value": 50644,
            "unit": "bytes",
            "extra": "raw=139726; brotli=45856; initial_gzip=50518"
          },
          {
            "name": "vue-router.full",
            "value": 56364,
            "unit": "bytes",
            "extra": "raw=158337; brotli=50862; initial_gzip=56239"
          },
          {
            "name": "react-start.minimal",
            "value": 99115,
            "unit": "bytes",
            "extra": "raw=309695; brotli=86163; initial_gzip=98975"
          },
          {
            "name": "react-start.query-integration",
            "value": 106718,
            "unit": "bytes",
            "extra": "raw=336917; brotli=92744; initial_gzip=106578"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99858,
            "unit": "bytes",
            "extra": "raw=311082; brotli=86735; initial_gzip=98997"
          },
          {
            "name": "react-start.full",
            "value": 102258,
            "unit": "bytes",
            "extra": "raw=319184; brotli=88826; initial_gzip=102117"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 98975,
            "unit": "bytes",
            "extra": "raw=305421; brotli=85501; initial_gzip=98816"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99380,
            "unit": "bytes",
            "extra": "raw=306399; brotli=85685; initial_gzip=99221"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102340,
            "unit": "bytes",
            "extra": "raw=315292; brotli=88264; initial_gzip=102181"
          },
          {
            "name": "solid-start.minimal",
            "value": 47329,
            "unit": "bytes",
            "extra": "raw=138338; brotli=42075; initial_gzip=47199"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50429,
            "unit": "bytes",
            "extra": "raw=145834; brotli=44964; initial_gzip=47255"
          },
          {
            "name": "solid-start.full",
            "value": 52451,
            "unit": "bytes",
            "extra": "raw=153660; brotli=46484; initial_gzip=52324"
          },
          {
            "name": "vue-start.minimal",
            "value": 66987,
            "unit": "bytes",
            "extra": "raw=190141; brotli=59740; initial_gzip=66859"
          },
          {
            "name": "vue-start.full",
            "value": 70813,
            "unit": "bytes",
            "extra": "raw=202291; brotli=63040; initial_gzip=70687"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "41898282+github-actions[bot]@users.noreply.github.com",
            "name": "github-actions[bot]",
            "username": "github-actions[bot]"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "b8fbe03407df72f2c951a40b66255a47ff70635a",
          "message": "ci: Version Packages (#9029)\n\nci: changeset release\n\nCo-authored-by: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>",
          "timestamp": "2026-12-05T19:54:48+01:00",
          "tree_id": "39aabcdbb4e6c890023322127644ec6607798217",
          "url": "https://github.com/TanStack/router/commit/b8fbe03407df72f2c951a40b66255a47ff70635a"
        },
        "date": 1796497027799,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86056,
            "unit": "bytes",
            "extra": "raw=267797; brotli=75028; initial_gzip=85918"
          },
          {
            "name": "react-router.full",
            "value": 89695,
            "unit": "bytes",
            "extra": "raw=279980; brotli=78183; initial_gzip=89557"
          },
          {
            "name": "solid-router.minimal",
            "value": 34168,
            "unit": "bytes",
            "extra": "raw=97553; brotli=30875; initial_gzip=34042"
          },
          {
            "name": "solid-router.full",
            "value": 39177,
            "unit": "bytes",
            "extra": "raw=112715; brotli=35394; initial_gzip=39050"
          },
          {
            "name": "vue-router.minimal",
            "value": 50644,
            "unit": "bytes",
            "extra": "raw=139726; brotli=45856; initial_gzip=50518"
          },
          {
            "name": "vue-router.full",
            "value": 56364,
            "unit": "bytes",
            "extra": "raw=158337; brotli=50862; initial_gzip=56239"
          },
          {
            "name": "react-start.minimal",
            "value": 99115,
            "unit": "bytes",
            "extra": "raw=309695; brotli=86163; initial_gzip=98975"
          },
          {
            "name": "react-start.query-integration",
            "value": 106718,
            "unit": "bytes",
            "extra": "raw=336917; brotli=92744; initial_gzip=106578"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99858,
            "unit": "bytes",
            "extra": "raw=311082; brotli=86735; initial_gzip=98997"
          },
          {
            "name": "react-start.full",
            "value": 102258,
            "unit": "bytes",
            "extra": "raw=319184; brotli=88826; initial_gzip=102117"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 98975,
            "unit": "bytes",
            "extra": "raw=305421; brotli=85501; initial_gzip=98816"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99380,
            "unit": "bytes",
            "extra": "raw=306399; brotli=85685; initial_gzip=99221"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102340,
            "unit": "bytes",
            "extra": "raw=315292; brotli=88264; initial_gzip=102181"
          },
          {
            "name": "solid-start.minimal",
            "value": 47329,
            "unit": "bytes",
            "extra": "raw=138338; brotli=42075; initial_gzip=47199"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50429,
            "unit": "bytes",
            "extra": "raw=145834; brotli=44964; initial_gzip=47255"
          },
          {
            "name": "solid-start.full",
            "value": 52451,
            "unit": "bytes",
            "extra": "raw=153660; brotli=46484; initial_gzip=52324"
          },
          {
            "name": "vue-start.minimal",
            "value": 66987,
            "unit": "bytes",
            "extra": "raw=190141; brotli=59740; initial_gzip=66859"
          },
          {
            "name": "vue-start.full",
            "value": 70813,
            "unit": "bytes",
            "extra": "raw=202291; brotli=63040; initial_gzip=70687"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "1d19681b89bbbcfcf21d58e32051f9e0ee523faa",
          "message": "fix(router-core): prevent __proto__ prototype hijacking in search validation (#9092)\n\nReplace Object.assign with object spread when accumulating validateSearch results in getLightweightRouteMatch and buildLocation's strict fromSearch path, guarding each route with its validateSearch option. Object spread defines own __proto__ as a safe data property while preserving Object.prototype for callers.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-12-08T12:02:04+01:00",
          "tree_id": "76fe8d059cb3166f3aaa0a007c47b359342bf6b0",
          "url": "https://github.com/TanStack/router/commit/1d19681b89bbbcfcf21d58e32051f9e0ee523faa"
        },
        "date": 1796727876935,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86067,
            "unit": "bytes",
            "extra": "raw=267787; brotli=75098; initial_gzip=85929"
          },
          {
            "name": "react-router.full",
            "value": 89707,
            "unit": "bytes",
            "extra": "raw=279970; brotli=78260; initial_gzip=89566"
          },
          {
            "name": "solid-router.minimal",
            "value": 34173,
            "unit": "bytes",
            "extra": "raw=97543; brotli=30852; initial_gzip=34044"
          },
          {
            "name": "solid-router.full",
            "value": 39184,
            "unit": "bytes",
            "extra": "raw=112705; brotli=35393; initial_gzip=39056"
          },
          {
            "name": "vue-router.minimal",
            "value": 50654,
            "unit": "bytes",
            "extra": "raw=139716; brotli=45887; initial_gzip=50529"
          },
          {
            "name": "vue-router.full",
            "value": 56376,
            "unit": "bytes",
            "extra": "raw=158327; brotli=50913; initial_gzip=56248"
          },
          {
            "name": "react-start.minimal",
            "value": 99123,
            "unit": "bytes",
            "extra": "raw=309685; brotli=86098; initial_gzip=98986"
          },
          {
            "name": "react-start.query-integration",
            "value": 106727,
            "unit": "bytes",
            "extra": "raw=336907; brotli=92709; initial_gzip=106588"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99876,
            "unit": "bytes",
            "extra": "raw=311072; brotli=86895; initial_gzip=99009"
          },
          {
            "name": "react-start.full",
            "value": 102266,
            "unit": "bytes",
            "extra": "raw=319174; brotli=88745; initial_gzip=102127"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 98979,
            "unit": "bytes",
            "extra": "raw=305411; brotli=85461; initial_gzip=98820"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99386,
            "unit": "bytes",
            "extra": "raw=306389; brotli=85825; initial_gzip=99227"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102345,
            "unit": "bytes",
            "extra": "raw=315282; brotli=88328; initial_gzip=102186"
          },
          {
            "name": "solid-start.minimal",
            "value": 47341,
            "unit": "bytes",
            "extra": "raw=138328; brotli=42107; initial_gzip=47211"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50442,
            "unit": "bytes",
            "extra": "raw=145824; brotli=44946; initial_gzip=47268"
          },
          {
            "name": "solid-start.full",
            "value": 52468,
            "unit": "bytes",
            "extra": "raw=153650; brotli=46509; initial_gzip=52338"
          },
          {
            "name": "vue-start.minimal",
            "value": 66999,
            "unit": "bytes",
            "extra": "raw=190131; brotli=59740; initial_gzip=66871"
          },
          {
            "name": "vue-start.full",
            "value": 70829,
            "unit": "bytes",
            "extra": "raw=202281; brotli=63036; initial_gzip=70702"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "me@florianpellet.com",
            "name": "Flo",
            "username": "Sheraff"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "cf64f1f379040f538526fc582363ac52db935076",
          "message": "fix(router-core): isolate scroll restoration cache keys (#8500)",
          "timestamp": "2026-12-08T12:05:19+01:00",
          "tree_id": "364877bac8dd9721749089a4a2a3a8a885e322c5",
          "url": "https://github.com/TanStack/router/commit/cf64f1f379040f538526fc582363ac52db935076"
        },
        "date": 1796728064710,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86076,
            "unit": "bytes",
            "extra": "raw=267817; brotli=75123; initial_gzip=85936"
          },
          {
            "name": "react-router.full",
            "value": 89717,
            "unit": "bytes",
            "extra": "raw=280000; brotli=78263; initial_gzip=89578"
          },
          {
            "name": "solid-router.minimal",
            "value": 34181,
            "unit": "bytes",
            "extra": "raw=97574; brotli=30911; initial_gzip=34055"
          },
          {
            "name": "solid-router.full",
            "value": 39196,
            "unit": "bytes",
            "extra": "raw=112736; brotli=35373; initial_gzip=39067"
          },
          {
            "name": "vue-router.minimal",
            "value": 50663,
            "unit": "bytes",
            "extra": "raw=139747; brotli=45854; initial_gzip=50536"
          },
          {
            "name": "vue-router.full",
            "value": 56385,
            "unit": "bytes",
            "extra": "raw=158358; brotli=50874; initial_gzip=56258"
          },
          {
            "name": "react-start.minimal",
            "value": 99138,
            "unit": "bytes",
            "extra": "raw=309715; brotli=86127; initial_gzip=99001"
          },
          {
            "name": "react-start.query-integration",
            "value": 106738,
            "unit": "bytes",
            "extra": "raw=336938; brotli=92724; initial_gzip=106600"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99881,
            "unit": "bytes",
            "extra": "raw=311102; brotli=86795; initial_gzip=99021"
          },
          {
            "name": "react-start.full",
            "value": 102276,
            "unit": "bytes",
            "extra": "raw=319203; brotli=88747; initial_gzip=102137"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 98989,
            "unit": "bytes",
            "extra": "raw=305442; brotli=85515; initial_gzip=98830"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99396,
            "unit": "bytes",
            "extra": "raw=306420; brotli=85827; initial_gzip=99237"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102355,
            "unit": "bytes",
            "extra": "raw=315313; brotli=88141; initial_gzip=102196"
          },
          {
            "name": "solid-start.minimal",
            "value": 47355,
            "unit": "bytes",
            "extra": "raw=138359; brotli=42118; initial_gzip=47224"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50454,
            "unit": "bytes",
            "extra": "raw=145855; brotli=44969; initial_gzip=47278"
          },
          {
            "name": "solid-start.full",
            "value": 52482,
            "unit": "bytes",
            "extra": "raw=153681; brotli=46588; initial_gzip=52354"
          },
          {
            "name": "vue-start.minimal",
            "value": 67006,
            "unit": "bytes",
            "extra": "raw=190162; brotli=59864; initial_gzip=66879"
          },
          {
            "name": "vue-start.full",
            "value": 70836,
            "unit": "bytes",
            "extra": "raw=202312; brotli=63021; initial_gzip=70709"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "ba33798bf51f6b1890451a0d62d47378aafb5577",
          "message": "test(router-plugin): stabilize add-hmr Vite dev server test on macOS (#9119)\n\nDisable chokidar's FSEvents backend (with explicit `usePolling: false`)\nin the `add-hmr` Vite dev server test harness and ensure the target file\nis watched before writing edits.\n\nOn macOS, chokidar's FSEvents watcher can deliver a delayed `moved`\nevent for `routeTree.gen.ts` written during `configResolved`, which\ntriggers a spurious `full-reload` right when `app.edit()` runs.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-12-08T12:08:41Z",
          "tree_id": "ce135dba8bc0a2f472765796a1b343d83dc4dba0",
          "url": "https://github.com/TanStack/router/commit/ba33798bf51f6b1890451a0d62d47378aafb5577"
        },
        "date": 1796731854706,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86076,
            "unit": "bytes",
            "extra": "raw=267817; brotli=75123; initial_gzip=85936"
          },
          {
            "name": "react-router.full",
            "value": 89717,
            "unit": "bytes",
            "extra": "raw=280000; brotli=78263; initial_gzip=89578"
          },
          {
            "name": "solid-router.minimal",
            "value": 34181,
            "unit": "bytes",
            "extra": "raw=97574; brotli=30911; initial_gzip=34055"
          },
          {
            "name": "solid-router.full",
            "value": 39196,
            "unit": "bytes",
            "extra": "raw=112736; brotli=35373; initial_gzip=39067"
          },
          {
            "name": "vue-router.minimal",
            "value": 50663,
            "unit": "bytes",
            "extra": "raw=139747; brotli=45854; initial_gzip=50536"
          },
          {
            "name": "vue-router.full",
            "value": 56385,
            "unit": "bytes",
            "extra": "raw=158358; brotli=50874; initial_gzip=56258"
          },
          {
            "name": "react-start.minimal",
            "value": 99138,
            "unit": "bytes",
            "extra": "raw=309715; brotli=86127; initial_gzip=99001"
          },
          {
            "name": "react-start.query-integration",
            "value": 106738,
            "unit": "bytes",
            "extra": "raw=336938; brotli=92724; initial_gzip=106600"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99881,
            "unit": "bytes",
            "extra": "raw=311102; brotli=86795; initial_gzip=99021"
          },
          {
            "name": "react-start.full",
            "value": 102276,
            "unit": "bytes",
            "extra": "raw=319203; brotli=88747; initial_gzip=102137"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 98989,
            "unit": "bytes",
            "extra": "raw=305442; brotli=85515; initial_gzip=98830"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99396,
            "unit": "bytes",
            "extra": "raw=306420; brotli=85827; initial_gzip=99237"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102355,
            "unit": "bytes",
            "extra": "raw=315313; brotli=88141; initial_gzip=102196"
          },
          {
            "name": "solid-start.minimal",
            "value": 47355,
            "unit": "bytes",
            "extra": "raw=138359; brotli=42118; initial_gzip=47224"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50454,
            "unit": "bytes",
            "extra": "raw=145855; brotli=44969; initial_gzip=47278"
          },
          {
            "name": "solid-start.full",
            "value": 52482,
            "unit": "bytes",
            "extra": "raw=153681; brotli=46588; initial_gzip=52354"
          },
          {
            "name": "vue-start.minimal",
            "value": 67006,
            "unit": "bytes",
            "extra": "raw=190162; brotli=59864; initial_gzip=66879"
          },
          {
            "name": "vue-start.full",
            "value": 70836,
            "unit": "bytes",
            "extra": "raw=202312; brotli=63021; initial_gzip=70709"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "andywangsy@gmail.com",
            "name": "andrew",
            "username": "h-a-n-a"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "c9e7b4c52dd0b889d92378cf6db7e34bdcb0edb0",
          "message": "fix(router-plugin): pick up new route files in Vite bundled dev (#9115)\n\nCo-authored-by: Manuel Schiller <6340397+schiller-manuel@users.noreply.github.com>",
          "timestamp": "2026-12-08T12:33:16Z",
          "tree_id": "5b42e052240e951de80a51b25603b416909e7aff",
          "url": "https://github.com/TanStack/router/commit/c9e7b4c52dd0b889d92378cf6db7e34bdcb0edb0"
        },
        "date": 1796733330580,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86076,
            "unit": "bytes",
            "extra": "raw=267817; brotli=75123; initial_gzip=85936"
          },
          {
            "name": "react-router.full",
            "value": 89717,
            "unit": "bytes",
            "extra": "raw=280000; brotli=78263; initial_gzip=89578"
          },
          {
            "name": "solid-router.minimal",
            "value": 34181,
            "unit": "bytes",
            "extra": "raw=97574; brotli=30911; initial_gzip=34055"
          },
          {
            "name": "solid-router.full",
            "value": 39196,
            "unit": "bytes",
            "extra": "raw=112736; brotli=35373; initial_gzip=39067"
          },
          {
            "name": "vue-router.minimal",
            "value": 50663,
            "unit": "bytes",
            "extra": "raw=139747; brotli=45854; initial_gzip=50536"
          },
          {
            "name": "vue-router.full",
            "value": 56385,
            "unit": "bytes",
            "extra": "raw=158358; brotli=50874; initial_gzip=56258"
          },
          {
            "name": "react-start.minimal",
            "value": 99138,
            "unit": "bytes",
            "extra": "raw=309715; brotli=86127; initial_gzip=99001"
          },
          {
            "name": "react-start.query-integration",
            "value": 106738,
            "unit": "bytes",
            "extra": "raw=336938; brotli=92724; initial_gzip=106600"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 99881,
            "unit": "bytes",
            "extra": "raw=311102; brotli=86795; initial_gzip=99021"
          },
          {
            "name": "react-start.full",
            "value": 102276,
            "unit": "bytes",
            "extra": "raw=319203; brotli=88747; initial_gzip=102137"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 98989,
            "unit": "bytes",
            "extra": "raw=305442; brotli=85515; initial_gzip=98830"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 99396,
            "unit": "bytes",
            "extra": "raw=306420; brotli=85827; initial_gzip=99237"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 102355,
            "unit": "bytes",
            "extra": "raw=315313; brotli=88141; initial_gzip=102196"
          },
          {
            "name": "solid-start.minimal",
            "value": 47355,
            "unit": "bytes",
            "extra": "raw=138359; brotli=42118; initial_gzip=47224"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 50454,
            "unit": "bytes",
            "extra": "raw=145855; brotli=44969; initial_gzip=47278"
          },
          {
            "name": "solid-start.full",
            "value": 52482,
            "unit": "bytes",
            "extra": "raw=153681; brotli=46588; initial_gzip=52354"
          },
          {
            "name": "vue-start.minimal",
            "value": 67006,
            "unit": "bytes",
            "extra": "raw=190162; brotli=59864; initial_gzip=66879"
          },
          {
            "name": "vue-start.full",
            "value": 70836,
            "unit": "bytes",
            "extra": "raw=202312; brotli=63021; initial_gzip=70709"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "00406620b20b0cbce778da6bedda6bf2421d6bb3",
          "message": "chore(deps): bump seroval to ^1.8.3 and seroval-plugins to ^1.8.0 (#9120)\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-12-08T13:20:43Z",
          "tree_id": "fe8f50a682ee74d866dd70018f03d3a5b73a0a4d",
          "url": "https://github.com/TanStack/router/commit/00406620b20b0cbce778da6bedda6bf2421d6bb3"
        },
        "date": 1796736190620,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86076,
            "unit": "bytes",
            "extra": "raw=267817; brotli=75123; initial_gzip=85936"
          },
          {
            "name": "react-router.full",
            "value": 89717,
            "unit": "bytes",
            "extra": "raw=280000; brotli=78263; initial_gzip=89578"
          },
          {
            "name": "solid-router.minimal",
            "value": 34181,
            "unit": "bytes",
            "extra": "raw=97574; brotli=30911; initial_gzip=34055"
          },
          {
            "name": "solid-router.full",
            "value": 39196,
            "unit": "bytes",
            "extra": "raw=112736; brotli=35373; initial_gzip=39067"
          },
          {
            "name": "vue-router.minimal",
            "value": 50663,
            "unit": "bytes",
            "extra": "raw=139747; brotli=45854; initial_gzip=50536"
          },
          {
            "name": "vue-router.full",
            "value": 56385,
            "unit": "bytes",
            "extra": "raw=158358; brotli=50874; initial_gzip=56258"
          },
          {
            "name": "react-start.minimal",
            "value": 100516,
            "unit": "bytes",
            "extra": "raw=311875; brotli=87469; initial_gzip=100378"
          },
          {
            "name": "react-start.query-integration",
            "value": 108125,
            "unit": "bytes",
            "extra": "raw=339093; brotli=93881; initial_gzip=107985"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 101264,
            "unit": "bytes",
            "extra": "raw=313262; brotli=87944; initial_gzip=100397"
          },
          {
            "name": "react-start.full",
            "value": 103695,
            "unit": "bytes",
            "extra": "raw=321379; brotli=90033; initial_gzip=103556"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 100517,
            "unit": "bytes",
            "extra": "raw=308702; brotli=86739; initial_gzip=100358"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 100927,
            "unit": "bytes",
            "extra": "raw=309689; brotli=87171; initial_gzip=100768"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 103892,
            "unit": "bytes",
            "extra": "raw=318574; brotli=89612; initial_gzip=103733"
          },
          {
            "name": "solid-start.minimal",
            "value": 48813,
            "unit": "bytes",
            "extra": "raw=140549; brotli=43398; initial_gzip=48681"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 51906,
            "unit": "bytes",
            "extra": "raw=148045; brotli=46222; initial_gzip=48733"
          },
          {
            "name": "solid-start.full",
            "value": 53983,
            "unit": "bytes",
            "extra": "raw=155871; brotli=47865; initial_gzip=53856"
          },
          {
            "name": "vue-start.minimal",
            "value": 68446,
            "unit": "bytes",
            "extra": "raw=192351; brotli=61049; initial_gzip=68319"
          },
          {
            "name": "vue-start.full",
            "value": 72328,
            "unit": "bytes",
            "extra": "raw=204500; brotli=64331; initial_gzip=72200"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "6340397+schiller-manuel@users.noreply.github.com",
            "name": "Manuel Schiller",
            "username": "schiller-manuel"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "a667296e3afb0ba52f1d8b4ff3762c83628a99ec",
          "message": "chore: update Node.js to 26.15.0 (#9050)\n\nUse the .nvmrc version everywhere in CI: check-skills reads .nvmrc, and the musl container image now matches it.\n\nCo-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>",
          "timestamp": "2026-12-10T09:31:09+01:00",
          "tree_id": "bd55a644af1a462e19a37fb8eaf6441fe177b5d2",
          "url": "https://github.com/TanStack/router/commit/a667296e3afb0ba52f1d8b4ff3762c83628a99ec"
        },
        "date": 1796891585835,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86076,
            "unit": "bytes",
            "extra": "raw=267817; brotli=75123; initial_gzip=85936"
          },
          {
            "name": "react-router.full",
            "value": 89717,
            "unit": "bytes",
            "extra": "raw=280000; brotli=78263; initial_gzip=89578"
          },
          {
            "name": "solid-router.minimal",
            "value": 34181,
            "unit": "bytes",
            "extra": "raw=97574; brotli=30911; initial_gzip=34055"
          },
          {
            "name": "solid-router.full",
            "value": 39196,
            "unit": "bytes",
            "extra": "raw=112736; brotli=35373; initial_gzip=39067"
          },
          {
            "name": "vue-router.minimal",
            "value": 50663,
            "unit": "bytes",
            "extra": "raw=139747; brotli=45854; initial_gzip=50536"
          },
          {
            "name": "vue-router.full",
            "value": 56385,
            "unit": "bytes",
            "extra": "raw=158358; brotli=50874; initial_gzip=56258"
          },
          {
            "name": "react-start.minimal",
            "value": 100516,
            "unit": "bytes",
            "extra": "raw=311875; brotli=87469; initial_gzip=100378"
          },
          {
            "name": "react-start.query-integration",
            "value": 108125,
            "unit": "bytes",
            "extra": "raw=339093; brotli=93881; initial_gzip=107985"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 101264,
            "unit": "bytes",
            "extra": "raw=313262; brotli=87944; initial_gzip=100397"
          },
          {
            "name": "react-start.full",
            "value": 103695,
            "unit": "bytes",
            "extra": "raw=321379; brotli=90033; initial_gzip=103556"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 100517,
            "unit": "bytes",
            "extra": "raw=308702; brotli=86739; initial_gzip=100358"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 100927,
            "unit": "bytes",
            "extra": "raw=309689; brotli=87171; initial_gzip=100768"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 103892,
            "unit": "bytes",
            "extra": "raw=318574; brotli=89612; initial_gzip=103733"
          },
          {
            "name": "solid-start.minimal",
            "value": 48813,
            "unit": "bytes",
            "extra": "raw=140549; brotli=43398; initial_gzip=48681"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 51906,
            "unit": "bytes",
            "extra": "raw=148045; brotli=46222; initial_gzip=48733"
          },
          {
            "name": "solid-start.full",
            "value": 53983,
            "unit": "bytes",
            "extra": "raw=155871; brotli=47865; initial_gzip=53856"
          },
          {
            "name": "vue-start.minimal",
            "value": 68446,
            "unit": "bytes",
            "extra": "raw=192351; brotli=61049; initial_gzip=68319"
          },
          {
            "name": "vue-start.full",
            "value": 72328,
            "unit": "bytes",
            "extra": "raw=204500; brotli=64331; initial_gzip=72200"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "ciaran.curley.11.11@gmail.com",
            "name": "Ciarán Curley",
            "username": "DogPawHat"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "7c5faf24591be9a53c68c5c53b27d295a7286271",
          "message": "fix(react-router): route component use warning (#8947)\n\n* fix(react-router): call use() on every lazyRouteComponent render\n\nReact 19.3 logs \"This library called use() to suspend in a previous\nrender but did not call use() when it finished\" when a fiber that\nsuspended in use() later renders without calling it. Lazy skipped use()\nonce its chunk had loaded, so a cold load of a lazy component that the\nrouter had not preloaded (e.g. a lazy component inside a route component,\nor a split pendingComponent offered before its chunk arrived) warned.\n\nKeep the resolved import promise, mark it fulfilled when the import\nresolves, and call use() on it on every render. A chunk that is already\nloaded (including one the router preloaded) still renders synchronously.\nReact 18, without use(), keeps throwing the load promise while unloaded.\n\nFixes #8487\n\n* refactor(react-router): type and document lazyRouteComponent's settled promise\n\nType the kept import promise's `status` instead of casting through any,\nand cite React's guidance in the comments: the \"Don't skip calling use\"\npitfall and the promise-cache instrumentation (`status`/`value`) from\nhttps://react.dev/reference/react/use. Explain why the promise is marked\nin the same tick that sets the component. Emitted code is unchanged.\n\n* chore(deps): bump React catalog to 19.3.1\n\nSet the react and react-dom catalog entries to ~19.3.1 and regenerate\npnpm-lock.yaml with `pnpm install --no-frozen-lockfile`. React 19.3 adds\nthe dev-only \"conditional use()\" warning that the lazyRouteComponent\nregression tests (#8487) assert against; on 19.2.9 they cannot fail.\n\nThe regeneration also re-resolved packages/router-plugin's\nvite-plugin-solid (^2.11.10 || ^3.0.0-0) from 2.11.11 to 2.11.16.\n\n* remove react 18 test\n\n* revert react 19.3 bump\n\n* docs(react-router): note why lazyRouteComponent doesn't use ReactPromise\n\n---------\n\nCo-authored-by: Manuel Schiller <6340397+schiller-manuel@users.noreply.github.com>",
          "timestamp": "2026-12-11T09:32:39+01:00",
          "tree_id": "0f161bdb4bb1efbdfd5bb99ca20da331d3f6cc16",
          "url": "https://github.com/TanStack/router/commit/7c5faf24591be9a53c68c5c53b27d295a7286271"
        },
        "date": 1796978106493,
        "tool": "customSmallerIsBetter",
        "benches": [
          {
            "name": "react-router.minimal",
            "value": 86080,
            "unit": "bytes",
            "extra": "raw=267828; brotli=75110; initial_gzip=85941"
          },
          {
            "name": "react-router.full",
            "value": 89722,
            "unit": "bytes",
            "extra": "raw=280011; brotli=78322; initial_gzip=89582"
          },
          {
            "name": "solid-router.minimal",
            "value": 34181,
            "unit": "bytes",
            "extra": "raw=97574; brotli=30911; initial_gzip=34055"
          },
          {
            "name": "solid-router.full",
            "value": 39196,
            "unit": "bytes",
            "extra": "raw=112736; brotli=35373; initial_gzip=39067"
          },
          {
            "name": "vue-router.minimal",
            "value": 50663,
            "unit": "bytes",
            "extra": "raw=139747; brotli=45854; initial_gzip=50536"
          },
          {
            "name": "vue-router.full",
            "value": 56385,
            "unit": "bytes",
            "extra": "raw=158358; brotli=50874; initial_gzip=56258"
          },
          {
            "name": "react-start.minimal",
            "value": 100518,
            "unit": "bytes",
            "extra": "raw=311886; brotli=87304; initial_gzip=100382"
          },
          {
            "name": "react-start.query-integration",
            "value": 108127,
            "unit": "bytes",
            "extra": "raw=339104; brotli=93893; initial_gzip=107987"
          },
          {
            "name": "react-start.deferred-hydration",
            "value": 101266,
            "unit": "bytes",
            "extra": "raw=313273; brotli=87954; initial_gzip=100404"
          },
          {
            "name": "react-start.full",
            "value": 103701,
            "unit": "bytes",
            "extra": "raw=321390; brotli=90042; initial_gzip=103562"
          },
          {
            "name": "react-start.rsbuild.minimal",
            "value": 100527,
            "unit": "bytes",
            "extra": "raw=308714; brotli=86815; initial_gzip=100368"
          },
          {
            "name": "react-start.rsbuild.minimal-iife",
            "value": 100937,
            "unit": "bytes",
            "extra": "raw=309701; brotli=87229; initial_gzip=100778"
          },
          {
            "name": "react-start.rsbuild.full",
            "value": 103902,
            "unit": "bytes",
            "extra": "raw=318586; brotli=89566; initial_gzip=103743"
          },
          {
            "name": "solid-start.minimal",
            "value": 48813,
            "unit": "bytes",
            "extra": "raw=140549; brotli=43398; initial_gzip=48681"
          },
          {
            "name": "solid-start.deferred-hydration",
            "value": 51906,
            "unit": "bytes",
            "extra": "raw=148045; brotli=46222; initial_gzip=48733"
          },
          {
            "name": "solid-start.full",
            "value": 53983,
            "unit": "bytes",
            "extra": "raw=155871; brotli=47865; initial_gzip=53856"
          },
          {
            "name": "vue-start.minimal",
            "value": 68446,
            "unit": "bytes",
            "extra": "raw=192351; brotli=61049; initial_gzip=68319"
          },
          {
            "name": "vue-start.full",
            "value": 72328,
            "unit": "bytes",
            "extra": "raw=204500; brotli=64331; initial_gzip=72200"
          }
        ]
      }
    ]
  }
}