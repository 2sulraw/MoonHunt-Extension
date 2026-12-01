# Changelog

All notable changes to the MoonHunt browser extension are documented here.

## [0.1.2] - 2026-12-01

### Added
- Microsoft Edge support: dedicated `dev:edge`, `build:edge`, and `zip:edge`
  targets, plus Edge install and Edge Add-ons publishing instructions.
- Downloads dashboard in the popup: see every download forwarded to MoonHunt
  with live progress, size, and speed.
- Pause, resume, and stop controls for active downloads, straight from the popup.
- "Clear history" action to wipe the extension's download list.
- Sent-download ledger (`lib/sent-downloads.ts`) so the popup only lists the
  downloads the extension actually handed off to the desktop app.

### Changed
- Redesigned the options sidebar: theme and language pickers now live in the
  sidebar footer as compact circular menus.
- App status is now a compact indicator next to the connection badge, and the
  connection test button moved into the Connection section header.
- "Intercept Downloads" is now toggled from the popup only.
- Added download-state translations across all 8 languages; the language menu
  now shows short codes instead of full names.

### Notes
- The downloads dashboard uses the MoonHunt app's `/downloads` and
  `/downloads/control` endpoints. On older app builds the popup prompts you to
  update MoonHunt.

### Release artifacts
- Chrome / Chromium: `moonhunt-0.1.2-chromium-mv3.zip`
- Microsoft Edge: `moonhunt-0.1.2-edge-mv3.zip`
- Firefox: `moonhunt-0.1.2-firefox-mv3.zip`

## [0.1.1] - 2026-08-20

- Maintenance release.

## [0.1.0] - 2026-08-19

- Initial release of the MoonHunt browser extension.
- Intercepts browser downloads and forwards them to the MoonHunt desktop app.
- Authenticated / login-required / redirect downloads work automatically.
- Context-menu action, optional yt-dlp cookie sharing, wake-on-demand.
- Chromium (Chrome/Edge) and Firefox (Manifest V3).
