# Replace a secret

Do this at once when a secret has been seen by somebody who should not have it, for example in a chat.

Secrets that begin with `PROD_` belong to production. After changing one, run "Deploy to production" instead.

- **`BREVO_API_KEY`, `RESEND_API_KEY`, `VERCEL_TOKEN`:** delete the old one at the vendor, make a new one, update the GitHub secret, and run "Deploy to the test site".
- **`DATABASE_URL_ADMIN`:** reset the owner's password in Neon, update the GitHub secret, and run "Deploy to the test site". This changes the other database passwords too. The site has no database for the few minutes in between.
- **`BACKUP_PASSPHRASE`:** update the GitHub secret and the password manager. Keep the old one for 30 days, because older backups still need it.
- **`ENCRYPTION_KEYS`:** in Vercel, put a new key in front of the old one, as `key2:<new>,key1:<old>`, and deploy again. Never remove a key that is still in use: people would lose their two-step sign-in. Make one with `openssl rand -base64 32`.
