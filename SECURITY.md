# CoreCut security policy

## Report a vulnerability privately

Use [GitHub’s private vulnerability report form](https://github.com/GilboyJohn/CoreCut/security/advisories/new)
to contact the project maintainers. You can also find **Report a vulnerability**
under **Security** on the repository page.

Keep sensitive details out of public issues, discussions and pull requests.
If the form is unavailable, ask for a private reporting channel in a public
issue without disclosing the problem.

## What to include

- The CoreCut version or commit, operating system and relevant settings.
- The action you took, what happened and what information or files could be affected.
- Minimal steps using a disposable project and synthetic media, if available.
- Any safe workaround you have already verified.

Remove sharing invites, access tokens, personal file paths and private footage from examples and
logs. Only use systems and data you are authorized to test.

## Scope

Reports are especially helpful for unexpected access to files outside a
project, unsafe handling of media or templates, failures to verify downloads,
and unintended access to automation or project sharing. For a sharing problem,
include whether the computer was sending or receiving and whether **Keep in
sync** was enabled. Stop the session immediately if an invite was disclosed.

Include the affected revision even if you first saw the problem in an older
build. If you have already checked the latest `main`, tell us whether it also
shows the behavior.

For ordinary editing problems with no security impact, use the
[bug report form](https://github.com/GilboyJohn/CoreCut/issues/new?template=bug_report.yml).
