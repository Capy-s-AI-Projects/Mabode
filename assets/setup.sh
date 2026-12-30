#!/bin/sh
# Installs what building models and textures needs, on 64-bit Linux:
#   . assets/setup.sh        then use $PY (Python with Blender) and $KTX
# On a Mac: `python3.13 -m venv assets/.venv`, the same `pip install`, and KTX-Software from
# https://github.com/KhronosGroup/KTX-Software/releases.
HERE="$(cd "$(dirname "${BASH_SOURCE:-$0}")" && pwd)"
if [ ! -x "$HERE/.venv/bin/python" ]; then
  if command -v uv >/dev/null; then
    uv venv --python 3.13 "$HERE/.venv" && uv pip install --python "$HERE/.venv/bin/python" bpy==5.3.1 numpy pillow
  else
    python3.13 -m venv "$HERE/.venv" && "$HERE/.venv/bin/pip" install bpy==5.3.1 numpy pillow
  fi
fi
if ! command -v ktx >/dev/null && [ ! -x "$HERE/.ktx/usr/bin/ktx" ]; then
  mkdir -p "$HERE/.ktx" && curl -fsSL -o "$HERE/.ktx/ktx.deb" https://github.com/KhronosGroup/KTX-Software/releases/download/v4.4.2/KTX-Software-4.4.2-Linux-x86_64.deb && dpkg-deb -x "$HERE/.ktx/ktx.deb" "$HERE/.ktx"
fi
export PY="$HERE/.venv/bin/python"
if [ -x "$HERE/.ktx/usr/bin/ktx" ]; then
  export KTX="$HERE/.ktx/usr/bin/ktx" LD_LIBRARY_PATH="$HERE/.ktx/usr/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
fi
