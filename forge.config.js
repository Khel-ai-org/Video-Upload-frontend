const fs = require('node:fs');
const path = require('node:path');

const EXECUTABLE = 'video_upload_system';

// Electron crashes at startup (segfault, right after a GTK
// "org.gnome.desktop.interface ... font-antialiasing" error) on this Ubuntu
// 24.04 / GNOME setup unless it is started with --ozone-platform=x11. The
// switch has to be on the real command line: app.commandLine.appendSwitch()
// in src/index.js runs too late, and ELECTRON_OZONE_PLATFORM_HINT is ignored.
// The AppImage's AppRun and the .deb's /usr/bin entry both point straight at
// the executable, so on Linux the executable becomes a small launcher script
// that starts the real binary (renamed to <name>.bin) with the flags `npm start`
// passes.
function wrapLinuxExecutable(appDir) {
  const exe = path.join(appDir, EXECUTABLE);
  const real = `${exe}.bin`;
  if (!fs.existsSync(exe) || fs.existsSync(real)) return;

  fs.renameSync(exe, real);
  fs.writeFileSync(
    exe,
    `#!/bin/sh
# Launcher: start Electron with the flags it needs on Linux (see forge.config.js).
HERE="$(dirname "$(readlink -f "$0")")"
exec "$HERE/${EXECUTABLE}.bin" --no-sandbox --disable-gpu --ozone-platform=x11 "$@"
`,
    { mode: 0o755 },
  );
}

// The watcher is a native binary; watcher/build.sh builds it for this machine.
// Without a build, Linux falls back to the original one, which has no mp4/rpi choice.
function watcherResource() {
  if (process.platform === 'darwin') return 'resources/mac/cricket-watcher';
  const built = 'resources/linux/cricket-watcher';
  return fs.existsSync(path.join(__dirname, built)) ? built : 'resources/cricket-watcher';
}

module.exports = {
  packagerConfig: {
    name: EXECUTABLE,
    executableName: EXECUTABLE,
    ignore: [
      /^\/resources($|\/)/,
      /^\/watcher($|\/)/,
      /^\/test($|\/)/,
      /^\/\.git($|\/)/,
      /^\/out($|\/)/,
      /^\/\.vscode($|\/)/,
    ],
    extraResource: [
      watcherResource(),
      'resources/scoring-build',
      'resources/association-build',
    ],
    // For afterComplete, buildPath is the final packaged app directory.
    afterComplete: [
      (buildPath, _electronVersion, platform, _arch, done) => {
        try {
          if (platform === 'linux') wrapLinuxExecutable(buildPath);
          done();
        } catch (err) {
          done(err);
        }
      },
    ],
  },
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      platforms: ['win32'],
      config: { name: EXECUTABLE },
    },
    {
      name: '@electron-forge/maker-dmg',
      platforms: ['darwin'],
    },
    {
      name: '@electron-forge/maker-deb',
      platforms: ['linux'],
      config: {
        options: {
          name: 'video-upload-system',
          productName: 'Video Upload System',
          bin: EXECUTABLE,
          maintainer: 'Manish Kumar <manishkr@khel.ai>',
          homepage: 'https://khel.ai',
          icon: 'src/assets/app-icon.png',
          categories: ['Video', 'Utility'],
          depends: ['ffmpeg'],
        },
      },
    },
    {
      name: '@reforged/maker-appimage',
      platforms: ['linux'],
      config: {
        options: {
          name: EXECUTABLE,
          productName: 'Video Upload System',
          bin: EXECUTABLE,
          icon: 'src/assets/app-icon.png',
          categories: ['Video', 'Utility'],
        },
      },
    },
  ],
  plugins: [],
};
