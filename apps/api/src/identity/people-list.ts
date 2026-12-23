import { COURSE_CODES, type CourseCode, type Role } from '@studio/shared';
import { z } from 'zod';
import type { FieldError } from '../problem.ts';

const MAX_INVITED_AT_ONCE = 200;

export interface NewPerson {
  email: string;
  fullName: string;
  roles: Role[];
  courses: CourseCode[];
}

/** Administrators are invited one at a time, so that a slip in a file cannot make one. */
const ROLE_WORDS: ReadonlyMap<string, Role> = new Map([
  ['student', 'student'],
  ['reviewer', 'reviewer'],
  ['course lead', 'course_lead'],
  ['course_lead', 'course_lead'],
  ['funder', 'funder'],
]);

const email = z.email().max(254);

/** The cells of a CSV file (RFC 4180), with the line each row starts on. */
function readCsv(text: string, separator: string): { line: number; cells: string[] }[] {
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = '';
  let isQuoted = false;
  let line = 1;
  let start = 1;
  const endRow = () => {
    cells.push(cell.trim());
    if (cells.some((value) => value !== '')) rows.push({ line: start, cells });
    cells = [];
    cell = '';
  };
  for (let at = 0; at < text.length; at++) {
    const letter = text.charAt(at);
    if (letter === '\n') line++;
    if (isQuoted) {
      if (letter !== '"') cell += letter;
      else if (text.charAt(at + 1) === '"') cell += text.charAt(++at);
      else isQuoted = false;
    } else if (letter === '"' && cell.trim() === '') {
      isQuoted = true;
      cell = '';
    } else if (letter === separator) {
      cells.push(cell.trim());
      cell = '';
    } else if (letter === '\n') {
      endRow();
      start = line;
    } else {
      cell += letter;
    }
  }
  endRow();
  return rows;
}

/**
 * Reads a list with the columns name, email, role and, for students, courses. Every problem is
 * named with its line, so that one look at the file is enough to mend it (FR-ADM-004).
 */
export function readPeople(
  csv: string,
  hasCohort: boolean,
): { people: NewPerson[]; problems: FieldError[] } {
  const text = csv.replace(/^\uFEFF/, '').replaceAll(/\r\n?/g, '\n');
  // Excel writes a semicolon where the comma is the decimal sign.
  const [firstLine = ''] = text.split('\n', 1);
  const [head, ...rows] = readCsv(text, firstLine.includes(';') ? ';' : ',');
  const titles = head?.cells.map((title) => title.toLowerCase()) ?? [];
  const wholeFile = (message: string) => ({
    people: [],
    problems: [{ field: 'body.csv', message }],
  });
  if (!['name', 'email', 'role'].every((title) => titles.includes(title))) {
    return wholeFile('The first line has to name the columns: name, email, role, courses');
  }
  if (rows.length === 0) return wholeFile('There is nobody in this file');
  if (rows.length > MAX_INVITED_AT_ONCE) {
    return wholeFile(`This is more than ${MAX_INVITED_AT_ONCE} people. Please split the file`);
  }

  const people: NewPerson[] = [];
  const problems: FieldError[] = [];
  const seen = new Set<string>();
  for (const { line, cells } of rows) {
    const cellOf = (title: string) => cells[titles.indexOf(title)] ?? '';
    const refuse = (message: string) => {
      problems.push({ field: `body.csv.${line}`, message: `Line ${line}: ${message}` });
    };
    const fullName = cellOf('name');
    const address = cellOf('email');
    const role = ROLE_WORDS.get(cellOf('role').toLowerCase());
    const named =
      cellOf('courses')
        .toUpperCase()
        .match(/RES ?\d+/g) ?? [];
    const codes = [...new Set(named.map((code) => code.replace(/^RES ?/, 'RES ')))];
    const courses = COURSE_CODES.filter((code) => codes.includes(code));

    if (fullName === '' || fullName.length > 200) refuse('the name is missing or too long');
    if (!email.safeParse(address).success) refuse('the email address is not complete');
    else if (seen.has(address.toLowerCase())) refuse('this email address is in the file twice');
    if (!role) refuse('the role has to be student, reviewer, course lead or funder');
    if (courses.length !== codes.length) refuse('there is no course with that code');
    if (hasCohort && role === 'student' && codes.length === 0) {
      refuse('a student in a cohort needs a course, such as RES 101');
    }
    seen.add(address.toLowerCase());
    if (role) people.push({ email: address, fullName, roles: [role], courses });
  }
  return { people, problems };
}
