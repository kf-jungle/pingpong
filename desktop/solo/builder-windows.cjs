const base = require("./builder.cjs");

module.exports = {
  ...base,
  extraResources: [
    {
      from: "solo/build/windows-python/cpython-3.12.16-windows-x86_64-none",
      to: "solo/engine",
      filter: [
        "python.exe",
        "python*.dll",
        "vcruntime*.dll",
        "LICENSE.txt",
        "Lib/**/*",
        "DLLs/**/*",
        "!Lib/site-packages/**/*",
        "!Lib/test/**/*",
        "!**/__pycache__/**/*",
      ],
    },
    {
      from: "solo/build/windows-libs",
      to: "solo/engine/Lib/site-packages",
      filter: [
        "**/*",
        "!**/__pycache__/**/*",
        "!**/tests/**/*",
        "!_sounddevice_data/portaudio-binaries/*32bit*.dll",
        "!_sounddevice_data/portaudio-binaries/*arm64*.dll",
        "!_sounddevice_data/portaudio-binaries/*asio.dll",
        "!_sounddevice_data/portaudio-binaries/*.dylib",
        "!bin/**/*",
        "!Scripts/**/*",
      ],
    },
    { from: "solo", to: "solo/engine", filter: ["*.py", "!build_fast.py"] },
    { from: "solo/check.bat", to: "solo/check.bat" },
    {
      from: "solo/build/fast-win",
      to: "solo/fast",
      filter: ["*.dll", "LICENSE-pyrnnoise"],
    },
    { from: "solo/RNNoise-COPYING", to: "solo/fast/RNNoise-COPYING" },
    base.extraResources[1],
    base.extraResources[2],
  ],
};
