'use strict';

const http = require('node:http');
const { HttpError } = require('./http-error');
const { Request } = require('./request');
const { Response } = require('./response');
const { Router } = require('./router');

class App {
  constructor() {
    this.router = new Router();
    this.middlewares = [];
    this.errorHandlers = [];
  }

  use(fn) {
    if (typeof fn !== 'function') {
      throw new TypeError('Middleware must be a function');
    }
    if (fn.length === 4) {
      this.errorHandlers.push(fn);
    } else {
      this.middlewares.push(fn);
    }
    return this;
  }

  get(path, handler) {
    this.router.add('GET', path, handler);
    return this;
  }

  post(path, handler) {
    this.router.add('POST', path, handler);
    return this;
  }

  put(path, handler) {
    this.router.add('PUT', path, handler);
    return this;
  }

  patch(path, handler) {
    this.router.add('PATCH', path, handler);
    return this;
  }

  delete(path, handler) {
    this.router.add('DELETE', path, handler);
    return this;
  }

  listen(port, callback) {
    const server = http.createServer((rawReq, rawRes) => {
      this.handle(rawReq, rawRes);
    });
    server.listen(port, callback);
    return server;
  }

  async handle(rawReq, rawRes) {
    let req;
    let res;

    try {
      req = new Request(rawReq);
      res = new Response(rawRes);

      if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
        await req.parseBody();
      }

      let stopped = false;
      let failure;

      const dispatch = async (index) => {
        if (failure) {
          return;
        }
        const middleware = this.middlewares[index];
        if (!middleware) {
          try {
            await this.dispatchRoute(req, res);
          } catch (err) {
            failure = err;
          }
          return;
        }

        let nextCalled = false;
        const next = (err) => {
          nextCalled = true;
          if (err) {
            failure = err;
            return Promise.resolve();
          }
          return dispatch(index + 1);
        };

        try {
          await middleware(req, res, next);
        } catch (err) {
          if (!failure) {
            failure = err;
          }
          return;
        }

        if (!nextCalled && !res.writableEnded) {
          stopped = true;
        }
      };

      await dispatch(0);

      if (failure) {
        throw failure;
      }
      if (stopped || res.writableEnded) {
        return;
      }
    } catch (err) {
      if (res) {
        await this.handleError(err, req, res);
      } else {
        rawRes.statusCode = 500;
        rawRes.end('Internal Server Error');
      }
    }
  }

  async dispatchRoute(req, res) {
    const route = this.router.match(req.method, req.path);
    if (!route) {
      throw new HttpError(404, 'Not Found');
    }

    req.params = route.params;
    await route.handler(req, res);

    if (!res.writableEnded) {
      res.status(204).end();
    }
  }

  async handleError(error, req, res) {
    let index = 0;
    let current = error;

    while (index < this.errorHandlers.length) {
      const handler = this.errorHandlers[index++];
      let nextCalled = false;
      let nextError;

      const next = (err) => {
        nextCalled = true;
        if (err) {
          nextError = err;
        }
        return Promise.resolve();
      };

      try {
        await handler(current, req, res, next);
      } catch (err) {
        current = err;
        continue;
      }

      if (res.writableEnded) {
        return;
      }
      if (nextCalled) {
        if (nextError) {
          current = nextError;
        }
        continue;
      }
    }

    if (res.writableEnded) {
      return;
    }
    if (res.headersSent) {
      res.raw.destroy();
      return;
    }

    const status = current instanceof HttpError ? current.status : 500;
    const message = current instanceof HttpError ? current.message : 'Internal Server Error';
    if (status >= 500) {
      console.error(current);
    }
    res.status(status).json({ error: message });
  }
}

module.exports = { App };
