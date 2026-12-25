import {
  DEFAULT_SETTINGS,
  LOGO,
  type EditableEmail,
  type EmailWording,
  type StudioSettings,
} from '@studio/shared';
import type { EmailTemplates } from '../outbox.ts';

export interface EmailText {
  subject: string;
  text: string;
  html: string;
}

interface Content {
  subject: string;
  paragraphs: string[];
  button?: { label: string; link: string };
}

const NOT_YOU = 'If this was not you, change your password and tell your administrator.';
const IGNORE = 'If you did not ask for this, you can ignore this email.';

/** Everyone is in Rwanda, and an email cannot know where it is read. */
const when = (at: string): string =>
  `${new Date(at).toLocaleString('en-GB', {
    timeZone: 'Africa/Kigali',
    dateStyle: 'long',
    timeStyle: 'short',
  })} (Kigali time)`;

const CONTENT: {
  [T in keyof EmailTemplates]: (data: EmailTemplates[T], targetHours?: number) => Content;
} = {
  invitation: ({ link }) => ({
    subject: 'You are invited to the RCIL Learning Studio',
    paragraphs: [
      'You have an account at the RCIL Learning Studio. Choose a password to open it.',
      'The link works once, for 48 hours. If it has expired, ask your administrator for a new one.',
    ],
    button: { label: 'Choose a password', link },
  }),
  password_reset: ({ link }) => ({
    subject: 'Choose a new password',
    paragraphs: ['Use this link to choose a new password. It works once, for 30 minutes.', IGNORE],
    button: { label: 'Choose a new password', link },
  }),
  password_changed: ({ at }) => ({
    subject: 'Your password was changed',
    paragraphs: [`Your password was changed on ${when(at)}.`, NOT_YOU],
  }),
  account_locked: ({ until }) => ({
    subject: 'Your account is locked for a while',
    paragraphs: [
      `Someone got your password or code wrong several times, so nobody can sign in until ${when(until)}.`,
      NOT_YOU,
    ],
  }),
  email_change: ({ link }) => ({
    subject: 'Confirm your new email address',
    paragraphs: [
      'Use this link to sign in with this address from now on. It works once, for 30 minutes.',
      IGNORE,
    ],
    button: { label: 'Confirm this address', link },
  }),
  email_changed: () => ({
    subject: 'Your email address was changed',
    paragraphs: ['You now sign in with a different email address, not this one.', NOT_YOU],
  }),
  mfa_on: ({ at }) => ({
    subject: 'Two-step sign-in is on',
    paragraphs: [`Two-step sign-in was turned on for your account on ${when(at)}.`, NOT_YOU],
  }),
  mfa_off: ({ at }) => ({
    subject: 'Two-step sign-in is off',
    paragraphs: [`Two-step sign-in was turned off for your account on ${when(at)}.`, NOT_YOU],
  }),
  evidence_verified: ({ title, link }) => ({
    subject: 'Your evidence was verified',
    paragraphs: [`“${title}” is verified. It now counts for its outcomes.`],
    button: { label: 'Read the feedback', link },
  }),
  revision_requested: ({ title, link }) => ({
    subject: 'One change to make',
    paragraphs: [`Your reviewer asks for a change to “${title}”. Then you can send it again.`],
    button: { label: 'See what to change', link },
  }),
  new_feedback: ({ title, link }) => ({
    subject: 'New feedback for you',
    paragraphs: [`There is a new message about “${title}”.`],
    button: { label: 'Read it', link },
  }),
  paper_approved: ({ title, link }) => ({
    subject: 'Your paper is approved',
    paragraphs: [`“${title}” is approved. Now you choose who can read it.`],
    button: { label: 'Choose who can read it', link },
  }),
  paper_returned: ({ title, link }) => ({
    subject: 'One change before your paper goes out',
    paragraphs: [`Your course lead asks for a change to “${title}”. Then you can send it again.`],
    button: { label: 'See what to change', link },
  }),
  paper_removed: ({ title, link }) => ({
    subject: 'Your paper is no longer online',
    paragraphs: [
      `An administrator took “${title}” offline. Its link has stopped working. Your workbook and your evidence are unchanged.`,
    ],
    button: { label: 'Open your portfolio', link },
  }),
  paper_waiting: ({ title, link }) => ({
    subject: 'A paper for you to approve',
    paragraphs: [`“${title}” is ready, and waits for your approval.`],
    button: { label: 'Read the paper', link },
  }),
  review_assigned: ({ title, link }) => ({
    subject: 'A review for you',
    paragraphs: [`“${title}” is waiting for your review.`],
    button: { label: 'Open the review', link },
  }),
  review_due: ({ title, others, link }, targetHours = 24) => ({
    subject: 'A student still waits for an answer',
    paragraphs: [
      others === 0
        ? `“${title}” has no answer yet.`
        : `“${title}” and ${others} more have no answer yet.`,
      `Students should hear from us within ${targetHours} hours. A short message counts as an answer.`,
    ],
    button: { label: others === 0 ? 'Open the review' : 'Open the queue', link },
  }),
  daily_summary: ({ waiting, due, late, link }, targetHours = 24) => ({
    subject: `Reviews this morning: ${waiting}`,
    paragraphs: [
      waiting === 1
        ? 'One piece of evidence waits for a decision.'
        : `${waiting} pieces of evidence wait for a decision.`,
      ...(late > 0 ? [`Without an answer for more than ${targetHours} hours: ${late}.`] : []),
      ...(due > 0 ? [`Without an answer, and due soon: ${due}.`] : []),
      'You can turn this summary off in your settings.',
    ],
    button: { label: 'Open the queue', link },
  }),
};

const escape = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const PLACE = '{title}';

/** How the emails read whose wording can be changed, for the page that changes it. */
export const usualWording = (): Record<EditableEmail, EmailWording> => {
  const of = ({ subject, paragraphs }: Content) => ({ subject, text: paragraphs.join('\n\n') });
  const named = { title: PLACE, link: '' };
  return {
    invitation: of(CONTENT.invitation(named)),
    password_reset: of(CONTENT.password_reset(named)),
    new_feedback: of(CONTENT.new_feedback(named)),
    revision_requested: of(CONTENT.revision_requested(named)),
    evidence_verified: of(CONTENT.evidence_verified(named)),
  };
};

export function writeEmail<T extends keyof EmailTemplates>(
  template: T,
  fullName: string,
  data: EmailTemplates[T],
  {
    settings: { review, emails } = DEFAULT_SETTINGS,
    appOrigin,
  }: { settings?: Pick<StudioSettings, 'review' | 'emails'>; appOrigin: string },
): EmailText {
  const usual = CONTENT[template](data, review.targetHours);
  const own = Object.entries(emails).find(([name]) => name === template)?.[1];
  const fill = (words: string) =>
    words.replaceAll(PLACE, () => ('title' in data ? data.title : ''));
  const { button } = usual;
  const subject = own ? fill(own.subject) : usual.subject;
  const paragraphs = own ? fill(own.text).split(/\n\s*\n/) : usual.paragraphs;
  const greeting = `Muraho ${fullName},`;
  const text = [
    greeting,
    ...paragraphs,
    ...(button ? [`${button.label}:\n${button.link}`] : []),
    'RCIL Learning Studio',
  ];
  // Mail programs understand only plain, old-fashioned HTML with its styles written in place.
  const line = (words: string) => `<p style="margin:0 0 16px">${escape(words)}</p>`;
  // Many programs show no pictures at first. The letters of the logo then stand there as text.
  const html = `<!doctype html>
<html lang="en"><head><meta name="viewport" content="width=device-width"><title>${escape(subject)}</title></head>
<body style="margin:0;padding:24px 12px;background:#f0f6fc">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;font:16px/25px Arial,sans-serif;color:#0f172a">
<div style="padding:22px 32px;background:${LOGO.navy}">
<img src="${escape(appOrigin)}/logo-email.png" alt="RCIL" width="101" height="30" style="display:block;border:0;color:#ffffff;font:bold 24px/30px Arial,sans-serif">
</div>
<div style="padding:32px">
${[greeting, ...paragraphs].map(line).join('\n')}
${
  button
    ? `<p style="margin:28px 0"><a href="${escape(button.link)}" style="display:inline-block;padding:14px 24px;background:#0b6ea8;border-radius:12px;color:#ffffff;font-weight:bold;text-decoration:none">${escape(button.label)}</a></p>`
    : ''
}
<p style="margin:28px 0 0;color:#475569;font-size:14px">RCIL Learning Studio</p>
</div></div></body></html>`;
  return { subject, text: text.join('\n\n'), html };
}
