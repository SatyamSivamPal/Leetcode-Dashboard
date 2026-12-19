import https from 'node:https';

/** A small fetch that goes through an HTTP proxy. Certificates are still checked; redirects are never followed. */
export function proxyFetch(proxy) {
  const agent = new https.Agent({ keepAlive: true, proxyEnv: { HTTPS_PROXY: proxy } });
  return (url, { method = 'GET', headers = {}, body, signal }) => new Promise((resolve, reject) => {
    const req = https.request(url, { method, headers: body ? { ...headers, 'Content-Length': Buffer.byteLength(body) } : headers, agent, signal }, res => {
      const parts = [], all = () => Buffer.concat(parts);
      res.on('data', d => parts.push(d)).on('error', reject).on('end', () => resolve({
        ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, headers: { get: k => res.headers[k] ?? null },
        arrayBuffer: async () => all(), text: async () => all().toString('utf8'), json: async () => JSON.parse(all().toString('utf8')),
      }));
    });
    req.on('error', reject);
    req.end(body);
  });
}
