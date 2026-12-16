# lloom Gallery for VS Code

Open a `.lloom` file in VS Code to preview its regions and states with lloom Gallery. The gallery shows every region in the file and uses `@gallery("Group/Subgroup")` to organize the sidebar. To edit the source, use **Reopen Editor With… → Text Editor**.

The gallery lists regions declared in the open file. Relative imports from local `.lloom` files are resolved from the file that declares each import.

## Development

Run `npm ci` in this repository, open it in VS Code, and press **F5** to launch the Extension Development Host. Open a `.lloom` file in that window.

To build an installable extension, run `npx @vscode/vsce package` after installing dependencies. Install the resulting VSIX using **Extensions: Install from VSIX…**.

## Releases

GitHub Actions packages the extension on pull requests and pushes to `main`. To publish a stable release, update `package.json` and `package-lock.json`, commit the version bump, and push the matching tag (for example, `v0.1.2`).

Marketplace Trusted Publishing uses publisher `longyi` and authorizes repository `longyi-0x0/lloom-vscode`, workflow `publish.yml`, with the environment field left blank. The publishing job uses OIDC.

To verify or activate the Marketplace policy without releasing a version, run the **VS Code extension** workflow manually on `main`.
