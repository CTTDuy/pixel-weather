import { createApp, loadFiles, loadPage } from './app.mjs';

const port = Number(process.env.PORT ?? 8461), host = process.env.HOST ?? '127.0.0.1';
const server = createApp({ html: loadPage(), files: loadFiles() });
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Cổng ${port} đang có chương trình khác dùng. Thử: PORT=8462 npm start` : e); process.exit(1); });
server.listen(port, host, () => console.log(`Mở http://${host}:${port}/`));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(() => process.exit(0)); server.closeAllConnections(); });
