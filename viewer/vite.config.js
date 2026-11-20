import { defineConfig } from 'vite';
import fs from 'fs';
import path from 'path';

export default defineConfig({
  server: {
    port: 5173,
    host: true,
    watch: {
      ignored: ['**/.chrome-temp*/**', '**/dist/**', '**/tests/**', '**/scripts/**', '**/*.png']
    },
    fs: {
      allow: ['..', 'c:/Users/LENOVO/Downloads']
    }
  },
  plugins: [
    {
      name: 'serve-milano-ply',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const rawUrl = req.url.split('?')[0];
          const decoded = decodeURIComponent(rawUrl);

          if (
            decoded.includes('Milano') ||
            decoded.endsWith('milano.ply') ||
            decoded.endsWith('milano.ksplat')
          ) {
            let filePath = null;
            if (decoded.includes('Milano, Little Nail Shop-compressed-50pct.ply') || decoded.endsWith('milano.ply')) {
              filePath = 'c:\\Users\\LENOVO\\Downloads\\Milano, Little Nail Shop-compressed-50pct.ply';
            } else if (decoded.includes('milano.ksplat') || decoded.includes('Milano, Little Nail Shop-compressed-50pct.ksplat')) {
              filePath = path.resolve(import.meta.dirname || process.cwd(), 'public/milano.ksplat');
            }

            if (filePath && fs.existsSync(filePath)) {
              const stat = fs.statSync(filePath);
              const range = req.headers.range;

              res.setHeader('Access-Control-Allow-Origin', '*');
              res.setHeader('Accept-Ranges', 'bytes');
              res.setHeader('Content-Type', 'application/octet-stream');

              if (range) {
                const parts = range.replace(/bytes=/, '').split('-');
                const start = parseInt(parts[0], 10);
                const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
                const chunksize = (end - start) + 1;
                res.writeHead(206, {
                  'Content-Range': `bytes ${start}-${end}/${stat.size}`,
                  'Content-Length': chunksize,
                });
                const file = fs.createReadStream(filePath, { start, end });
                file.pipe(res);
                return;
              } else {
                res.writeHead(200, {
                  'Content-Length': stat.size,
                });
                const file = fs.createReadStream(filePath);
                file.pipe(res);
                return;
              }
            }
          }
          next();
        });
      }
    }
  ]
});
