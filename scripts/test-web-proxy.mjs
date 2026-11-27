// Test-only second frontend origin: HTTP uses the normal web/API service,
// while Socket.IO upgrades reach a separate API process on port 3002.
import http from 'node:http';
import net from 'node:net';
const server = http.createServer((request, response) => {
  const proxy = http.request(
    {
      hostname: '127.0.0.1',
      port: 3100,
      path: request.url,
      method: request.method,
      headers: request.headers,
    },
    (upstream) => {
      response.writeHead(upstream.statusCode ?? 502, upstream.headers);
      upstream.pipe(response);
    },
  );
  proxy.on('error', () => {
    response.writeHead(502);
    response.end('Test frontend unavailable');
  });
  request.pipe(proxy);
});
server.on('upgrade', (request, socket, head) => {
  const upstream = net.connect(3002, '127.0.0.1', () => {
    const headers = request.rawHeaders.reduce(
      (lines, value, index, array) =>
        index % 2 === 0 ? [...lines, `${value}: ${array[index + 1]}`] : lines,
      [],
    );
    upstream.write(
      `${request.method} ${request.url} HTTP/${request.httpVersion}\r\n${headers.join('\r\n')}\r\n\r\n`,
    );
    if (head.length) upstream.write(head);
    socket.pipe(upstream);
    upstream.pipe(socket);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
  socket.on('close', () => upstream.destroy());
  upstream.on('close', () => socket.destroy());
});
server.listen(3200, '127.0.0.1');
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    server.close();
    server.closeAllConnections();
  });
