# The API does not answer

Students can keep writing meanwhile. Their text is saved on their device and goes online afterwards.

1. **Is it Vercel?** Look at https://www.vercel-status.com. If so, wait.
2. **Is the project paused?** In Vercel, open the team. A free team that used more than its share is paused, and does not start again by itself ([limits](../vendor-limits.md)).
3. **Did it start after a deployment?** In GitHub, open Actions. If the last "Deploy to the test site" was just before, [go back to the version before](go-back.md).
4. **What does it say?** In Vercel, open `rcil-studio-api`, Logs. When a setting is missing or wrong, the API does not start and the log names the setting.
