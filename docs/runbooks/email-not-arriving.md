# Emails do not arrive

1. **Is the address the owner of the Resend account?** Until there is an email domain, Resend refuses every other address.
2. **Is `RESEND_API_KEY` set** on the Vercel project `rcil-studio-api`? Without it, emails wait in the queue.
3. **What does the queue say?** In Neon, run:

   ```sql
   SELECT status, attempts, count(*) FROM email_outbox GROUP BY status, attempts;
   ```

   An email is tried 6 times, with longer and longer waits. The queue is only looked at while somebody uses the site.

4. **Resend's own log** shows what it did with each email.
