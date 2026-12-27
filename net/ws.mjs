// A small WebSocket server on Node's own modules (RFC 6455, text messages only). Nothing to install.
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
const MAX = 4096; // no honest message is anywhere near this

export function frame(op, body) {
  const b = Buffer.isBuffer(body) ? body : Buffer.from(body), n = b.length, h = n < 126 ? Buffer.alloc(2) : n < 65536 ? Buffer.alloc(4) : Buffer.alloc(10);
  h[0] = 0x80 | op; if (n < 126) h[1] = n; else if (n < 65536) { h[1] = 126; h.writeUInt16BE(n, 2); } else { h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([h, b]);
}
export class Socket extends EventEmitter {
  constructor(s) {
    super(); this.s = s; this.buf = Buffer.alloc(0); this.parts = []; this.open = true; this.max = MAX; this.seen = Date.now(); s.setNoDelay(true); s.setTimeout(0);
    s.on('data', d => { this.seen = Date.now(); this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d; try { this.read(); } catch { this.close(1002); } }); s.on('close', () => this.gone()); s.on('error', () => this.gone());
  }
  gone() { if (!this.open) return; this.open = false; this.emit('close'); this.s.destroy(); }
  send(text) { if (!this.open) return; if (this.s.writableLength > 262144) return this.close(1013); this.s.write(frame(1, text)); } // a hopelessly slow connection is dropped, not queued for ever
  ping() { if (this.open) this.s.write(frame(9, '')); }
  close(code = 1000) { if (!this.open) return; const b = Buffer.alloc(2); b.writeUInt16BE(code); try { this.s.end(frame(8, b)); } catch {} this.gone(); }
  read() {
    while (this.open && this.buf.length >= 2) {
      const a = this.buf[0], b = this.buf[1], op = a & 15, fin = a & 128; let n = b & 127, o = 2; if (a & 0x70 || !(b & 128)) return this.close(1002); // clients must mask
      if (n === 126) { if (this.buf.length < 4) return; n = this.buf.readUInt16BE(2); o = 4; } else if (n === 127) return this.close(1009);
      if (n > this.max) return this.close(1009); if (this.buf.length < o + 4 + n) return;
      const m = this.buf.subarray(o, o + 4), d = Buffer.from(this.buf.subarray(o + 4, o + 4 + n)); for (let i = 0; i < n; i++) d[i] ^= m[i & 3]; this.buf = this.buf.subarray(o + 4 + n);
      if (op === 8) return this.close(1000); if (op === 9) { if (n < 126) this.s.write(frame(10, d)); continue; } if (op === 10) continue; if (op === 2 || op > 2) return this.close(1003);
      this.parts.push(d); if (this.parts.reduce((t, p) => t + p.length, 0) > this.max) return this.close(1009); if (!fin) continue; const text = Buffer.concat(this.parts).toString('utf8'); this.parts = []; this.emit('message', text);
    }
  }
}
export function accept(req, socket) { // returns a Socket, or null after refusing
  const key = req.headers['sec-websocket-key'], no = () => { socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n', () => socket.destroy()); return null; };
  if (!key || req.headers['sec-websocket-version'] !== '13' || (req.headers.upgrade || '').toLowerCase() !== 'websocket') return no();
  let host = ''; try { host = new URL(req.headers.origin).host; } catch {} if (host !== req.headers.host) return no(); // only pages served by this game may connect
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`); return new Socket(socket);
}
