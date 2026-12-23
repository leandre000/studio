import { expect, it } from 'vitest';
import { timeLeft } from './review.ts';

it.each([
  [1260, '21 h'],
  [301, '5 h'],
  [280, '4 h 40 m'],
  [120, '2 h'],
  [80, '1 h 20 m'],
  [9, '9 m'],
  [0, '0 m'],
  [-1, '1 m late'],
  [-600, '10 h late'],
])('[FR-REV-002] says how long %i minutes are', (minutes, text) => {
  expect(timeLeft(minutes)).toBe(text);
});
