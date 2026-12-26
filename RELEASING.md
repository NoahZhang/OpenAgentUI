# Releasing

For maintainers.

## Before the first release

1. Register the organisations: `openagentui` on [npm](https://www.npmjs.com/org/create) and one on GitHub. Turn on two-factor authentication for both.
2. Tell the packages where they live, which npm checks:

   ```bash
   node scripts/set-repository.mjs your-organisation/OpenAgentUI
   ```

3. On GitHub, under Settings → Code security, turn on private vulnerability reporting. `SECURITY.md` sends people there.
4. Take out what says that the packages are not on npm yet: a section in both `getting-started.md`, and a sentence in both READMEs and in the README of each package.
5. Publish the first version from your own computer, because npm only connects packages that exist already:

   ```bash
   npm run set-version -- 0.1.0
   npm install && npm run check && npm run check:packages
   npm login
   for name in core react server; do npm publish "./release/$name"; done
   ```

6. Connect each package with the release workflow, so that no token has to be stored anywhere. This needs npm 11.15 or later, and the public repository:

   ```bash
   for name in core react server; do
     npm trust github "@openagentui/$name" --repo your-organisation/OpenAgentUI --file release.yml --allow-stage-publish
   done
   ```

   A new connection expires when nothing is published through it within two days. So do this right before the second release. If it is too late, delete it with `npm trust revoke` and set it up again.
7. On npmjs.com, under the settings of each package, choose "Require two-factor authentication and disallow tokens".

## Every release

1. Look through "Unreleased" in `CHANGELOG.md`: would somebody who uses the packages understand it?
2. Set the version, which also dates the changelog, and try what will be published:

   ```bash
   npm run set-version -- 0.2.0
   npm install && npm run check && npm run check:packages
   ```

3. Commit, tag and push:

   ```bash
   git commit -am "Release 0.2.0"
   git tag v0.2.0
   git push && git push --tags
   ```

4. The [release workflow](.github/workflows/release.yml) runs all checks again and hands the packages to npm. They wait there until a maintainer approves them with a second factor, on npmjs.com or with `npm stage list` and `npm stage approve <id>`. Approve `core` first, because the others need it.
5. Write a GitHub release for the tag, with the section of the changelog.

## Under another name

`npm run build:packages -- --scope @yourcompany` builds the same packages for a registry of your own.
