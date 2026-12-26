import fs from 'fs';
import path from 'path';

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

const rootDist = path.resolve('dist');
const portfolioDist = path.resolve('portfolio/dist');
const apexDist = path.resolve('projects/apex/dist');
const kasiDist = path.resolve('projects/kasicart/dist');
const carepointDist = path.resolve('projects/carepoint/dist');
const stickerbridgeDist = path.resolve('projects/stickerbridge/dist');
const klarrowDist = path.resolve('projects/klarrow/dist');
const skiiDist = path.resolve('projects/skii-os/dist');
const trustkhayaDist = path.resolve('projects/trustkhaya/dist');
const huntgridDist = path.resolve('projects/huntgrid/dist');

// 1. Clean root dist
if (fs.existsSync(rootDist)) {
  fs.rmSync(rootDist, { recursive: true, force: true });
}
fs.mkdirSync(rootDist, { recursive: true });

// 2. Copy portfolio output to root dist
console.log('Copying portfolio output to dist/...');
copyDir(portfolioDist, rootDist);

// 3. Copy Apex output to dist/work/apex/
console.log('Copying Apex output to dist/work/apex/...');
const apexDest = path.join(rootDist, 'work', 'apex');
copyDir(apexDist, apexDest);

// 4. Copy KasiCart output to dist/work/kasicart/
console.log('Copying KasiCart output to dist/work/kasicart/...');
const kasiDest = path.join(rootDist, 'work', 'kasicart');
copyDir(kasiDist, kasiDest);

// 5. Copy CarePoint output to dist/work/carepoint/
console.log('Copying CarePoint output to dist/work/carepoint/...');
const carepointDest = path.join(rootDist, 'work', 'carepoint');
copyDir(carepointDist, carepointDest);

// 5b. Copy StickerBridge output to dist/work/stickerbridge/
console.log('Copying StickerBridge output to dist/work/stickerbridge/...');
const stickerbridgeDest = path.join(rootDist, 'work', 'stickerbridge');
copyDir(stickerbridgeDist, stickerbridgeDest);

// 5c. Copy Klarrow output to dist/work/klarrow/
console.log('Copying Klarrow output to dist/work/klarrow/...');
const klarrowDest = path.join(rootDist, 'work', 'klarrow');
copyDir(klarrowDist, klarrowDest);

// 5d. Klarrow brand icons also at dist root (browsers resolve site favicons against the
// origin root when the document URL was restored through the 404.html deep-link chain).
fs.copyFileSync(path.join(klarrowDist, 'klarrow-k-64.png'), path.join(rootDist, 'klarrow-k-64.png'));
fs.copyFileSync(path.join(klarrowDist, 'klarrow-k-180.png'), path.join(rootDist, 'klarrow-k-180.png'));

// 5e. Skii OS output to dist/work/skii-os/
console.log('Copying Skii OS output to dist/work/skii-os/...');
const skiiDest = path.join(rootDist, 'work', 'skii-os');
copyDir(skiiDist, skiiDest);

// 5f. TrustKhaya output to dist/work/trustkhaya/
console.log('Copying TrustKhaya output to dist/work/trustkhaya/...');
const trustkhayaDest = path.join(rootDist, 'work', 'trustkhaya');
copyDir(trustkhayaDist, trustkhayaDest);

// 5f2. HuntGrid output to dist/work/huntgrid/
console.log('Copying HuntGrid output to dist/work/huntgrid/...');
const huntgridDest = path.join(rootDist, 'work', 'huntgrid');
copyDir(huntgridDist, huntgridDest);

// 5g. Self-contained demo applications (no build step; source is the deployable artefact).
const staticSites = [
  'atelier', 'reechme', 'westown', 'mandarin',
  'fixed-funding', 'smart-skii-mer', 'eyes-on-fire',
];
for (const slug of staticSites) {
  const src = path.resolve('projects', slug);
  if (!fs.existsSync(src)) continue;
  console.log(`Copying ${slug} to dist/work/${slug}/...`);
  copyDir(src, path.join(rootDist, 'work', slug));
}

// 5h. /work/ needs a real index so direct navigation doesn't fall through the 404 handler.
fs.copyFileSync(path.join(rootDist, 'index.html'), path.join(rootDist, 'work', 'index.html'));

// 6. Ensure CNAME
fs.writeFileSync(path.join(rootDist, 'CNAME'), 'graffgrid.co.za\n', 'utf-8');

// 7. Master 404.html for GitHub Pages multi-app SPA deep linking (supports custom domain and repo subpaths)
const master404Html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>GraffGrid Platform</title>
  <script type="text/javascript">
    (function() {
      var l = window.location;
      var path = l.pathname;
      
      // Match repo prefix if any (e.g. /Mpho-Dlamini-Portfolio)
      var repoPrefix = '';
      var prefixMatch = path.match(/^(\\/[^\\/]+)(\\/work.*)?/i);
      if (prefixMatch && prefixMatch[1] && !prefixMatch[1].startsWith('/work')) {
        repoPrefix = prefixMatch[1];
        path = path.slice(repoPrefix.length);
      }
      
      if (path.indexOf('/work/apex') === 0) {
        var base = repoPrefix + '/work/apex';
        var rest = path.slice('/work/apex'.length);
        if (rest === '' || rest === '/') {
          l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + base + '/');
        } else {
          l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + base + '/?/' + rest.slice(1).replace(/&/g, '~and~') + (l.search ? '&' + l.search.slice(1).replace(/&/g, '~and~') : '') + l.hash);
        }
      } else if (path.indexOf('/work/kasicart') === 0) {
        var base = repoPrefix + '/work/kasicart';
        var rest = path.slice('/work/kasicart'.length);
        if (rest === '' || rest === '/') {
          l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + base + '/');
        } else {
          l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + base + '/?/' + rest.slice(1).replace(/&/g, '~and~') + (l.search ? '&' + l.search.slice(1).replace(/&/g, '~and~') : '') + l.hash);
        }
      } else if (path.indexOf('/work/carepoint') === 0) {
        var base = repoPrefix + '/work/carepoint';
        var rest = path.slice('/work/carepoint'.length);
        if (rest === '' || rest === '/') {
          l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + base + '/');
        } else {
          l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + base + '/?/' + rest.slice(1).replace(/&/g, '~and~') + (l.search ? '&' + l.search.slice(1).replace(/&/g, '~and~') : '') + l.hash);
        }
      } else if (path.indexOf('/work/stickerbridge') === 0) {
        var base = repoPrefix + '/work/stickerbridge';
        var rest = path.slice('/work/stickerbridge'.length);
        if (rest === '' || rest === '/') {
          l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + base + '/');
        } else {
          l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + base + '/?/' + rest.slice(1).replace(/&/g, '~and~') + (l.search ? '&' + l.search.slice(1).replace(/&/g, '~and~') : '') + l.hash);
        }
      } else if (path.indexOf('/work/klarrow') === 0) {
        var base = repoPrefix + '/work/klarrow';
        var rest = path.slice('/work/klarrow'.length);
        if (rest === '' || rest === '/') {
          l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + base + '/');
        } else {
          l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + base + '/?/' + rest.slice(1).replace(/&/g, '~and~') + (l.search ? '&' + l.search.slice(1).replace(/&/g, '~and~') : '') + l.hash);
        }
      } else if (path.indexOf('/work/skii-os') === 0) {
        var base = repoPrefix + '/work/skii-os';
        var rest = path.slice('/work/skii-os'.length);
        if (rest === '' || rest === '/') {
          l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + base + '/');
        } else {
          l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + base + '/?/' + rest.slice(1).replace(/&/g, '~and~') + (l.search ? '&' + l.search.slice(1).replace(/&/g, '~and~') : '') + l.hash);
        }
      } else if (path.indexOf('/work/trustkhaya') === 0) {
        var base = repoPrefix + '/work/trustkhaya';
        var rest = path.slice('/work/trustkhaya'.length);
        if (rest === '' || rest === '/') {
          l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + base + '/');
        } else {
          l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + base + '/?/' + rest.slice(1).replace(/&/g, '~and~') + (l.search ? '&' + l.search.slice(1).replace(/&/g, '~and~') : '') + l.hash);
        }
      } else if (path.indexOf('/work/huntgrid') === 0) {
        var base = repoPrefix + '/work/huntgrid';
        var rest = path.slice('/work/huntgrid'.length);
        if (rest === '' || rest === '/') {
          l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + base + '/');
        } else {
          l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + base + '/?/' + rest.slice(1).replace(/&/g, '~and~') + (l.search ? '&' + l.search.slice(1).replace(/&/g, '~and~') : '') + l.hash);
        }
      } else if (/^\/work\/eyes-on-fire\/app(\/|$)/.test(path)) {
        l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + repoPrefix + '/work/eyes-on-fire/app/');
      } else if (/^\/work\/(atelier|reechme|westown|mandarin|fixed-funding|smart-skii-mer|eyes-on-fire)(\/|$)/.test(path)) {
        var slug = path.split('/')[2];
        l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + repoPrefix + '/work/' + slug + '/');
      } else {
        var base = repoPrefix;
        l.replace(
          l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') + base + '/?/' +
          path.slice(1).replace(/&/g, '~and~') +
          (l.search ? '&' + l.search.slice(1).replace(/&/g, '~and~') : '') +
          l.hash
        );
      }
    })();
  </script>
</head>
<body>
</body>
</html>
`;

fs.writeFileSync(path.join(rootDist, '404.html'), master404Html, 'utf-8');

console.log('--- Static distribution assembly complete! ---');
