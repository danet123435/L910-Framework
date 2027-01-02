'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { App } = require('../framework/app');
const { registerCarsService } = require('../services/cars/cars.routes');

const SERVICE_DIR = path.join(__dirname, '..', 'services', 'cars');

async function createEnv() {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'l910-cars-'));
  for (const file of ['cars.json', 'testDrives.json']) {
    await fsp.copyFile(path.join(SERVICE_DIR, file), path.join(dir, file));
  }

  const app = new App();
  registerCarsService(app, { dataDir: dir });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });

  return {
    dir,
    base: `http://127.0.0.1:${server.address().port}`,
    async readJson(file) {
      return JSON.parse(await fsp.readFile(path.join(dir, file), 'utf8'));
    },
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await fsp.rm(dir, { recursive: true, force: true });
    }
  };
}

async function request(base, method, urlPath, body) {
  const options = { method, headers: {} };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const res = await fetch(base + urlPath, options);
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = text;
  }
  return { status: res.status, data, headers: res.headers };
}

const NEW_CAR = {
  brand: 'Lada',
  model: 'Vesta',
  year: 2024,
  price: 1200000,
  isAvailable: true,
  features: ['ESP'],
  addedAt: '2025-02-01'
};

test('cars: list, get by id and errors', async () => {
  const env = await createEnv();
  try {
    const list = await request(env.base, 'GET', '/api/cars');
    assert.equal(list.status, 200);
    assert.equal(list.data.length, 5);
    assert.equal(list.data[0].brand, 'Toyota');

    const one = await request(env.base, 'GET', '/api/cars/1');
    assert.equal(one.status, 200);
    assert.equal(one.data.model, 'Camry');
    assert.ok(Array.isArray(one.data.features));

    const missing = await request(env.base, 'GET', '/api/cars/999');
    assert.equal(missing.status, 404);
    assert.deepEqual(missing.data, { error: 'Car not found' });

    const badId = await request(env.base, 'GET', '/api/cars/abc');
    assert.equal(badId.status, 400);
    assert.deepEqual(badId.data, { error: 'Invalid id' });
  } finally {
    await env.close();
  }
});

test('cars: create validates input and persists to file', async () => {
  const env = await createEnv();
  try {
    const created = await request(env.base, 'POST', '/api/cars', NEW_CAR);
    assert.equal(created.status, 201);
    assert.equal(created.data.id, 6);
    assert.equal(created.data.brand, 'Lada');

    const stored = await env.readJson('cars.json');
    assert.equal(stored.length, 6);
    assert.equal(stored[5].id, 6);
    assert.equal(stored[5].model, 'Vesta');

    const unknown = await request(env.base, 'POST', '/api/cars', { ...NEW_CAR, color: 'red' });
    assert.equal(unknown.status, 400);
    assert.deepEqual(unknown.data, { error: 'Unknown field: color' });

    const missingField = { ...NEW_CAR };
    delete missingField.isAvailable;
    const missing = await request(env.base, 'POST', '/api/cars', missingField);
    assert.equal(missing.status, 400);
    assert.match(missing.data.error, /isAvailable/);

    const badType = await request(env.base, 'POST', '/api/cars', { ...NEW_CAR, year: '2024' });
    assert.equal(badType.status, 400);

    const invalidJson = await request(env.base, 'POST', '/api/cars', '{broken');
    assert.equal(invalidJson.status, 400);
    assert.deepEqual(invalidJson.data, { error: 'Invalid JSON' });

    const arrayBody = await request(env.base, 'POST', '/api/cars', '[1,2,3]');
    assert.equal(arrayBody.status, 400);
    assert.deepEqual(arrayBody.data, { error: 'Request body must be a JSON object' });

    const afterErrors = await env.readJson('cars.json');
    assert.equal(afterErrors.length, 6);
  } finally {
    await env.close();
  }
});

test('cars: put replaces entity and patch is non-idempotent', async () => {
  const env = await createEnv();
  try {
    const replacement = {
      brand: 'Volkswagen',
      model: 'Polo Plus',
      year: 2022,
      price: 1590000,
      isAvailable: false,
      features: ['климат-контроль'],
      addedAt: '2024-04-02'
    };
    const replaced = await request(env.base, 'PUT', '/api/cars/2', replacement);
    assert.equal(replaced.status, 200);
    assert.equal(replaced.data.id, 2);
    assert.equal(replaced.data.model, 'Polo Plus');
    assert.equal(replaced.data.isAvailable, false);

    const stored = await env.readJson('cars.json');
    assert.equal(stored.find((car) => car.id === 2).model, 'Polo Plus');

    const putMissing = await request(env.base, 'PUT', '/api/cars/999', replacement);
    assert.equal(putMissing.status, 404);
    const putInvalid = await request(env.base, 'PUT', '/api/cars/2', { brand: 'X' });
    assert.equal(putInvalid.status, 400);

    const patched = await request(env.base, 'PATCH', '/api/cars/1', { price: 2790000 });
    assert.equal(patched.status, 200);
    assert.equal(patched.data.price, 2790000);
    assert.equal(patched.data.brand, 'Toyota');
    assert.equal(patched.data.year, 2022);

    const badPatch = await request(env.base, 'PATCH', '/api/cars/1', { year: '2020' });
    assert.equal(badPatch.status, 400);
    const unknownPatch = await request(env.base, 'PATCH', '/api/cars/1', { color: 'red' });
    assert.equal(unknownPatch.status, 400);
    assert.deepEqual(unknownPatch.data, { error: 'Unknown field: color' });
    const emptyPatch = await request(env.base, 'PATCH', '/api/cars/1', {});
    assert.equal(emptyPatch.status, 400);
    assert.deepEqual(emptyPatch.data, { error: 'Patch body must contain at least one field' });
    const badToggle = await request(env.base, 'PATCH', '/api/cars/1', { toggleAvailability: false });
    assert.equal(badToggle.status, 400);

    const firstToggle = await request(env.base, 'PATCH', '/api/cars/1', { toggleAvailability: true });
    assert.equal(firstToggle.status, 200);
    assert.equal(firstToggle.data.isAvailable, false);
    const secondToggle = await request(env.base, 'PATCH', '/api/cars/1', { toggleAvailability: true });
    assert.equal(secondToggle.status, 200);
    assert.equal(secondToggle.data.isAvailable, true);
  } finally {
    await env.close();
  }
});

test('cars: delete removes entity and protects referenced cars', async () => {
  const env = await createEnv();
  try {
    const deleted = await request(env.base, 'DELETE', '/api/cars/4');
    assert.equal(deleted.status, 200);
    assert.deepEqual(deleted.data, { message: 'Car deleted' });

    const stored = await env.readJson('cars.json');
    assert.equal(stored.length, 4);
    assert.equal(stored.some((car) => car.id === 4), false);

    const missing = await request(env.base, 'GET', '/api/cars/4');
    assert.equal(missing.status, 404);
    const deleteAgain = await request(env.base, 'DELETE', '/api/cars/4');
    assert.equal(deleteAgain.status, 404);

    const conflict = await request(env.base, 'DELETE', '/api/cars/1');
    assert.equal(conflict.status, 409);
    assert.deepEqual(conflict.data, { error: 'Car has test drives' });

    const files = await fsp.readdir(env.dir);
    assert.deepEqual(files.filter((file) => file.endsWith('.tmp')), []);
  } finally {
    await env.close();
  }
});

test('test drives: crud, car reference and non-idempotent patch', async () => {
  const env = await createEnv();
  try {
    const list = await request(env.base, 'GET', '/api/test-drives');
    assert.equal(list.status, 200);
    assert.equal(list.data.length, 4);

    const one = await request(env.base, 'GET', '/api/test-drives/1');
    assert.equal(one.status, 200);
    assert.equal(one.data.customerName, 'Иванов Алексей');
    const missing = await request(env.base, 'GET', '/api/test-drives/999');
    assert.equal(missing.status, 404);
    assert.deepEqual(missing.data, { error: 'Test drive not found' });

    const newDrive = {
      carId: 2,
      customerName: 'Новиков Иван',
      customerPhone: '+7 900 000-00-00',
      scheduledAt: '2025-03-01T12:00:00.000Z',
      durationMinutes: 30,
      isCompleted: false,
      checklist: ['документы проверены']
    };
    const created = await request(env.base, 'POST', '/api/test-drives', newDrive);
    assert.equal(created.status, 201);
    assert.equal(created.data.id, 5);
    assert.equal(created.data.carId, 2);

    const badCar = await request(env.base, 'POST', '/api/test-drives', { ...newDrive, carId: 999 });
    assert.equal(badCar.status, 400);
    assert.deepEqual(badCar.data, { error: 'Car with id 999 not found' });

    const badDate = await request(env.base, 'POST', '/api/test-drives', { ...newDrive, scheduledAt: '01.03.2025 12:00' });
    assert.equal(badDate.status, 400);

    const replacement = { ...newDrive, carId: 1, customerName: 'Петрова Мария', isCompleted: true };
    const replaced = await request(env.base, 'PUT', '/api/test-drives/2', replacement);
    assert.equal(replaced.status, 200);
    assert.equal(replaced.data.id, 2);
    assert.equal(replaced.data.customerName, 'Петрова Мария');

    const putBadCar = await request(env.base, 'PUT', '/api/test-drives/2', { ...replacement, carId: 999 });
    assert.equal(putBadCar.status, 400);

    const extended = await request(env.base, 'PATCH', '/api/test-drives/1', { extendMinutes: 15 });
    assert.equal(extended.status, 200);
    assert.equal(extended.data.durationMinutes, 45);
    const extendedAgain = await request(env.base, 'PATCH', '/api/test-drives/1', { extendMinutes: 15 });
    assert.equal(extendedAgain.status, 200);
    assert.equal(extendedAgain.data.durationMinutes, 60);

    const toggled = await request(env.base, 'PATCH', '/api/test-drives/1', { toggleCompleted: true });
    assert.equal(toggled.status, 200);
    assert.equal(toggled.data.isCompleted, false);
    const toggledAgain = await request(env.base, 'PATCH', '/api/test-drives/1', { toggleCompleted: true });
    assert.equal(toggledAgain.status, 200);
    assert.equal(toggledAgain.data.isCompleted, true);

    const zeroExtend = await request(env.base, 'PATCH', '/api/test-drives/1', { extendMinutes: 0 });
    assert.equal(zeroExtend.status, 400);
    const badPatchCar = await request(env.base, 'PATCH', '/api/test-drives/1', { carId: 999 });
    assert.equal(badPatchCar.status, 400);
    const emptyPatch = await request(env.base, 'PATCH', '/api/test-drives/1', {});
    assert.equal(emptyPatch.status, 400);

    const deleted = await request(env.base, 'DELETE', '/api/test-drives/4');
    assert.equal(deleted.status, 200);
    assert.deepEqual(deleted.data, { message: 'Test drive deleted' });
    const deletedAgain = await request(env.base, 'DELETE', '/api/test-drives/4');
    assert.equal(deletedAgain.status, 404);

    const stored = await env.readJson('testDrives.json');
    assert.equal(stored.some((drive) => drive.id === 4), false);
    assert.equal(stored.find((drive) => drive.id === 1).durationMinutes, 60);

    const files = await fsp.readdir(env.dir);
    assert.deepEqual(files.filter((file) => file.endsWith('.tmp')), []);
  } finally {
    await env.close();
  }
});
