# Take a student's publication offline

1. Sign in as an administrator and open **Publications**. The author can also do this under **Portfolio**. A course lead cannot.
2. Open the paper and choose **Take it down**. Its link answers "not found" at once, for everybody. The author is told.
3. Check it: open the link in a private window.
4. A copy can still be in a search engine or with somebody who saved it. The page asks search engines not to keep it. For Google, use its own [form for removals](https://search.google.com/search-console/remove-outdated-content).

**Is the site itself unreachable for you?** In Neon, this does the same for one paper. Replace the ID.

```sql
UPDATE publications
   SET status = 'revoked', visibility = 'private', change_request = NULL, share_token_hash = NULL,
       share_token_enc = NULL, keep_anonymised_copy = false, render_at = NULL
 WHERE id = '...';
```

**Has the student asked to be erased?** Use **People**, **Their data** instead. It takes everything offline.
