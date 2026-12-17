# lloom Gallery for VS Code

Open a `.lloom` file in VS Code to see all its regions in lloom Gallery. Filter the thumbnails by region or state, or navigate with the collapsible catalog. Open a region with multiple states to compare them, then select a state for a larger preview. The detail toolbar can open the corresponding source declaration beside the gallery and show an interactive layer stack when multiple layers are visible. The preview follows your VS Code theme.

The gallery lists regions declared in the open file. Relative imports from local `.lloom` files are resolved from the file that declares each import. The preview also resolves npm package subpaths for installed packages that export `.lloom` files. Resolution starts from the importing file, so a project can use its own dependency versions.

The extension also contributes a Copilot Chat Agent Skill for Lloom DSL work. It directs Copilot to the [canonical lloom-document skill and references](https://github.com/longyi-0x0/lloom/tree/main/skills/lloom-document) when creating or editing `.lloom` syntax.

[Gallery design](docs/gallery.lloom) illustrates the single-file preview, including its empty and diagnostic states.

## Development

Run `npm ci` in this repository, open it in VS Code, and press **F5** to launch the Extension Development Host. Open a `.lloom` file in that window.

To build an installable extension, run `npx @vscode/vsce package` after installing dependencies. Install the resulting VSIX using **Extensions: Install from VSIX…**.

## Releases

GitHub Actions packages the extension on pull requests. On each push to `main`, it builds and publishes the extension to the Marketplace. If a newer commit reaches `main` before publication, the next run publishes that commit.

The workflow uses the version in `package.json` when it is newer than the Marketplace version and still available. Otherwise, it selects the next available patch version for the VSIX. Update `package.json` and `package-lock.json` together to start a new minor or major release.

Marketplace Trusted Publishing uses publisher `longyi` and authorizes repository `longyi-0x0/lloom-vscode`, workflow `publish.yml`, with the environment field left blank. The publishing job uses OIDC.

To verify or activate the Marketplace policy without releasing a version, run the **VS Code extension** workflow manually on `main`.
