# Green ICQS — working rules

- Build one GI ticket (GitHub issue) per branch and per pull request. The PR body says `Closes #N`.
- Tickets are in `tickets/` (index: `tickets/README.md`), one file per GitHub issue.
- Read ARCHITECTURE.md and BRIEF.md before starting a ticket; frontend tickets follow `mockup/*.html`.

## Review after every ticket build

Sonnet is the reviewer.

1. When a ticket's code is done, run the `reviewer` subagent with the ticket number before committing or opening the PR.
2. Fix every blocking issue it reports, then run it again until the verdict is `Verdict: APPROVE`.
3. Open the PR and paste the reviewer's acceptance-criteria table and verdict into its "Review" section.
