import { expect, it } from 'vitest';
import { fileTypeOf } from './evidence.ts';

it('[FR-EVD-004] [FR-EVD-011] reads the type from the name', () => {
  expect(fileTypeOf('Transect B.CSV')).toBe('csv');
  expect(fileTypeOf('photo.jpeg')).toBe('jpg');
  expect(fileTypeOf('slides.pptx')).toBe('pptx');
  for (const name of ['a.exe', 'a.pptm', 'a.docm', 'a.xlsm', 'a.svg', 'a.html', 'a.js', 'csv']) {
    expect(fileTypeOf(name), name).toBeUndefined();
  }
  expect(fileTypeOf('photo.jpg.exe')).toBeUndefined();
});
