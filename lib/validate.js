'use strict';

const { HttpError } = require('../framework/http-error');

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function badRequest(message) {
  return new HttpError(400, message);
}

function hasOwn(obj, field) {
  return Object.prototype.hasOwnProperty.call(obj, field);
}

function requireObject(value, name = 'Request body') {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw badRequest(`${name} must be a JSON object`);
  }
  return value;
}

function allowKeys(obj, allowed) {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) {
      throw badRequest(`Unknown field: ${key}`);
    }
  }
  return obj;
}

function parseId(raw) {
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) {
    throw badRequest('Invalid id');
  }
  const id = Number(raw);
  if (!Number.isSafeInteger(id)) {
    throw badRequest('Invalid id');
  }
  return id;
}

function expectString(obj, field, { min = 1, max = 200 } = {}) {
  const value = obj[field];
  if (typeof value !== 'string') {
    throw badRequest(`Field "${field}" must be a string`);
  }
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw badRequest(`Field "${field}" must be between ${min} and ${max} characters`);
  }
  return trimmed;
}

function expectNumber(obj, field, { min = -Infinity, max = Infinity, integer = false } = {}) {
  const value = obj[field];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw badRequest(`Field "${field}" must be a number`);
  }
  if (integer && !Number.isInteger(value)) {
    throw badRequest(`Field "${field}" must be an integer`);
  }
  if (value < min || value > max) {
    throw badRequest(`Field "${field}" must be between ${min} and ${max}`);
  }
  return value;
}

function expectBoolean(obj, field) {
  const value = obj[field];
  if (typeof value !== 'boolean') {
    throw badRequest(`Field "${field}" must be a boolean`);
  }
  return value;
}

function validateDateString(value, field) {
  if (typeof value !== 'string') {
    throw badRequest(`Field "${field}" must be a date in YYYY-MM-DD format`);
  }
  const match = DATE_PATTERN.exec(value);
  if (!match) {
    throw badRequest(`Field "${field}" must be a date in YYYY-MM-DD format`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw badRequest(`Field "${field}" is not a valid date`);
  }
  return value;
}

function expectDate(obj, field) {
  return validateDateString(obj[field], field);
}

function expectDateTime(obj, field) {
  const value = obj[field];
  if (typeof value !== 'string' || !DATETIME_PATTERN.test(value) || Number.isNaN(Date.parse(value))) {
    throw badRequest(`Field "${field}" must be an ISO 8601 datetime`);
  }
  return value;
}

function expectStringArray(obj, field) {
  const value = obj[field];
  if (!Array.isArray(value)) {
    throw badRequest(`Field "${field}" must be an array of strings`);
  }
  return value.map((item, index) => {
    if (typeof item !== 'string' || item.trim().length === 0) {
      throw badRequest(`Field "${field}" item ${index} must be a non-empty string`);
    }
    return item.trim();
  });
}

function expectPositiveInteger(obj, field) {
  const value = obj[field];
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw badRequest(`Field "${field}" must be a positive integer`);
  }
  return value;
}

function expectTrue(obj, field) {
  if (obj[field] !== true) {
    throw badRequest(`Field "${field}" must be true`);
  }
  return true;
}

function ensureNotEmptyPatch(patch, ignoredKeys = ['id']) {
  const keys = Object.keys(patch).filter((key) => !ignoredKeys.includes(key));
  if (keys.length === 0) {
    throw badRequest('Patch body must contain at least one field');
  }
  return patch;
}

module.exports = {
  badRequest,
  hasOwn,
  requireObject,
  allowKeys,
  parseId,
  expectString,
  expectNumber,
  expectBoolean,
  validateDateString,
  expectDate,
  expectDateTime,
  expectStringArray,
  expectPositiveInteger,
  expectTrue,
  ensureNotEmptyPatch
};
