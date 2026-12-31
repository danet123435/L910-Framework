'use strict';

const { HttpError } = require('./http-error');

function splitPath(pathname) {
  return String(pathname || '/').split('/').filter(Boolean);
}

class Router {
  constructor() {
    this.routes = [];
  }

  add(method, path, handler) {
    if (typeof handler !== 'function') {
      throw new TypeError('Route handler must be a function');
    }
    if (typeof path !== 'string' || !path.startsWith('/')) {
      throw new TypeError('Route path must start with "/"');
    }
    this.routes.push({
      method: String(method).toUpperCase(),
      parts: splitPath(path),
      handler
    });
    return this;
  }

  match(method, pathname) {
    const upperMethod = String(method).toUpperCase();
    const parts = splitPath(pathname);

    for (const route of this.routes) {
      if (route.method !== upperMethod || route.parts.length !== parts.length) {
        continue;
      }

      const params = {};
      let matched = true;

      for (let i = 0; i < route.parts.length; i++) {
        const pattern = route.parts[i];
        if (pattern.startsWith(':')) {
          let decoded;
          try {
            decoded = decodeURIComponent(parts[i]);
          } catch {
            throw new HttpError(400, 'Invalid URL encoding');
          }
          params[pattern.slice(1)] = decoded;
        } else if (pattern !== parts[i]) {
          matched = false;
          break;
        }
      }

      if (matched) {
        return { handler: route.handler, params };
      }
    }

    return null;
  }
}

module.exports = { Router, splitPath };
