# lloom for VS Code

The [VS Code designs](docs/README.md) include the project view, single-file gallery, and editor frame.

The project workspace uses a full-height navigation rail. The grouping menu switches the tree and canvas between Pages and Platforms. Double-click an artboard to inspect it, use Flow to review transitions, or use Run to preview a starting page at a configured viewport. New Page creates a .lloom file in the project folder.

Run uses the Region's `default state` when no state is selected. Event annotations such as `@setState` update the current component instance. A page event can navigate to another page when the project's `flows` entry specifies its `event` name.

Open `lloom.design.json` in Explorer or run **lloom: Open Design Project** from the Command Palette. Platforms with one surface list pages directly. Use the sidebar to filter the matrix or choose **打开工程…** to open another project. Switch between **显示宿主** and **仅看内容** to see the host frame and the space available to each page. Open an artboard to compare states, switch surfaces, or inspect its layers. Changes to project files refresh the canvas, including unsaved edits in VS Code. Use **编辑工程配置** to edit and validate the project JSON in the canvas, then **保存并应用** to save the file. Use **Reopen Editor With… → Text Editor** to edit the JSON directly, or **图层 → 打开源码** to open an artboard declaration beside the canvas.

For a platform with one unnamed space, set `platforms.<platform>.surface` to a viewport preset such as `"desktop"` or to a configuration object. For a platform named `Desktop`, use `@viewport("Desktop")` for the full space or its single `viewport` rectangle. With named `viewports`, use `@viewport("Desktop/actions")`. Flow endpoints for an unnamed space omit the `surface` field.

For named spaces, use `platforms.<platform>.surfaces`, with paths such as `@viewport("Codex/Chat")` and `@viewport("Codex/Chat/actions")`. If both fields appear on a platform, `surfaces` takes precedence. Design combines Regions with the same page, platform, and space on one artboard. When inspecting layers, select a viewport to open its source. See the [project configuration reference](https://github.com/longyi-0x0/lloom/blob/main/docs/design-project.md).

Each project collects its own `.lloom` files and resolves relative imports within that project. A nested folder with its own `lloom.design.json` opens as a separate project.

## Gallery

Open a `.lloom` file in VS Code to browse its regions in grouped thumbnail grids. Filter by region or state. Open a region with multiple states to compare them, then select a state for a larger preview. Use the thumbnails on the right to switch states directly. The top bar shows breadcrumbs from **全部 Region** to the current selection and offers layer controls when available. Use the breadcrumbs to jump to the overview or a Region's state comparison. The back arrow in the editor title and Escape go back one level. To edit the file, use VS Code's **Reopen Editor With… → Text Editor**. The preview follows your VS Code theme.

The gallery lists regions declared in the open file and resolves inherited page sizes from the nearest `lloom.design.json`. Relative imports from local `.lloom` files are resolved from the file that declares each import. The preview also resolves npm package subpaths for installed packages that export `.lloom` files. Resolution starts from the importing file, so a project can use its own dependency versions.

[Gallery design](https://github.com/longyi-0x0/lloom/blob/main/apps/design/docs/hosts/vscode-gallery.lloom) illustrates the single-file preview, including its empty and diagnostic states.

## Agent skills

The extension contributes four Copilot Chat skills. Use `lloom` to explain a design, `lloom-design` to create or review one, and `lloom-implement` to build and verify the application. The extension packages them from [lloom-skills](https://github.com/longyi-0x0/lloom-skills). This repository maintains [lloom-vscode](skills/lloom-vscode/SKILL.md) for editor navigation, previews and handoff.

To continue in the [Codex plugin](https://github.com/longyi-0x0/lloom-codex), check for unsaved edits first. Give Codex the saved file path, Region, state, dimensions and selection. Include the platform, surface and viewport for a project. Do not assume the editor selection or unsaved changes are shared. Ask `$lloom:lloom-codex` to preview that target before reviewing changes.

## Development

Build the [lloom workspace](https://github.com/longyi-0x0/lloom-workspace) with `pnpm install --frozen-lockfile` and `pnpm run build`. For separate checkouts, build [lloom-ui](https://github.com/longyi-0x0/lloom-ui) and set `LLOOM_UI_ROOT` and `LLOOM_SKILLS_ROOT` to the UI and [Skills](https://github.com/longyi-0x0/lloom-skills) checkout paths. Run `npm ci` here, open this repository in VS Code, and press **F5** to launch the Extension Development Host. Open a `.lloom` file or run **lloom: Open Design Project** in that window.

To build an installable extension, run `npx @vscode/vsce package` after installing dependencies. Install the resulting VSIX using **Extensions: Install from VSIX…**.

Run `node scripts/install-local-plugin.mjs --setup` in this repository to enable automatic installation. Whenever the local `main` ref moves to a different commit, including after a commit, pull, or reset, the hook builds and installs that revision into VS Code. It also handles updates while another branch is checked out. Run `node scripts/install-local-plugin.mjs` to install the current `HEAD` immediately. Set `LLOOM_VSCODE_BIN` if VS Code is installed at a custom path.

## Releases

GitHub Actions packages the extension on pull requests. On each push to `main`, it builds and publishes the extension to the Marketplace. If a newer commit reaches `main` before publication, the next run publishes that commit.

The workflow uses the version in `package.json` when it is newer than the Marketplace version and still available. Otherwise, it selects the next available patch version for the VSIX. Update `package.json` and `package-lock.json` together to start a new minor or major release.

Marketplace Trusted Publishing uses publisher `longyi` and authorizes repository `longyi-0x0/lloom-vscode`, workflow `publish.yml`, with the environment field left blank. The publishing job uses OIDC.

To verify or activate the Marketplace policy without releasing a version, run the **VS Code extension** workflow manually on `main`.
