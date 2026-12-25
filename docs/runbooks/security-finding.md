# A hole in the security

It comes from the issue "The weekly security check found something", from **Security** in GitHub (CodeQL, Dependabot, or a report by somebody), or by email.

1. **Is somebody using it now?** Look in the audit log and in Vercel's logs. If so, first [sign everybody out](sign-everybody-out.md), [replace the secrets](rotate-secrets.md) that could have been seen, or pause the project at Vercel.
2. **Write nothing in public** until it is repaired: no issue, no telling name for a branch. Open a draft under **Security**, **Advisories**, and work there. The repository can be read by everybody.
3. **Find out if it is real.** Repeat it on your own computer, never on the live site.
   - _A package:_ `pnpm audit` names the version that repairs it. Dependabot has usually opened a pull request already.
   - _A container:_ rebuild it. The repair is mostly in the newer base image, so change its number in `docker/Dockerfile`.
   - _The scanner:_ `ROLES=student pnpm --filter @studio/e2e scan`. If it is wrong, say why in the list `ACCEPTED` in `e2e/scan/start.ts`.
   - _A secret:_ replace it at once. Taking it out of the code is not enough, since old versions stay.
4. **Repair it with a test** that fails before and passes after.
5. **Did anybody's data get out?** Then the person responsible for data protection has to know the same day. The law gives little time to tell the authority and the people ([OI-01](../DECISIONS-PENDING.md)).
6. Thank whoever found it, and write down what was changed in [decisions](../decisions.md).
