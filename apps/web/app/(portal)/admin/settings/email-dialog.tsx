import {
  EDITABLE_EMAILS,
  type EditableEmail,
  type EmailWording,
  type StudioSettings,
} from '@studio/shared';
import { Button, Dialog, Input, Select, Textarea } from '@studio/ui';
import { useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { useAction } from '../../../../lib/hooks.ts';
import { EMAIL_NAMES, saveSettings, type SettingsAnswer } from '../../../../lib/settings.ts';

/** The words of one email at a time (FR-ADM-006). */
export function EmailDialog({
  saved,
  usual,
  onSaved,
  onClose,
}: {
  saved: StudioSettings;
  usual: SettingsAnswer['usualEmails'];
  onSaved: (settings: StudioSettings) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState<EditableEmail>('invitation');
  const [wording, setWording] = useState<EmailWording>(saved.emails.invitation ?? usual.invitation);
  const isUsual = wording.subject === usual[name].subject && wording.text === usual[name].text;
  const { pending, error, run } = useAction(async () => {
    const { [name]: _before, ...others } = saved.emails;
    const settings = { ...saved, emails: isUsual ? others : { ...others, [name]: wording } };
    await saveSettings(settings);
    onSaved(settings);
  });
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Edit email wording"
      description="Each email starts with a greeting and ends with its button. Those stay as they are."
      actions={
        <>
          <Button variant="primary" loading={pending} onClick={run}>
            Save this email
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <Select
        label="Email"
        value={name}
        options={EDITABLE_EMAILS.map((value) => ({ value, label: EMAIL_NAMES[value] }))}
        onValueChange={(value) => {
          const chosen = EDITABLE_EMAILS.find((known) => known === value) ?? name;
          setName(chosen);
          setWording(saved.emails[chosen] ?? usual[chosen]);
        }}
      />
      <Input
        label="Subject"
        value={wording.subject}
        maxLength={150}
        error={error?.field(`emails.${name}.subject`)}
        onChange={({ target }) => {
          setWording({ ...wording, subject: target.value });
        }}
      />
      <Textarea
        label="Text"
        rows={7}
        maxLength={2000}
        value={wording.text}
        hint={
          usual[name].text.includes('{title}')
            ? '{title} becomes the name of the piece of work. An empty line starts a new paragraph.'
            : 'An empty line starts a new paragraph.'
        }
        error={error?.field(`emails.${name}.text`)}
        onChange={({ target }) => {
          setWording({ ...wording, text: target.value });
        }}
      />
      {!isUsual && (
        <div>
          <Button
            variant="ghost"
            onClick={() => {
              setWording(usual[name]);
            }}
          >
            Go back to the usual wording
          </Button>
        </div>
      )}
      <FormError>{error?.summary}</FormError>
    </Dialog>
  );
}
