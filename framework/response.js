'use strict';

class Response {
  constructor(raw) {
    this.raw = raw;
  }

  get statusCode() {
    return this.raw.statusCode;
  }

  set statusCode(code) {
    this.raw.statusCode = code;
  }

  get writableEnded() {
    return this.raw.writableEnded;
  }

  get headersSent() {
    return this.raw.headersSent;
  }

  status(code) {
    this.raw.statusCode = code;
    return this;
  }

  set(name, value) {
    this.raw.setHeader(name, value);
    return this;
  }

  json(data) {
    const serialized = JSON.stringify(data);
    const body = serialized === undefined ? 'null' : serialized;
    this.raw.setHeader('Content-Type', 'application/json; charset=utf-8');
    this.raw.setHeader('Content-Length', Buffer.byteLength(body));
    this.raw.end(body);
    return this;
  }

  send(data) {
    if (data === undefined || data === null) {
      this.raw.end();
      return this;
    }
    if (Buffer.isBuffer(data)) {
      this.raw.setHeader('Content-Type', 'application/octet-stream');
      this.raw.setHeader('Content-Length', data.length);
      this.raw.end(data);
      return this;
    }
    if (typeof data === 'object') {
      return this.json(data);
    }
    const text = String(data);
    this.raw.setHeader('Content-Type', 'text/plain; charset=utf-8');
    this.raw.setHeader('Content-Length', Buffer.byteLength(text));
    this.raw.end(text);
    return this;
  }

  end(data) {
    this.raw.end(data);
    return this;
  }
}

module.exports = { Response };
