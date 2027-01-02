'use strict';

const v = require('../../lib/validate');

const CAR_FIELDS = ['brand', 'model', 'year', 'price', 'isAvailable', 'features', 'addedAt'];
const TEST_DRIVE_FIELDS = [
  'carId',
  'customerName',
  'customerPhone',
  'scheduledAt',
  'durationMinutes',
  'isCompleted',
  'checklist'
];

function validateCar(body) {
  const obj = v.requireObject(body);
  v.allowKeys(obj, [...CAR_FIELDS, 'id']);
  return {
    brand: v.expectString(obj, 'brand', { min: 1, max: 60 }),
    model: v.expectString(obj, 'model', { min: 1, max: 60 }),
    year: v.expectNumber(obj, 'year', { min: 1950, max: 2100, integer: true }),
    price: v.expectNumber(obj, 'price', { min: 0, max: 100000000 }),
    isAvailable: v.expectBoolean(obj, 'isAvailable'),
    features: v.expectStringArray(obj, 'features'),
    addedAt: v.expectDate(obj, 'addedAt')
  };
}

function validateCarPatch(body) {
  const obj = v.requireObject(body);
  v.allowKeys(obj, [...CAR_FIELDS, 'id', 'toggleAvailability']);
  v.ensureNotEmptyPatch(obj);
  if (v.hasOwn(obj, 'toggleAvailability')) {
    v.expectTrue(obj, 'toggleAvailability');
  }
  return obj;
}

function applyCarPatch(existing, patch) {
  const merged = { ...existing };
  for (const field of CAR_FIELDS) {
    if (v.hasOwn(patch, field)) {
      merged[field] = patch[field];
    }
  }
  if (patch.toggleAvailability === true) {
    merged.isAvailable = !existing.isAvailable;
  }
  return validateCar(merged);
}

function validateTestDrive(body) {
  const obj = v.requireObject(body);
  v.allowKeys(obj, [...TEST_DRIVE_FIELDS, 'id']);
  return {
    carId: v.expectNumber(obj, 'carId', { min: 1, max: 1000000000, integer: true }),
    customerName: v.expectString(obj, 'customerName', { min: 2, max: 100 }),
    customerPhone: v.expectString(obj, 'customerPhone', { min: 5, max: 30 }),
    scheduledAt: v.expectDateTime(obj, 'scheduledAt'),
    durationMinutes: v.expectNumber(obj, 'durationMinutes', { min: 1, max: 1440, integer: true }),
    isCompleted: v.expectBoolean(obj, 'isCompleted'),
    checklist: v.expectStringArray(obj, 'checklist')
  };
}

function validateTestDrivePatch(body) {
  const obj = v.requireObject(body);
  v.allowKeys(obj, [...TEST_DRIVE_FIELDS, 'id', 'extendMinutes', 'toggleCompleted']);
  v.ensureNotEmptyPatch(obj);
  if (v.hasOwn(obj, 'extendMinutes')) {
    v.expectPositiveInteger(obj, 'extendMinutes');
  }
  if (v.hasOwn(obj, 'toggleCompleted')) {
    v.expectTrue(obj, 'toggleCompleted');
  }
  return obj;
}

function applyTestDrivePatch(existing, patch) {
  const merged = { ...existing };
  for (const field of TEST_DRIVE_FIELDS) {
    if (v.hasOwn(patch, field)) {
      merged[field] = patch[field];
    }
  }
  if (patch.toggleCompleted === true) {
    merged.isCompleted = !existing.isCompleted;
  }
  if (v.hasOwn(patch, 'extendMinutes')) {
    merged.durationMinutes = Number(existing.durationMinutes) + patch.extendMinutes;
  }
  return validateTestDrive(merged);
}

module.exports = {
  CAR_FIELDS,
  TEST_DRIVE_FIELDS,
  validateCar,
  validateCarPatch,
  applyCarPatch,
  validateTestDrive,
  validateTestDrivePatch,
  applyTestDrivePatch
};
