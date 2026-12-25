# Emails do not arrive

Nobody has to wait for an email: an administrator can hand over the link, or a code to scan, under **People**, **Manage**.

1. **Which vendor sends?** Brevo if `BREVO_API_KEY` is set on the API's Vercel project, otherwise Resend. Without a key, emails wait in the queue.
2. **Brevo:**
   - Under **Senders**, the address in `EMAIL_FROM` has to be there and confirmed. The deployment fills in `EMAIL_FROM` by itself with the first one that is.
   - Under **Security**, **Authorized IPs**, blocking of unknown addresses has to be off for the API key, because Vercel sends from changing ones.
   - Its free plan sends 300 emails a day.
   - Tell people to look in the spam folder once. Without a domain of our own, some providers sort our emails there.
   - Emails go out as plain text with the whole link in them. In a designed email, Brevo puts an address of its own (`sendibt3.com`) behind every button, and some networks do not open it.
3. **Resend:** until there is an email domain, it refuses every address but that of the owner of the Resend account.
4. **What does the queue say?** In Neon, run:

   ```sql
   SELECT status, attempts, count(*) FROM email_outbox GROUP BY status, attempts;
   ```

   An email is tried 6 times, with longer and longer waits. The queue is only looked at while somebody uses the site.

5. **The vendor's own log** shows what it did with each email.
