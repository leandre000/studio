# Sign everybody out

**One person:** in **People**, turn the account off. They are signed out on every device at once. Turn it on again when it is safe, and ask them to choose a new password.

**Everybody**, for example after somebody saw a copy of the database. In Neon:

```sql
UPDATE sessions SET revoked_at = now() WHERE revoked_at IS NULL;
UPDATE projection_tokens SET revoked_at = now() WHERE revoked_at IS NULL;
```

Everybody has to sign in again. Text that was not saved online yet stays on the device, and is saved after signing in.

Then [replace the secrets](rotate-secrets.md) that may have been seen, and write down what happened and when.
