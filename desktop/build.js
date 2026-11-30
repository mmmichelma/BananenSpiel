// Baut die Desktop-Version: node build.js win32 | linux | darwin
const { packager } = require('@electron/packager');
const platform = process.argv[2] || 'win32';
(async () => {
  const out = await packager({
    dir: __dirname,
    out: require('path').join(__dirname, 'out'),
    platform, arch: 'x64',
    name: 'BananaMountain',
    executableName: 'BananaMountain',
    appCopyright: 'Banana Mountain',
    overwrite: true,
    prune: true,
    // native Steam-Bibliotheken müssen außerhalb des Archivs liegen
    asar: { unpack: '**/*.{node,so,dll,dylib}' },
    ignore: [/^\/out($|\/)/, /^\/shot-test\.js$/, /^\/build\.js$/, /node_modules\/@fontsource/, /node_modules\/electron($|\/)/, /node_modules\/@electron/],
    // Programm-Symbol nur, wenn das Werkzeug dafür vorhanden ist (unter Windows immer)
    ...(platform === 'win32' && process.platform !== 'win32' ? { win32metadata: undefined } : {}),
  });
  console.log('fertig:', out.join(', '));
})().catch((e) => { console.error(e); process.exit(1); });
