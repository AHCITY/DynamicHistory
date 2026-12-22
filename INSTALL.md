# Install and verify the Firefox build

**Important:** this is an unsigned development package. Do not uninstall the original add-on before exporting its settings; uninstalling can delete the add-on's local storage. Prefer a separate Firefox profile for testing to avoid altering your active installation or history.

1. In the original DynamicHistory options page, export your settings using Backup Settings.
2. In a test Firefox profile, open `about:debugging`, select **This Firefox**, then **Load Temporary Add-on**.
3. Select `DynamicHistory-2.19.0-unsigned.xpi`, or unpack the source and select its `manifest.json`.
4. Open DynamicHistory settings. Import a previous JSON backup if needed, inspect the rules, and check for **Saved**. Text edits save when you leave the field. Newly migrated rules start in Preview mode; existing settings are not deleted.
5. Use the non-destructive **Test a rule** panel to check an ordinary sample URL and phrase against your rules. Test an unrelated word containing a keyword to confirm it does not match.
6. Reopen Settings and verify the rules and theme. A saved configuration stays across extension updates when Firefox preserves the same ID and profile's storage. A temporary extension is removed when Firefox restarts; use a signed update for normal long-term installation.

## Updating an existing installation

Export settings first. Keep the current add-on installed. In `about:debugging#/runtime/this-firefox`, check the extension ID and file location. For the unpacked source, use Reload after updating the files. For a temporary XPI, load the matching new package. Reopen any existing tabs you want to check.

- `@dynamichistory` uses DynamicHistory-2.19.0-unsigned.xpi.
- `dynamichistory-ahcity@users.noreply.github.com` uses DynamicHistory-AHCITY-2.19.0-unsigned.xpi.

For a permanent update, the listing owner must submit the matching package as a new version through [Mozilla Developer Hub](https://addons.mozilla.org/developers/). Install the signed XPI in the same profile. The two IDs use separate storage.

## Developer verification

With Node.js 20 or newer, from the source folder run:

    node --test tests/regression.test.cjs

Run `./build.ps1` in PowerShell 7 to package both variants into dist. Optionally use Mozilla's `web-ext lint` and `web-ext run` on the runtime package, or the documented temporary installation process. The MIT license and original copyright are included.

References: [MDN WebExtensions](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions), [Storage API](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/storage), [Firefox Extension Workshop](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/).
