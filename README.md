# lloom Gallery for VS Code

Open a `.lloom` file in VS Code to see all its regions in lloom Gallery. Filter the thumbnails by region or state, or navigate with the collapsible catalog. Open a region with multiple states to compare them, then select a state for a larger preview. The detail toolbar can open the corresponding source declaration beside the gallery and show an interactive layer stack when multiple layers are visible. The preview follows your VS Code theme.

The gallery lists regions declared in the open file. Relative imports from local `.lloom` files are resolved from the file that declares each import. The preview also resolves npm package subpaths for installed packages that export `.lloom` files. Resolution starts from the importing file, so a project can use its own dependency versions.

[Gallery design](docs/gallery.lloom) illustrates the single-file preview, including its empty and diagnostic states.

## Development

Run `npm ci` in this repository, open it in VS Code, and press **F5** to launch the Extension Development Host. Open a `.lloom` file in that window.

To build an installable extension, run `npx @vscode/vsce package` after installing dependencies. Install the resulting VSIX using **Extensions: Install from VSIX…**.

## Releases

GitHub Actions packages the extension on pull requests and pushes to `main`. To publish a stable release, update `package.json` and `package-lock.json`, commit the version bump, and push the matching tag (for example, `v0.1.2`).

Marketplace Trusted Publishing uses publisher `longyi` and authorizes repository `longyi-0x0/lloom-vscode`, workflow `publish.yml`, with the environment field left blank. The publishing job uses OIDC.

To verify or activate the Marketplace policy without releasing a version, run the **VS Code extension** workflow manually on `main`.
