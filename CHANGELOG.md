# [3.0.0](https://github.com/CoCreateJS/fetch/compare/v2.0.1...v3.0.0) (2026-12-30)


* feat!: retire legacy declarative stream attribute ([57666d1](https://github.com/CoCreateJS/fetch/commit/57666d173c2e1774f74febed1684353d072a5f8c))


### Bug Fixes

* await async setValue after source fetch ([f81ec83](https://github.com/CoCreateJS/fetch/commit/f81ec838ba403364cef0080b8e836517e100d1da))


### BREAKING CHANGES

* The legacy stream attribute has been removed. Use src or source for declarative fetching. Native media elements use standard browser src and source behavior.

## [2.0.1](https://github.com/CoCreateJS/fetch/compare/v2.0.0...v2.0.1) (2026-12-19)


### Bug Fixes

* publish fetch as available npm version ([8b3690a](https://github.com/CoCreateJS/fetch/commit/8b3690a0e49e2f097252f3d1a266afb7b6cde4d6))

# [2.0.0](https://github.com/CoCreateJS/fetch/compare/v1.1.1...v2.0.0) (2026-12-19)


* feat!: release redesigned fetch package ([75fa6c1](https://github.com/CoCreateJS/fetch/commit/75fa6c1faa61d99f2bdb2b9ce672127716185bc9))


### BREAKING CHANGES

* this revives the unpublished package name for the standalone CoCreate Fetch module, with a new API and package purpose.

## [1.1.1](https://github.com/CoCreateJS/fetch/compare/v1.1.0...v1.1.1) (2026-12-19)


### Bug Fixes

* release fetch as 1.1.1 ([ea3c009](https://github.com/CoCreateJS/fetch/commit/ea3c009b8e2a09d4d8033b7dafdf8d83a161bae5))

# [1.1.0](https://github.com/CoCreateJS/fetch/compare/v1.0.5...v1.1.0) (2026-12-19)


### Bug Fixes

* update [@cocreate](https://github.com/cocreate) dependencies ([6c0b796](https://github.com/CoCreateJS/fetch/commit/6c0b7966a40b2361d0b53234fdd699e42b9ec6bd))


### Features

* bump version to 2.0.0 ([98ca8b9](https://github.com/CoCreateJS/fetch/commit/98ca8b91c356bc83756006f15eee4492f1e3e04e))
* use Elements Prototype implementation ([e477a02](https://github.com/CoCreateJS/fetch/commit/e477a029a028373d02a15bb8562089057425d4de))

## [1.0.5](https://github.com/CoCreateJS/fetch/compare/v1.0.4...v1.0.5) (2026-12-12)


### Bug Fixes

* **deps:** update CoCreate dependency ranges ([aace423](https://github.com/CoCreateJS/fetch/commit/aace42360ac6d747a123b2d8440640184748f4c3))

## [1.0.4](https://github.com/CoCreateJS/fetch/compare/v1.0.3...v1.0.4) (2026-12-10)


### Bug Fixes

* update CoCreate dependency ranges ([f747fb6](https://github.com/CoCreateJS/fetch/commit/f747fb6e88b97a936c9b952f807e7ad0779c4422))

## [1.0.3](https://github.com/CoCreateJS/fetch/compare/v1.0.2...v1.0.3) (2026-12-10)


### Bug Fixes

* update dependencies and release automation ([6d93a34](https://github.com/CoCreateJS/fetch/commit/6d93a347ae2d202179d237a99d4e04cf9b68c417))
* **workflow:** add newline at end of automated.yml for consistency ([e9763e4](https://github.com/CoCreateJS/fetch/commit/e9763e4e0a716734fb7c06948836d9ad8f00f747))

## [1.0.2](https://github.com/CoCreateJS/fetch/compare/v1.0.1...v1.0.2) (2026-12-10)


### Bug Fixes

* **workflow:** add newline at end of automated.yml for consistency ([da59784](https://github.com/CoCreateJS/fetch/commit/da59784dfc27d4db3b3a63058d7c38d111917164))

## [1.0.1](https://github.com/CoCreateJS/fetch/compare/v1.0.0...v1.0.1) (2026-12-10)


### Bug Fixes

* bump package version to 1.0.1 ([6d3fff8](https://github.com/CoCreateJS/fetch/commit/6d3fff814aec4d4b7ad7fa1bc9cf8d3dfbc825ec))

# 1.0.0 (2026-12-10)


### Bug Fixes

* **dependencies:** update CoCreate packages to version 3.0.0 ([c220f64](https://github.com/CoCreateJS/fetch/commit/c220f64725a18b1adeaf85c93fff60544256d418))
* **release:** change module.exports to ES6 export syntax ([49b2a1d](https://github.com/CoCreateJS/fetch/commit/49b2a1d4d88ad2ac59cb4efe3e5ed72ad8e86679))
* **workflow:** remove unused registry-url and build step from automated.yml ([30d5755](https://github.com/CoCreateJS/fetch/commit/30d575587b8c4fa97116ebb32b945406192c288c))


### Features

* **fetch:** create independent Fetch module ([3776ab7](https://github.com/CoCreateJS/fetch/commit/3776ab7b7d6c2d38330dec54b615f99c80632f32))

# Changelog

## 1.0.0

- Extract server-side Fetch from CoCreate Cluster.
- Extract declarative client-side source fetching from CoCreate Elements.
- Add environment-specific package entry points.
