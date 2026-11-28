# Releasing Mabode

Releases are unsigned macOS builds published on GitHub Releases. There is no Apple Developer
account, so builds are not signed or notarised, and the README explains how to open them. Windows
builds are not published yet; see [Building on Windows](BUILDING-ON-WINDOWS.md).

## 1. Build

```bash
RUSTFLAGS="--remap-path-prefix=$HOME=~" npm run tauri build
```

The `RUSTFLAGS` part keeps your home folder (and with it your Mac username) out of the app: Rust
records source file paths for its error messages, and this shortens them to `~/…`.

This builds the web front end, compiles the Rust side with full optimisation (about 2½ minutes on
an Apple-silicon Mac), and writes:

- `src-tauri/target/release/bundle/macos/Mabode.app` (about 8 MB)
- `src-tauri/target/release/bundle/dmg/Mabode_<version>_aarch64.dmg` (about 4 MB)

The build is for the Mac it runs on (Apple silicon gives `aarch64`). For a build that runs on both
Apple silicon and Intel Macs:

```bash
rustup target add x86_64-apple-darwin
RUSTFLAGS="--remap-path-prefix=$HOME=~" npm run tauri build -- --target universal-apple-darwin
```

## 2. Version

Bump the version in `package.json` and `src-tauri/tauri.conf.json` together (and
`src-tauri/Cargo.toml` to match), then commit.

## 3. Publish on GitHub

```bash
git tag v0.1.0
git push origin v0.1.0
gh release create v0.1.0 src-tauri/target/release/bundle/dmg/Mabode_0.1.0_aarch64.dmg \
  --title "Mabode 0.1.0" --notes "What changed…"
```

Mark early versions as pre-releases with `--prerelease`.

## Signing (not used)

Without an Apple Developer ID the app is unsigned, and macOS asks for confirmation the first time it
is opened (see the README). If signing is wanted later: join the Apple Developer Program, create a
*Developer ID Application* certificate, and build with `APPLE_SIGNING_IDENTITY`, `APPLE_ID`,
`APPLE_PASSWORD` (an app-specific password) and `APPLE_TEAM_ID` set; Tauri then signs and
notarises automatically.

## Automatic updates (not set up)

Possible later with the Tauri updater plugin and GitHub Releases as the host:

1. Generate an update key pair yourself and keep the private key safe (losing it means existing
   installs can never update): `npx tauri signer generate -w ~/.tauri/mabode.key`
2. `npm run tauri add updater`, then set `bundle.createUpdaterArtifacts: true` and add the public key
   and the endpoint `https://github.com/Capy-s-AI-Projects/Mabode/releases/latest/download/latest.json`
   under `plugins.updater` in `src-tauri/tauri.conf.json`.
3. Build with `TAURI_SIGNING_PRIVATE_KEY` set and upload the updater files and `latest.json` with
   each release. `tauri-apps/tauri-action` in GitHub Actions can do this on every tag.
4. In the app, check for an update at launch and offer *Restart to update*.

The updater's signature is separate from Apple's: it works without an Apple Developer account.
