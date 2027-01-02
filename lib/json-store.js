'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

function createJsonStore(filePath) {
  let queue = Promise.resolve();

  async function readAll() {
    let text;
    try {
      text = await fs.readFile(filePath, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') {
        return [];
      }
      throw err;
    }

    let data;
    try {
      data = JSON.parse(text);
    } catch (err) {
      throw new Error(`Cannot parse ${path.basename(filePath)}: ${err.message}`);
    }
    if (!Array.isArray(data)) {
      throw new Error(`${path.basename(filePath)} must contain a JSON array`);
    }
    return data;
  }

  async function writeAll(items) {
    const tmp = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    const text = JSON.stringify(items, null, 2) + '\n';
    try {
      await fs.writeFile(tmp, text, 'utf8');
      await fs.rename(tmp, filePath);
    } catch (err) {
      await fs.rm(tmp, { force: true }).catch(() => {});
      throw err;
    }
  }

  function mutate(mutator) {
    const run = queue.then(async () => {
      const items = await readAll();
      const result = await mutator(items);
      await writeAll(items);
      return result;
    });
    queue = run.catch(() => {});
    return run;
  }

  async function find(id) {
    const items = await readAll();
    return items.find((item) => item.id === id) || null;
  }

  return { filePath, readAll, writeAll, find, mutate };
}

module.exports = { createJsonStore };
