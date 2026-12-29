// copia o leitor de códigos para o site, sem depender de CDN
const fs = require('fs');
fs.mkdirSync('public/vendor', { recursive: true });
fs.copyFileSync('node_modules/@zxing/library/umd/index.min.js', 'public/vendor/zxing.min.js');
require('esbuild').buildSync({ entryPoints: ['src/auth.js'], bundle: true, minify: true, format: 'iife', outfile: 'public/vendor/identity.js' });
