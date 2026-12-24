# Accessibility check

Against WCAG 2.2, level AA (NFR-USE-001). Checked on **23 December 2026** by Claude, with tools and in browsers. **No person who uses a screen reader has tried the studio yet.** That has to happen before the pilot, because tools find only some of the problems.

## What was checked, and how

| What                                    | How                                                                                                                                                            | Result                                               |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Names, roles, contrast, headings, forms | axe looks at every page that a journey opens, on every change                                                                                                  | No findings                                          |
| Buttons and links of 48 px on touch     | Measured on the same pages (NFR-USE-005)                                                                                                                       | All are                                              |
| Light, dark and Calm mode               | The parts are checked in each look. Contrast is checked in both themes                                                                                         | No findings                                          |
| 360 px wide, and 320 px (zoom of 400%)  | The main pages are opened and must not scroll sideways (NFR-USE-004)                                                                                           | None does                                            |
| Keyboard only                           | On the review queue: "Skip to the page" is the first stop and leads to the page, and the next stop can be seen. The other pages use the same menu and controls | Works. **No whole journey was done without a mouse** |
| High-contrast colours of Windows        | Looked at in screenshots of the main pages                                                                                                                     | Two problems found and repaired, see below           |
| Less movement                           | The setting of the device, or "Less movement" under You, stops animations                                                                                      | Works                                                |
| Status not by colour alone              | Every status has a word and a sign (NFR-USE-003)                                                                                                               | Holds                                                |
| PDF of a paper                          | Has tags, a title and a language                                                                                                                               | Not tried with a screen reader                       |

## What was found and repaired

1. There was no way to skip the menu with the keyboard. "Skip to the page" is there now.
2. In high-contrast colours, the thumb of a switch that is on could not be seen, and the skip link had no background.
3. An address that does not exist showed a page without the menu. It has one now.

## Still open

- **A try with NVDA and with TalkBack**, by somebody who uses one every day: signing in, writing, adding evidence, reading feedback, and the class screen.
- A whole journey with the keyboard alone, as a student and as a reviewer.
- Words added by staff. The builder cannot tell whether the description of a picture is a good one.
- The studio is in English only.
