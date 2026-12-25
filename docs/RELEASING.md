# Releasing Fynero (for the maintainer)

Versions follow [semver](https://semver.org): **MAJOR** breaking, **MINOR** feature, **PATCH** fix. Users' copies compare the release number in `.fynero-version` with the latest GitHub release.

## Steps

1. Branch, make the change, keep `npm test` and `npm run build` green.
2. Pick the number. If the database, `public/config.js` or behaviour changes in a way that needs the user to act, write it plainly in the changelog.
3. In the same pull request set the same version in **`package.json`**, **`package-lock.json`** (top two `version` lines) and **`.fynero-version`**, and add a `## [x.y.z] - date` section to **`CHANGELOG.md`**. A test fails if they disagree.
4. Merge the pull request.
5. Tag the merge commit and push the tag: `git tag vX.Y.Z && git push origin vX.Y.Z` (or create the release in the GitHub web page with a new tag on `main`).
6. The **Release** workflow checks the numbers match, runs tests and the build, and publishes the release using the changelog section as notes.

Use a lowercase `v` (`v1.2.3`). The release workflow only starts for lowercase tags. Never move or re-use a tag. If a release is wrong, ship a new patch.

## Release notes headings

Use: Features, Bug fixes, Database changes, Configuration changes, Breaking changes, Upgrade instructions. The update pull request in users' repositories shows these. The word "breaking" anywhere in the notes, or a new MAJOR number, adds a warning box.

## Database changes

`supabase/01_schema.sql` must stay safe to run again on an existing database (create-if-not-exists, drop-policy-if-exists). Never ship a statement that deletes user data without a MAJOR version and a clear backup warning.

## One-time setup in the original repository

- Settings → Code security: turn on **Secret scanning** and **Push protection**.
- Settings → Branches (or Rules): require the **CI** checks and a pull request before merging into `main`.
