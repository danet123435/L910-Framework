'use strict';

const { HttpError } = require('./http-error');

const MAX_BODY_BYTES = 1024 * 1024;

class Request {
  constructor(raw) {
    this.raw = raw;
    this.method = raw.method || 'GET';
    this.url = raw.url || '/';
    this.headers = raw.headers || {};

    let parsed;
    try {
      parsed = new URL(this.url, 'http://localhost');
    } catch {
      throw new HttpError(400, 'Bad Request');
    }

    this.path = parsed.pathname;
    this.query = Object.fromEntries(parsed.searchParams.entries());
    this.params = {};
    this.body = undefined;
  }

  async parseBody(limit = MAX_BODY_BYTES) {
    const chunks = [];
    let size = 0;

    for await (const chunk of this.raw) {
      size += chunk.length;
      if (size > limit) {
        throw new HttpError(413, 'Payload Too Large');
      }
      chunks.push(chunk);
    }

    if (size === 0) {
      this.body = undefined;
      return this.body;
    }

    const text = Buffer.concat(chunks).toString('utf8');
    if (text.trim() === '') {
      this.body = undefined;
      return this.body;
    }

    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new HttpError(400, 'Invalid JSON');
    }

    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      throw new HttpError(400, 'Request body must be a JSON object');
    }

    this.body = data;
    return this.body;
  }
}

module.exports = { Request, MAX_BODY_BYTES };
