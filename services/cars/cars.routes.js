'use strict';

const path = require('node:path');
const { HttpError } = require('../../framework/http-error');
const { createJsonStore } = require('../../lib/json-store');
const { registerResource } = require('../../lib/resource-routes');
const {
  validateCar,
  validateCarPatch,
  applyCarPatch,
  validateTestDrive,
  validateTestDrivePatch,
  applyTestDrivePatch
} = require('./validation');

function registerCarsService(app, options = {}) {
  const dataDir = options.dataDir || __dirname;
  const carsStore = createJsonStore(path.join(dataDir, 'cars.json'));
  const testDrivesStore = createJsonStore(path.join(dataDir, 'testDrives.json'));

  async function assertCarExists(carId) {
    const car = await carsStore.find(carId);
    if (!car) {
      throw new HttpError(400, `Car with id ${carId} not found`);
    }
  }

  registerResource(app, {
    path: '/api/cars',
    store: carsStore,
    entityName: 'Car',
    validateFull: validateCar,
    validatePatch: validateCarPatch,
    applyPatch: applyCarPatch,
    beforeDelete: async ({ id }) => {
      const drives = await testDrivesStore.readAll();
      if (drives.some((drive) => drive.carId === id)) {
        throw new HttpError(409, 'Car has test drives');
      }
    }
  });

  registerResource(app, {
    path: '/api/test-drives',
    store: testDrivesStore,
    entityName: 'Test drive',
    validateFull: validateTestDrive,
    validatePatch: validateTestDrivePatch,
    applyPatch: async (existing, patch) => {
      const fields = applyTestDrivePatch(existing, patch);
      await assertCarExists(fields.carId);
      return fields;
    },
    beforeWrite: async ({ data }) => {
      await assertCarExists(data.carId);
    }
  });
}

module.exports = { registerCarsService };
