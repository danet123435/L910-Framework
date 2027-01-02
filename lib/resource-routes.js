'use strict';

const { HttpError } = require('../framework/http-error');
const { parseId } = require('./validate');

function nextId(items) {
  return items.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
}

function registerResource(app, options) {
  const {
    path,
    store,
    entityName,
    validateFull,
    validatePatch,
    applyPatch,
    beforeWrite,
    beforeDelete
  } = options;

  app.get(path, async (req, res) => {
    res.json(await store.readAll());
  });

  app.get(`${path}/:id`, async (req, res) => {
    const id = parseId(req.params.id);
    const record = await store.find(id);
    if (!record) {
      throw new HttpError(404, `${entityName} not found`);
    }
    res.json(record);
  });

  app.post(path, async (req, res) => {
    const data = validateFull(req.body);
    const record = await store.mutate(async (items) => {
      if (beforeWrite) {
        await beforeWrite({ data, id: null, items, mode: 'create' });
      }
      const created = { id: nextId(items), ...data };
      items.push(created);
      return created;
    });
    res.status(201).json(record);
  });

  app.put(`${path}/:id`, async (req, res) => {
    const id = parseId(req.params.id);
    const data = validateFull(req.body);
    const record = await store.mutate(async (items) => {
      const index = items.findIndex((item) => item.id === id);
      if (index === -1) {
        throw new HttpError(404, `${entityName} not found`);
      }
      if (beforeWrite) {
        await beforeWrite({ data, id, items, mode: 'update' });
      }
      const updated = { id, ...data };
      items[index] = updated;
      return updated;
    });
    res.json(record);
  });

  app.patch(`${path}/:id`, async (req, res) => {
    const id = parseId(req.params.id);
    const patch = validatePatch(req.body);
    const record = await store.mutate(async (items) => {
      const index = items.findIndex((item) => item.id === id);
      if (index === -1) {
        throw new HttpError(404, `${entityName} not found`);
      }
      const fields = await applyPatch(items[index], patch, { id, items });
      const updated = { id, ...fields };
      items[index] = updated;
      return updated;
    });
    res.json(record);
  });

  app.delete(`${path}/:id`, async (req, res) => {
    const id = parseId(req.params.id);
    const message = await store.mutate(async (items) => {
      const index = items.findIndex((item) => item.id === id);
      if (index === -1) {
        throw new HttpError(404, `${entityName} not found`);
      }
      if (beforeDelete) {
        await beforeDelete({ id, items });
      }
      items.splice(index, 1);
      return `${entityName} deleted`;
    });
    res.json({ message });
  });
}

module.exports = { registerResource, nextId };
