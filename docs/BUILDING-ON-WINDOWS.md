# Building Mabode on Windows

Mabode is made with Tauri, which supports Windows, but **no Windows build has been made or tested
yet**. These steps should work; please open an issue with whatever goes wrong.

Windows builds must be made on Windows (or on a Windows machine in GitHub Actions, below).
Building them on a Mac is not supported.

## What you need

- **Windows 10 or 11.** Mabode draws with WebView2, which comes with both.
- **Microsoft C++ Build Tools.** Install
  [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) and tick
  *Desktop development with C++*.
- **Rust** from [rustup.rs](https://rustup.rs), with the default MSVC toolchain.
- **Node.js 22 or newer** from [nodejs.org](https://nodejs.org).
- **Git**, to get the code.

## Run it from source

```powershell
git clone https://github.com/Capy-s-AI-Projects/Mabode.git
cd Mabode
npm install
npm run tauri dev
```

The first run compiles the Rust side, which takes a few minutes.

## Make an installer

```powershell
npm run tauri build
```

This writes two installers under `src-tauri\target\release\bundle\`:

- `msi\Mabode_<version>_x64_en-US.msi`
- `nsis\Mabode_<version>_x64-setup.exe`

Both register `.mabode` files, so double-clicking a project opens it in Mabode.

The installers are not signed, so Windows SmartScreen shows "Windows protected your PC" the first
time. Click *More info*, then *Run anyway*. Signing needs a code-signing certificate; Tauri's
[Windows signing guide](https://v2.tauri.app/distribute/sign/windows/) covers it.

## Build in GitHub Actions instead

A Windows runner on GitHub can build the installers on every tagged release without a Windows
machine. Add `.github/workflows/release.yml`:

```yaml
name: Release
on:
  push:
    tags: ['v*']
jobs:
  build:
    strategy:
      matrix:
        include:
          - platform: macos-latest
            args: --target universal-apple-darwin
          - platform: windows-latest
            args: ''
    runs-on: ${{ matrix.platform }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - uses: dtolnay/rust-toolchain@stable
        with:
          targets: ${{ matrix.platform == 'macos-latest' && 'aarch64-apple-darwin,x86_64-apple-darwin' || '' }}
      - run: npm ci
      - uses: tauri-apps/tauri-action@v0
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        with:
          tagName: ${{ github.ref_name }}
          releaseName: Mabode ${{ github.ref_name }}
          releaseDraft: true
          args: ${{ matrix.args }}
```

Pushing a tag such as `v0.1.0` then creates a draft release with the macOS and Windows installers,
ready to check and publish.

## Things to check on a first Windows build

- Walls, furniture, shadows and the automatic wall cutaway look the same as on macOS.
- Opening, saving and double-clicking `.mabode` files.
- Importing a model, and a project with an imported model opening on another computer.
- Walk view captures the mouse (Pointer Lock in WebView2), and Esc gives it back.
- Export: the image, the floor plan PDF and the item list save where you choose.
