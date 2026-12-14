import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

function daraDevServerPlugin(singleOrigin: boolean): Plugin {
    return {
        name: 'dara-dev-server',
        apply: 'serve',
        configureServer(server) {
            server.middlewares.use('/__dara__/dev-server-info', (_request, response) => {
                const info = process.env.VITE_DARA_DEV_SERVER_INFO;

                if (!info) {
                    response.statusCode = 503;
                    response.end();
                    return;
                }

                response.setHeader('Content-Type', 'application/json');
                response.end(JSON.stringify({ info, single_origin: singleOrigin }));
            });
        },
    };
}

export default defineConfig(({ command }) => {
    const devServerProtocol = process.env.VITE_SERVER_PROTOCOL ?? 'http';
    const devServerHost = process.env.VITE_SERVER_HOST ?? 'localhost';
    const devServerPort = Number.parseInt(process.env.VITE_SERVER_PORT ?? '3000', 10);
    const publicUrl = new URL(
        process.env.VITE_SERVER_ORIGIN ?? `${devServerProtocol}://${devServerHost}:${devServerPort}`
    );
    const singleOrigin = command === 'serve' && process.env.DARA_DEV_SINGLE_ORIGIN === 'true';
    const devServerOrigin = singleOrigin ? undefined : publicUrl.origin;
    const allowedOrigins = JSON.parse(process.env.VITE_SERVER_ALLOWED_ORIGINS ?? '[]') as string[];

    return {
        // Dev assets must stay under /static/ even though production asset URLs are resolved at runtime.
        base: command === 'serve' ? `${devServerOrigin ?? ''}/static/` : '',
        plugins: [
            daraDevServerPlugin(singleOrigin),
            react({
                jsxRuntime: 'classic',
            }),
        ],
        publicDir: false,
        build: {
            outDir: '$$output$$',
            assetsDir: '',
            manifest: 'manifest.json',
            rolldownOptions: {
                input: './_entry.tsx',
            },
        },
        experimental: {
            renderBuiltUrl(filename, { hostType }) {
                if (hostType !== 'css') {
                    return { runtime: `window.__toDaraUrl(${JSON.stringify(filename)})` };
                }
                return { relative: true };
            },
        },
        server: {
            // Root of assets served in DEV mode
            origin: devServerOrigin,
            port: devServerPort,
            host: process.env.VITE_SERVER_BIND_HOST ?? 'localhost',
            strictPort: true,
            // Keep Vite modules, its HMR socket and the project handshake local.
            // Preserve the incoming Host so backend redirects use the public origin.
            proxy: singleOrigin
                ? {
                      '^/(?!static/|__dara__/dev-server-info(?:[/?]|$))': {
                          target: process.env.DARA_DEV_BACKEND_URL,
                          ws: true,
                      },
                  }
                : undefined,
            allowedHosts: process.env.VITE_SERVER_ORIGIN ? [publicUrl.hostname] : [],
            cors: allowedOrigins.length > 0 ? { origin: allowedOrigins } : undefined,
            ws: process.env.VITE_SERVER_ORIGIN
                ? {
                      host: publicUrl.hostname,
                      protocol: publicUrl.protocol === 'https:' ? 'wss' : 'ws',
                      clientPort: Number(publicUrl.port || (publicUrl.protocol === 'https:' ? 443 : 80)),
                  }
                : undefined,
            fs: {
                strict: false,
            },
        },
        worker: {
            format: 'es',
        },
    };
});
