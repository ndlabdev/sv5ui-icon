# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- With sv5ui 2.13 or later, the Vite plugin is the whole setup: it registers the icons with sv5ui for you. The `sv5ui` option turns this off or on.
- Support for Vite 8 and SvelteKit 3.
- A warning, with the install command, when the source uses an icon set that is not installed.
- In dev, the page reloads when a source file starts to use an icon that is not in the bundle yet.

### Fixed

- The `handle` keeps its type on SvelteKit 3.
- An `Icon` without a `name` renders empty instead of failing the page with a 500.
- SVG-mode icons are filled on the server when a class contains `>`, such as `[&>path]:stroke-1`.
- CSS-mode icons show under a strict Content Security Policy. The `handle` adds the hash of its `<style>` to the policy, and the browser falls back to a constructed style sheet.
