# AGENTS.md

## Git identity and attribution (mandatory)

The repository owner is `voilry <voileetdev@gmail.com>`. This is the identity configured in the user's global Git configuration and verified for GitHub attribution.

AI agents working in this repository must follow these rules when creating commits:

- Never override `GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_COMMITTER_NAME`, or `GIT_COMMITTER_EMAIL`. Do not set or export them for a commit, and do not use Git options such as `--author` that replace the configured identity.
- Never add a `Co-Authored-By:` trailer to a commit message, including trailers naming Claude, OpenCode, or any other AI or tool.
- Always rely on the user's configured global `git config` identity when creating commits. Do not add repository-local `user.name` or `user.email` overrides.
- Before committing, verify the effective identity with `git var GIT_AUTHOR_IDENT` and `git var GIT_COMMITTER_IDENT`. If a global identity is missing or incorrect, stop and ask the user instead of choosing an identity automatically.

The complete project instructions remain in [`agent.md`](agent.md).
