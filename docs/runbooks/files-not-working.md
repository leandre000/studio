# Files cannot be added or opened

1. **What does the Evidence page say?** "Files cannot be added right now" means that the API has no storage or no scanner. On the test site, `STORAGE_ACCESS_KEY_ID` and `STORAGE_SECRET_ACCESS_KEY` in GitHub may be missing or replaced. Enter them and run "Deploy to the test site".
2. **Does it fail for everybody after the address changed?** The storage takes files only from addresses it knows. Every deployment sets them from `SITE` and `OTHER_SITES`. See "A second address" in [The test site](../infra.md).
3. **Is it one file?** The page says why it was refused. The rules are right to refuse a file whose content does not fit its name.
4. **Does the browser's console name the security policy?** Then `STORAGE_ORIGIN` on the website is not the address of the storage.
