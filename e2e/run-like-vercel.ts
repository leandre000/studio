import { Server } from 'node:http';

/**
 * Runs the built API as Vercel does. Vercel keeps the server for itself when the program calls
 * `listen`, does not say that it is listening, and only answers requests once the program has
 * run to its end.
 */
// eslint-disable-next-line @typescript-eslint/unbound-method -- called with its server below
const { listen } = Server.prototype;
const found: Server[] = [];
Server.prototype.listen = function (this: Server) {
  found.push(this);
  return this;
};

const program = new URL('../apps/api/dist/main.js', import.meta.url);
await import(program.href);

const [server] = found;
if (!server) throw new Error('The API did not start a server');
listen.call(server, Number(process.env['PORT']));
