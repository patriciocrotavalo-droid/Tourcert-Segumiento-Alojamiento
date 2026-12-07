// Genera dist/index.html: un solo archivo con CSS y JS incluidos (para páginas sin carpetas).
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const rd = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let html = rd('index.html');
html = html.replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\n?/g, '');
html = html.replace('<link rel="stylesheet" href="css/style.css">', () => '<style>\n' + rd('css/style.css') + '</style>');
html = html.replace(/<script src="(js\/[^"]+)"><\/script>\n?/g, (_, f) => '<script>\n' + rd(f).replace(/<\/script>/g, '<\\/script>') + '</script>\n');
html = html.replace('<body>', '<body>\n<script>window.__noDownload = true;</script>');
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/index.html'), html);
console.log('dist/index.html', Math.round(html.length / 1024) + ' KB');
