'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist-web');

function copy(rel) {
  const src = path.join(root, rel);
  const dest = path.join(out, rel);
  if (!fs.existsSync(src)) return;
  fs.cpSync(src, dest, { recursive: true });
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

['index.html', 'css', 'js', 'icons', 'manifest.webmanifest', 'sw.js', 'version.json', '_headers'].forEach(copy);

console.log('Web assets copied to', out);
