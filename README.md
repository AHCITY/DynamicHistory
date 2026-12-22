# DynamicHistory — Firefox maintenance build

An updated MIT-licensed version of [null-dev/DynamicHistory](https://github.com/null-dev/DynamicHistory).
Configure rules, test them safely in preview mode, and view accurate status indicators.

See [CHANGELOG.md](CHANGELOG.md) for changes and [INSTALL.md](INSTALL.md) for installation and verification.

The original Firefox extension ID is retained to preserve settings in the same Firefox profile across signed updates. Preview mode is the default for newly migrated rules. Back up settings before removing any distribution of the extension.

Run the dependency-free regression suite: `node --test tests/regression.test.cjs`.

Original copyright (c) 2017 Andy Bao. See LICENSE.

## Using 2.19

Open Rules and enter one domain or keyword per line. Always keep overrides other rules. A dashed border means history is unchanged. Auto-remove clears every recorded visit to the exact matching address. After editing rules, reload an existing tab or apply the rules from the toolbar.

Keyword checks include searches on Google (.com, .com.pk, .co.uk), Bing, DuckDuckGo, Brave Search, Yahoo Search and YouTube. Firefox can still suggest bookmarks, open tabs, saved form entries or remote results. This extension never clears all form data.

Past visits checks up to 50,000 history URLs and displays up to 300 matches at a time. It does not fetch pages. Enable Auto-remove to select and confirm specific URLs. Scan again after removing a batch.
