# Reactome WebBench — Curator Tool User Guide

This guide explains how to use the Curator Tool frontend (**Reactome WebBench**) for daily curation tasks. It documents every user interface in the application: the exact buttons, icons, tooltips, dialogs, menus, keyboard shortcuts, and behaviors you will encounter.

## Table of contents

1. [What this site includes](#1-what-this-site-includes)
2. [Sign in and session basics](#2-sign-in-and-session-basics)
3. [Home page](#3-home-page)
4. [The curation model: staging and committing](#4-the-curation-model-staging-and-committing)
5. [Global status toolbar](#5-global-status-toolbar)
6. [Staged-changes panel](#6-staged-changes-panel)
7. [Bookmarks](#7-bookmarks)
8. [Schema View](#8-schema-view)
9. [Instance editor (shared by Schema View and Event View)](#9-instance-editor)
10. [Event View](#10-event-view)
11. [Gene2Path app](#11-gene2path-app)
12. [Paper2Path app](#12-paper2path-app)
13. [Ask the Graph](#13-ask-the-graph)
14. [Help panel and guided tours](#14-help-panel-and-guided-tours)
15. [Keyboard shortcuts](#15-keyboard-shortcuts)
16. [Common workflows](#16-common-workflows)
17. [Tips and troubleshooting](#17-tips-and-troubleshooting)
18. [Quick URL reference](#18-quick-url-reference)

### Quick links

- [Attribute Editing Quick Reference](#93-attribute-editing-quick-reference)
- [Instance-valued slot action menu](#96-instance-valued-slot-action-menu)
- [Batch edit reference](#84-batch-edit)
- [Diagram context menu reference](#104-pathway-diagram)

---

## 1) What this site includes

After login, the **home page** launches five areas:

- **Schema View** — browse schema classes, list instances, open/edit instances, run batch edits, and manage staged changes.
- **Event View** — work with pathway/event trees, pathway diagrams, and instance editing together.
- **Paper2Path** — draft a Reactome annotation from one or more papers (PubMed IDs and/or PDFs), review its reactions, issues and network, refine it by chat, and load it into your staged instances. *(Experimental.)*
- **Ask the Graph** — ask questions about the curation database in plain English and get an answer with the matching instances. Read-only.
- **Tutorial** — tabbed reference plus interactive guided tours for each area.

The AI-assistance apps (Paper2Path, Ask the Graph) and the Tutorial open in a **new browser tab**; Schema View and Event View open in the same tab.

> **Gene2Path** is hidden from the home page while it is being re-developed. Its address, `/gene2path`, still works.

---

## 2) Sign in and session basics

### Sign in

1. Open the login page (`/login`).
2. The login card is titled **"Login"**. Enter **Username** and **Password** (both are plain fields with placeholder text; there is no client-side validation, so empty submissions are possible — the server decides validity).
3. Click **OK**.

There is **no self-service registration** — accounts are provisioned separately.

**On success**, your session token is stored in the browser, your saved staged instances are loaded, and you are taken to `/home` — or back to whatever protected page you were trying to reach before being sent to login.

**On failure**, an **"Error"** dialog appears with the message **"Wrong user name or password"** and a single **OK** button.

> **Password tip:** passwords containing special characters (`!`, `$`, etc.) are not supported. Use an alphanumeric password.

### Protected vs. public pages

| Area | Route | Login required? |
|---|---|---|
| Login | `/login` | No |
| Home | `/home` | **Yes** |
| Schema View | `/schema_view` | **Yes** |
| Event View | `/event_view` | **Yes** |
| Paper2Path | `/paper2path` | **Yes** |
| Ask the Graph | `/graph_query` | **Yes** |
| Gene2Path | `/gene2path` | **No** (intentionally public — the link is cited in grant applications) |
| Tutorial | `/tutorial` | No |

The empty URL (`/`) redirects to `/home`.

### Session behavior

- **Redirect-back:** if you are bounced to login from a protected URL, a successful login returns you to that saved URL.
- **Silent token refresh:** if your token expires mid-session, the app tries to refresh it transparently in the background so you stay logged in. Only if the refresh fails are you sent back to login (with your current page remembered for redirect-back).
- **Reload:** because your token lives in browser storage, reloading the page keeps you logged in until the token expires.
- **Auto-save:** after ~5 minutes of edit inactivity, and on browser close/reload, your staged instances are persisted automatically.
- **Log out:** clicking **Log out** in the status toolbar persists your current staged state to the server, clears local identity, and returns you to login. If you have no staged changes, any previously server-saved instances for you are cleared.

---

## 3) Home page

The home page shows the Reactome logo and the title **"Reactome WebBench"**, followed by a grid of launch cards:

| Card | Icon | Opens |
|---|---|---|
| **Schema View** | `account_tree` | `/schema_view` (same tab) |
| **Event View** | `timeline` | `/event_view` (same tab) |
| **Paper2Path** | `article` | `/paper2path` (new tab) |
| **Ask the Graph** | `manage_search` | `/graph_query` (new tab) |
| **Tutorial** | `school` | `/tutorial` (new tab) |

The **Gene2Path** card is hidden while Gene2Path is being re-developed; [Gene2Path](#11-gene2path-app) is still reached at `/gene2path`.

The [global status toolbar](#5-global-status-toolbar) is shown at the bottom of the home page with the staged-instance counters hidden.

---

## 4) The curation model: staging and committing

WebBench uses a **local staging** model. When you create, edit, or delete an instance, the change is held **locally** (staged) — it is **not** written to the database until you explicitly **commit** it.

- Staged changes are tracked in three buckets: **New**, **Updated**, and **Deleted** instances.
- Counts for each bucket appear in the [status toolbar](#5-global-status-toolbar); clicking any count opens the [staged-changes panel](#6-staged-changes-panel).
- Staged changes survive reloads and logout (they are persisted per-user).
- **Committing** uploads staged changes to the database. Committing **new** instances first runs a duplicate-match check (see [§6](#6-staged-changes-panel)).

> **Staged-change limit:** when your combined staged count (New + Updated + Deleted) exceeds **200**, a warning appears and **batch edit is blocked** until you commit. Commit staged work regularly to avoid this.

---

## 5) Global status toolbar

The status toolbar appears at the bottom of Home, Schema View, and Event View.

### Left section — counters

Each is a label plus a count button; the button is **disabled when the count is 0**. Clicking any of the first three opens the combined [staged-changes panel](#6-staged-changes-panel).

- **New instances:** `n`
- **Updated instances:** `n`
- **Deleted instances:** `n`
- **Pathway Diagram Locks:** `n` — clicking opens an inline **"Current Diagram Locks"** flyout listing diagrams you currently hold editing locks on. Each row shows the diagram name and `[dbId]` with an **Open diagram** (`open_in_new`) button that navigates to `/event_view/instance/<dbId>`. A **Close** (`close`) button dismisses the flyout, which also closes on any outside click.
- **Default person:** shows `displayName [dbId]` or **"Not Defined"**. Clicking opens a **"Select default person"** dialog filtered to the `Person` class; the person you pick is stamped as author on your edits.

> All three of New/Updated/Deleted open the **same** combined staged-changes panel.

### "Too many staged instances" warning

When your staged count exceeds **200**, the toolbar shows **"Too many staged instances. Commit them as soon as possible."** (tooltip: *"You have too many staged instances. Please commit your changes to avoid losing them."*).

### Right section — action buttons

| Icon | Tooltip | Action |
|---|---|---|
| `account_tree` | **Go to schema view** | Navigate to `/schema_view` (shown from Event View / Home) |
| `timeline` | **Go to event view** | Navigate to `/event_view` (shown from Schema View / Home) |
| `home` | **Go to home page** | Navigate to `/home` |
| `restore` | **Restore staged-changes backup** | Opens the [Restore Staged-Changes Backup](#restore-staged-changes-backup) dialog |
| `file_download` | **Export staged instances to a local file** | Opens the [Export staged instances to a local file](#export-staged-instances-to-a-local-file) flow |
| `file_upload` | **Load staged instances from a local file** | Opens the [Load staged instances from a local file](#load-staged-instances-from-a-local-file) flow |
| `upload_file` | **Create variant EWASs from a batch file** | Opens the variant batch-file dialog; see [Deep cloning and disease variants](#910-deep-cloning-and-disease-variants) |
| `menu_book` | **User guide** | Opens this guide on GitHub in a new tab |
| `bug_report` | **Report bug** | Opens the bug-report Google Doc in a new tab |
| `logout` | **Log out** | Persists staged state, then returns to `/login` |

Backend errors surface as a snackbar at the bottom with a **Close** action.

#### Restore staged-changes backup

Every time your staged changes (new/updated/deleted instances, bookmarks, default person) are saved to the server and a previous save already existed, the server automatically keeps a timestamped backup of what was there before — this happens as a side effect of normal saving, with no action needed from you. The **Restore staged-changes backup** dialog lists your available backups (most recent first) with a **Restore** button on each row.

Clicking **Restore** first asks you to confirm (since it replaces what's currently in your editor), then loads that backup's new/updated/deleted instances, bookmarks, and default person into your current editing session. **This only loads the backup — it does not save anything by itself.** Your last-saved state on the server is untouched either way; review the restored changes and use the normal save action (or simply keep working) if you want to keep them. The server keeps a rolling history of your most recent backups (older ones are pruned automatically).

#### Export staged instances to a local file

The **`file_download`** button downloads your currently staged new/updated/deleted instances, bookmarks, and default person as a JSON file on your own computer — mainly intended as a debugging/inspection aid, and as a manual backup you keep yourself (separate from the server's automatic backups above).

Clicking it opens an **"Export Staged Instances"** dialog with a **File name** field pre-filled with a timestamped default (e.g. `user-instances-2026-07-30T20-45-12-345Z.json`); edit it if you want a different name, then click **Export** (`.json` is appended automatically if you leave it off). **Cancel** closes without downloading.

#### Load staged instances from a local file

The **`file_upload`** button is the counterpart to the export above — it loads a previously exported JSON file back into your current editing session.

1. Click **`file_upload`** and choose a `.json` file (only use a file previously produced by **Export staged instances to a local file** above).
2. A confirmation dialog warns that this **replaces** your currently staged (unsaved) changes in the editor. Confirm to proceed, or cancel to back out.
3. Before loading the file, whatever you currently have staged is **automatically saved to the server as a backup** — so if you want it back afterward, use **Restore staged-changes backup** (above) to recover it. The file's content then replaces your staged instances.
4. On success, an **"Instances Loaded"** dialog confirms the file has been loaded — review the changes and commit/save as usual if you want to keep them.

> **Multi-tab note:** if you have more than one browser tab open, loading a file (or restoring a backup, above) updates the staged instances in **every** open tab, not just the one you loaded it in — so all your tabs stay showing the same state.

---

## 6) Staged-changes panel

Open it by clicking any of the New/Updated/Deleted counts. It replaces the left panel in Schema View and Event View, and has a **Close** (`close`) button at the top. It contains three resizable sections (drag the dividers between them to change their heights).

Each section header reads **"<Section> Instances: {total} ({selected})"** and has an action row. Clicking a staged row typically opens it in **comparison view** so you can see your changes against the database copy.

### Finding instances in a long list

Under each section header that has instances there is a row of controls, so that a list of hundreds (a variant batch import, for example) stays usable:

- **Filter box** (*"Filter: name, dbId or class"*): shows only the rows whose display name, dbId or class contains the text, ignoring case. In **New Instances**, a row also matches when one of its folded parts does, so typing a COSMIC or ClinVar identifier finds the variant EWAS it belongs to.
- **Class menu**: *All classes*, or one class with its count, e.g. *NonsenseMutation (412)*. Choosing a class lists its instances one per row, with nothing folded.
- A gray summary: *{n} matching* while a filter is set, and *{n} folded* when parts are folded away.
- **Paging**: a section shows 100 rows at a time. When more match, `<` / `>` buttons and *"1 – 100 of 600"* appear.

**select all** selects every row that matches the filter, on every page, not just the page shown. In New Instances it also selects the parts folded under those rows, so deleting or committing a selection covers whole variants. With no filter it selects the whole list, as before.

### New Instances

- `unfold_more` / `unfold_less` — **fold parts** (on by default). Modified residues (NonsenseMutation, ReplacedResidue, FragmentReplacedModification, …) and DatabaseIdentifiers that another new instance refers to are listed under that instance instead of on rows of their own. The row shows a gray note such as *"+2 parts"*; point at it to see their names. A part whose referrer is not among the new instances (for example after its EWAS was discarded) keeps its own row. Click the button again to list every instance on its own row.
- `select_all` — **select all**
- `deselect_all` — **deselect all**
- `delete` — **delete all selected new instances** (opens a confirm dialog)
- `upload` — **commit all selected** (commits sequentially)
- Per-row buttons: **DELETE**, **COMMIT**

### Updated Instances

- `select_all` / `deselect_all`
- `undo` — **undo all changes for selected updated instances** (re-fetches each from the DB and resets)
- `upload` — **commit all selected** (commits sequentially; any failures are reported afterward listing `#dbId displayName` of each failure; if some failed because the instance changed in the database, the report says so and points to the [database comparison](#bringing-your-copy-back-in-sync-with-the-database), where they can be brought back in sync)
- Per-row buttons: **COMPARE2DB**, **UNDO**, **COMMIT**

#### Bringing your copy back in sync with the database

A commit is refused with *"Instance has been updated elsewhere"* when someone (another curator, or you in another window) committed the same instance after you started editing it. Your copy is then *out of sync*: its `modified` / `modifiedList` InstanceEdits no longer match the database's, and committing again will keep failing. **UNDO** would throw your edits away. Fix it in the [database comparison](#94-the-attribute-table) instead:

1. Turn the comparison on (the **COMPARE2DB** row button, or `compare` in the instance editor). Committing a single instance that fails this way, from this list or with the instance editor's **Upload**, does this for you with the latest database copy. If the instance was committed elsewhere after you turned the comparison on, turn the comparison off and on again to reload the database copy.
2. A note above the table says your copy is out of sync (and, after a refused commit, why).
3. `modified` and `modifiedList` show a `lock` in their **Value** cell. These attributes cannot be edited by hand, so they are locked until you choose to change them. Click the `lock` to unlock an attribute (it becomes `lock_open`), then click `undo` (**"reset to the db value"**) to take the database value. `modified` and `modifiedList` are locked, unlocked and reset together, because `modified` must always be the same InstanceEdit as the last entry of `modifiedList`. Every other attribute is locked and unlocked on its own: any other attribute that cannot be edited by hand and differs from the database (for example `stableIdentifier`) gets its own lock, so you can leave it as it is in your copy.
4. Attributes that someone else changed and you did not touch are marked *changed in database* under the attribute name. The commit saves your whole copy, so committing as is would put your older value back. Click `undo` on them to keep the other person's change.
5. Once `modified` and `modifiedList` match the database, the note goes away. Commit as usual.

### Deleted Instances

- `select_all` / `deselect_all`
- `undo` — **restore all selected deleted instances**
- `upload` — **commit all selected** (processes the deletions)
- Per-row buttons: **UNDO**, **COMMIT**

### Commit dialogs and the duplicate-match check

- While a commit runs, a modal **commit-wait dialog** shows a spinner with a title such as **"Committing Updated Instance(s)"**, **"Committing New Instance"**, or **"Committing Deleted Instances"**.
- **New-instance duplicate check:** before a new instance is committed, WebBench runs a match check against the database. If matches are found, a **"Matches Found"** dialog appears explaining the matched new instance(s) were **not committed** and lets you resolve each one. Each new instance gets a group header (`{displayName} [{dbId}] — {SchemaClass}` with a `{n} match(es)` badge) and an **Action** dropdown:
  - **Do Nothing** (default) — leave the new instance uncommitted (staged, unchanged).
  - **Commit as a new instance** — commit it anyway despite the match.
  - **Use a DB instance instead** — discard the new instance and repoint everything that referenced it at a chosen existing match.
  - **Merge into a DB instance** — copy the new instance's attributes onto a chosen existing match (single-valued overwritten, multivalued appended), repoint references, and discard the new instance.

  Choosing **Use a DB instance instead** or **Merge into a DB instance** reveals an **Existing instance** dropdown (listing the matches as `{displayName} [{dbId}]`) to pick the target. A **Show matches / Hide matches** toggle expands the matches table (columns **dbId** and **Display Name**; hovering a name shows `[SchemaClass]`), with a **launch instance** (`launch`) button per match that opens it in a new tab. Resulting edits are staged for review, not committed immediately. **Apply** is disabled (tooltip **"Choose an action for at least one instance"**) until at least one group has a non-default action; **Cancel** closes without changes.
- After a successful commit, a **commit-result dialog** (title **"Committed Instances"**, or **"Deleted Instances"** for deletions) lists the affected instances with **dbId** and **Display Name**; committed (non-deleted) rows include an `open_in_new` button that opens the instance in a new tab.

---

## 7) Bookmarks

Bookmarks give you fast access to instances you use repeatedly — and let you drag an instance directly into a compatible attribute slot.

### Adding a bookmark

- From an instance-list row: the `bookmark` button (tooltip **"add bookmark"**), disabled for deleted instances.
- From the instance editor toolbar: the `bookmark` button (tooltip **"Add Bookmark"**).
- In bulk: the `file_upload` button at the top of the BOOKMARKS panel (tooltip **"Add bookmarks in bulk: paste dbIds, or upload a CSV/TSV file of them"**) — see below.

### Adding a list of dbIds in bulk

The `file_upload` button at the top of the BOOKMARKS panel opens the **Add Bookmarks** dialog, which bookmarks a whole list of instances at once. It offers two ways of naming them, and you use whichever suits what you have:

**1. Paste dbIds.** Paste the dbIds into the text box and press **Add pasted dbIds**. Anything that is not a digit separates one dbId from the next, so there is nothing to tidy up first: a column copied out of a spreadsheet, a comma-separated list out of an email, dbIds typed by hand with spaces between them, even a sentence with the dbIds embedded in it, all read the same. Two details worth knowing:

- A minus sign standing on its own in front of the digits — at the start, or after a space, comma or newline — is read as the number's sign, so a new, not-yet-committed instance (whose dbId is negative) can be pasted exactly as it is shown.
- A minus joined to what precedes it is just a separator, so `R-HSA-111` is read as the dbId `111`, not as `-111`. Pasting stable ids does not do what you want — they are separated into their number parts.

**2. Upload a file.** Press **Choose a CSV or TSV file** and pick a file from your own computer. The only requirement is that the first column holds the dbIds; every other column is ignored, and a header row is skipped — so a CSV downloaded straight from an instance list (`dbId,displayName,schemaClass`) works as is, and so does a plain list of dbIds one per line. Quoted values, tab-separated cells, blank lines, CRLF line endings and a spreadsheet's byte-order mark are all handled.

**What you are told afterwards.** Either way, a dialog reports how many bookmarks were added, and — where it applies — how many of the dbIds were already bookmarked, how many repeated dbIds were read once, and which dbIds no instance could be found for (a dbId that no longer exists, or a typo). For a file, lines holding no dbId at all are listed rather than passed over silently, so a file in an unexpected shape does not look like a successful upload.

**Limits.** At most 500 dbIds are used at a time; if you give more, you are told how many were ignored. Instances already in the list are left where they are rather than moved to the end.

### The BOOKMARKS strip

A vertical **BOOKMARKS** handle is anchored to the right edge of Schema View and Event View. Click it to slide the panel open/closed (it starts closed); you can also **drag** the handle along the right edge to reposition it.

Inside the panel:

- A toolbar row at the top holds the `file_upload` button that [uploads a list of dbIds](#uploading-a-list-of-dbids).
- Bookmarks can be **reordered** by dragging.
- Each row has an **open/navigate** button (`open_with` icon + the instance's display name; tooltip shows `<SchemaClass> [dbId]`) that navigates to the instance, and a **remove** button (`clear` icon, tooltip **"Remove Instance"**).
- Empty state: **"No bookmarks to show"**.

**Drag-and-drop onto attribute slots:** drag a bookmark onto a compatible instance-valued attribute in the editor to set/add it. Valid drop targets highlight **green**, invalid ones **red**.

Bookmarks maintain themselves: a bookmarked instance is removed automatically when it is deleted, and a new instance's bookmark is re-pointed to the real database instance once committed.

---

## 8) Schema View

Schema View is the main curation workspace at `/schema_view`.

**Layout:**

- **Left panel** — the schema class tree (or the staged-changes panel when toggled from the status bar; the choice is remembered).
- **Main panel** — routed content: a welcome page, a class-attributes table, an instance list, or the instance editor.
- **Right edge** — the [BOOKMARKS](#7-bookmarks) strip.
- **Bottom** — the [status toolbar](#5-global-status-toolbar).

The left divider is draggable to resize the sidebar (default width 400px). The default landing panel is an informational **"Reactome WebBench: Schema View"** welcome card (no controls).

### 8.1 Schema class tree (left)

A fully-expanded tree of Reactome classes. Each node offers:

- **Class-name link** → class attributes page (`/schema_view/class/{ClassName}`).
- **`[count]` link** → the database instance list (`/schema_view/list_instances/{ClassName}`). This is the number of instances in the database.
- **`(localCount)` link** — shown only when you have staged changes for the class; opens the staged/local list (`/schema_view/local_list_instances/{ClassName}`).
- **Add icon** (`add_box`, tooltip **"Click to create new {ClassName}"**) → creates a new instance of that class and opens it in the editor. Hidden for abstract classes.

Counts update automatically as you create, commit, update, or delete instances.

### 8.2 Class attributes page

Heading: **"Attributes of class '{ClassName}'"**. A sortable table (all columns sortable) with these columns:

- **Attribute Name**
- **Cardinality** (`1` = single-valued, `+` = multi-valued)
- **Value Type** — for `Instance` types, links to the allowed class page
- **Category** (Mandatory / Required / Optional / NoManualEdit)
- **Attribute Origin** — the class that defines the attribute (links to that class)
- **Defining Type**

Rows for the class's **own** (non-inherited) attributes are highlighted in color. A footer legend explains the coloring, the bracketed instance counts, and the `+` cardinality marker.

### 8.3 List Instances page

The header toolbar shows the source:

- **`{ClassName}@Database`** — the database-backed list.
- **`{ClassName}@Staged`** — the local/staged list (only your changed/new/deleted instances for that class).

**Species filter:** for classes with a species slot (Pathway, Reaction, Complex, EntityWithAccessionedSequence, ReferenceGeneProduct, and others), a filter at the right of the toolbar offers **All** (default), **Human**, and **Non-human**. It narrows whatever the list is already showing — combinable with the search box or an advanced search — and the download button exports the filtered set. The choice is kept in the URL, so reloading or sharing the link preserves it. An instance with no species at all appears under neither Human nor Non-human.

**Table columns:** **dbId**, **Display Name**, and per-row **action buttons**.

- In the **dbId** column, updated instances show a small gold `star` icon (tooltip **"Modified"**).
- Hovering a **Display Name** appends the schema class in gray brackets `[SchemaClass]`.
- Deleted rows are shown with a distinct (deletion) highlight rather than being hidden.
- Empty state: **"No instance matching the search key"**.
- Pagination: page sizes **20 / 50 / 100** (default 20), with first/last-page buttons.

#### Search modes

- **Simple search:** type in the **Search** box and press **Enter** (matches display name / dbId). On a `@Staged` list, the name match ignores case and treats look-alike dashes (a hyphen, a non-breaking hyphen, an en dash, a minus sign), doubled or non-breaking spaces and invisible zero-width characters as the same, so a name can be typed as it reads. **Contains** in the advanced search over staged instances matches the same way.
- **Advanced search:** click the `manage_search` icon (**"Advanced Search"**) to switch modes. The search box becomes read-only and shows the composed query; build conditions in the filter panel:
  - **Select attribute** dropdown.
  - **Select operand** dropdown — supported operands: **Equal**, **Not Equal**, **Contains**, **IS NULL**, **IS NOT NULL**.
  - **Enter search term** input, with a **Search the query above** (`query_stats`) button.
  - **Enter** adds another condition; **Ctrl+Enter** completes and runs the search. Use the **Undo last** (`undo`) icon to remove the most recent condition. Switch back with the `manage_search` (**"Simple Search"**) icon.
  - A condition too long for one line, such as a long list of dbIds, is shown cut down to its first line; click its arrow (`expand_more` / `expand_less`) to show or hide the whole condition.

#### Download search results (CSV)

- After a search on a `@Database` list, a **Download search results** (`download`) icon appears in the search bar (not shown on `@Staged` lists, and only when there are results).
- You are prompted for a file name (`.csv` is appended if missing). The export contains the **full** result set, not just the visible page.
- CSV columns: `dbId`, `displayName`, `schemaClass`.

#### Per-row actions

A checkbox toggles row selection (`check_box_outline_blank` → **select**, `check_box` → **unselect**). Primary actions on the DB list:

- `launch` — **launch instance** (opens the instance editor in a **new tab**)
- `delete` — **delete instance** (opens the deletion dialog)
- `list_alt` — **show referrers**

Behind the **`more_horiz`** (**expand**) button:

- `content_copy` — **clone instance**
- `compare_arrows` — **compare two instances**
- `timeline` — **open event view** (event classes only)
- `bookmark` — **add bookmark** (when enabled; disabled for deleted rows)

#### List-level tools

Shown above the paginator with a **"Selected Instances: {n}"** count:

- `check_box_outline` — **Select all on page**
- `deselect_all` — **Deselect all**
- `delete` — **Delete selected** (opens a bulk-delete confirm dialog)
- `compare_arrows` — **Compare instances** (only when **exactly 2** are selected)
- `edit_square` — **Batch Edit** (when ≥1 selected)
- `download` — **Download selected** (CSV, columns `dbId,displayName,schemaClass`; prompts for filename)
- `upload` — **commit all selected** (staged list only)

#### Related dialogs

- **Select an Instance** — a schema-class dropdown plus two tabs, **Database Instances** and **New and Updated Instances**, with a **Selected Instances** list; **OK** / **Cancel**. Single-valued targets show *"Only one value may be selected for {attribute}."*
- **Confirm Delete** (bulk) — *"Are you sure you want to delete these {n} instances?"* with a note that database instances are only removed after you commit the deletions; **Delete** / **Cancel**.

### 8.4 Batch edit

Batch edit applies a single change across many instances at once. Open it from the **Batch Edit** (`edit_square`) icon.

- If **no rows are selected**, an info dialog **"No instances selected"** asks you to select rows first.
- If your staged count exceeds **200**, an info dialog **"Too many changes"** blocks batch edit until you commit.

The dialog is titled **"Batch Edit for Selected Instances"**:

- **Attribute** dropdown (*"Select an Attribute to Edit"*) — only attributes common to all selected instances' classes, excluding `NoManualEdit`.
- **Edit Action** — the actions available depend on attribute type and cardinality (below).
- **Batch Edit Summary** — a running description after each action (e.g. *"'X' set in 'attr' for N instances."*, with a note if some instances already had the value and were skipped).
- **Selected Instances** / **Removed Instances** lists — remove a row (`close`, **"remove instance"**) to exclude it, or restore it (`undo`, **"reset instance"**).
- **Close** finishes.

#### Actions by attribute type / cardinality

**Instance attributes**

- **Single-valued:** **Set via Creation**, **Set via Selection**, **Delete**
- **Multi-valued:** **Add via Creation**, **Add via Selection**, **Replace via Creation**, **Replace via Selection**, **Delete**

**Text / String attributes**

- **Single-valued:** **Set New Text**, **Replace Text**, **Delete** (a **New Value** / **Replaced Value** field appears)
- **Multi-valued:** **Add New Text**, **Replace Text**, **Delete**

**Numeric (Integer / Float):** a numeric input applies a scalar replace.

**Boolean:** a **True / False** radio group plus a **Set** button (disabled until you pick a value; tooltip *"Select True or False first"*).

For **Delete**, **Replace…**, and **Replace Text**, the tool first opens an **aggregated-values** dialog (*"Values of '{attribute}' for selected instances:"*) so you can pick exactly **which existing values** to target (with checkboxes, or launchable rows for instance values); **OK** / **Cancel**.

---

## 9) Instance editor

The instance editor is used both in Schema View (`/schema_view/instance/{dbId}`) and, embedded, in Event View. It is the same component in both places.

### 9.1 Breadcrumb / navigation history

When history is enabled (always in Event View), a breadcrumb bar shows the instances you have visited, each as a clickable **dbId** link (hover shows `SchemaClass: displayName`). Clicking an earlier crumb jumps back **and discards** the forward history after it. Deleting/committing the displayed instance removes it from history.

### 9.2 Toolbar

The title reads **"{SchemaClass}: {displayName} [{dbId}]"**. It turns **red** when the instance has unsaved edits or is new, and shows **strikethrough** when marked deleted.

**Always-visible buttons:**

| Icon | Tooltip | Notes |
|---|---|---|
| `checklist` | **Run QA Report** (or *"You may need to commit your changes first for the QA Report"* when edits are pending) | Icon is blue (not run), **green** (passed), or **red** (failed) |
| `list_alt` | **Show Referrers** | |
| `compare` | **compare to instance at db** / **turn off comparison** | Enabled only when a database copy is available; toggles the comparison column |
| `delete` | **Delete Instance** | Opens the deletion dialog |
| `upload` | **Upload** | Commits this instance; enabled only when there are changes |
| `download` | **Export event to DOCX** | Event classes only; blocked while staged instances are pending |
| `manage_search` | **Match new instance in database** | New instances only |
| `bookmark` | **Add Bookmark** | |

**Behind the `more_horiz` (expand) button:**

- `content_copy` — **clone instance**
- `compare_arrows` — **compare two instances** (opens a *"Compare {name} to"* picker)
- `merge_type` — **merge with another instance** (opens the [Merge Instances dialog](#98-supporting-dialogs))
- `swap_horiz` — **change schema class** (opens the [Change Schema Class dialog](#98-supporting-dialogs))
- `open_in_new` — **open at curator.reactome.org** (external; disabled for new instances)
- `account_tree` — **open schema view** *(in Event View)* / `timeline` — **open event view** *(in Schema View)* — event classes only
- `library_add` — **clone with subunits** *(Complex)* / **clone with contained events** *(Pathway)* — see [Deep cloning and disease variants](#910-deep-cloning-and-disease-variants)
- `dynamic_feed` — **deep clone set** *(DefinedSet)* — see [9.10](#910-deep-cloning-and-disease-variants)
- `biotech` — **create variant EWASs from a batch file** *(EntityWithAccessionedSequence)* — see [9.10](#910-deep-cloning-and-disease-variants)
- `call_split` — **clone the complexes and sets holding this EWAS for a variant** *(EntityWithAccessionedSequence without a disease)* — see [9.10](#910-deep-cloning-and-disease-variants)

### 9.3 Attribute Editing Quick Reference

| Attribute Type | Cardinality | Instance-editor actions | Batch-edit actions |
|---|---|---|---|
| Instance | Single | Set via Creation; Set via Selection; Delete; drag bookmark to set | Set via Creation; Set via Selection; Delete |
| Instance | Multi | Add via Creation; Add via Selection; Replace via Creation; Replace via Selection; Delete; drag bookmark to add; reorder; set Stoichiometry (`input`/`output`/`hasComponent`/`repeatedUnit` only) | Add/Replace via Creation/Selection; Delete |
| Text/String | Single | Edit in textarea; rich Text Editor (find/replace); undo | Set New Text; Replace Text; Delete |
| Text/String | Multi | Edit entries; add empty row; undo; reorder | Add New Text; Replace Text; Delete |
| Integer / Float | Single | Edit numeric value; undo | Replace via numeric input |
| Integer / Float | Multi | Edit numeric entries; add empty row; undo; reorder | Replace; Delete targeted values |
| Boolean | Single | Toggle true/false; undo | Set True/False on selected rows |

### 9.4 The attribute table

Columns: **Attribute**, **Value**, and (when comparing) a reference column headed **Database Value** (comparing to the DB copy) or the other instance's display name (comparing two instances). When your copy of an updated instance is out of sync with the database copy, a note above the table says so, and the table offers what you need to [bring it back in sync](#bringing-your-copy-back-in-sync-with-the-database).

**Attribute-name cell:** shows a category icon — **Mandatory**, **Required**, **Optional**, or **NoManualEdit** — and is color-coded:

- **Light-orange** = a Required attribute that is empty
- **Red** = a Mandatory attribute that is empty
- **Bold purple** = actively edited
- **Italic brown** = passively (automatically) edited
- **Bold + italic** = both

Hovering the attribute name shows a tooltip explaining its state. Hovering column headers reveals extra controls: **Sort attributes by name** (`sort_by_alpha`), **Sort by defined attributes** (`sort`), an **edited attributes** filter (`filter_list`), a category filter (`filter_alt` → Mandatory/Required/Optional/NoManualEdit checkboxes), and an **attributes having different values** filter on the reference column.

### 9.5 Direct value editing

- **String:** an auto-sizing textarea. **Enter commits** the edit; **Ctrl+Enter / ⌘+Enter inserts a newline** instead. On a Summation `text` attribute, an inline **Edit Text** (`edit`) pencil opens the rich [Text Editor dialog](#96-text-editor-dialog).
- **Integer:** numeric input, digits only (leading `-` allowed).
- **Float:** numeric input, one decimal point (leading `-` allowed).
- **Boolean:** a slide toggle; commits immediately.
- **NoManualEdit** attributes are read-only.
- **Undo/reset:** when the comparison column is shown, an `undo` icon in the value cell resets the attribute to the reference value (tooltip **"reset to the db value"** or **"set to the right value"**). When comparing two instances, it appears on actively edited attributes. In the database comparison, it appears on every attribute whose value differs from the database, including ones marked *changed in database* under the attribute name (changed by someone else after you started editing).
- **Lock/unlock (database comparison):** an attribute that cannot be edited by hand (NoManualEdit, such as `modified` and `modifiedList`) and differs from the database shows a `lock` instead of `undo`. Click it to unlock (`lock_open`) and get the `undo` button; click again to lock it. Reset attributes lock again by themselves. `modified` and `modifiedList` lock, unlock and reset as a pair. See [Bringing your copy back in sync with the database](#bringing-your-copy-back-in-sync-with-the-database).
- **Multi-valued** attributes support **drag-to-reorder** (except NoManualEdit) and an extra empty row to add a new value.

### 9.6 Instance-valued slot action menu

For instance-valued attributes, open the action menu by clicking the edit pencil/fab or **right-clicking** the value. An empty slot shows an **Edit** button (tooltip **"Set value"** / **"Add value"**); a populated slot shows an edit pencil (**"Edit value"**).

- **Single-valued:** **Set via Creation** (`add_box`), **Set via Selection** (`search`), **Delete** (`delete`)
- **Multi-valued:** **Add via Creation** (`add_box`), **Add via Selection** (`search`), **Replace via Creation** (`switch_access_shortcut_add`), **Replace via Selection** (`find_replace`), **Delete** (`delete`)
- **Stoichiometry** (`tag`) — shown only for the multivalued stoichiometry attributes (`input`, `output`, `hasComponent`, `repeatedUnit`) on a populated value; opens the [Set Stoichiometry dialog](#98-supporting-dialogs).
- **Show Referrers** (`list_alt`) — shown on any populated instance-valued slot; opens the [Referrers page](#98-supporting-dialogs) for that value in a new tab.

"via Creation" opens the **Create a New Instance** dialog (pick a schema class, fill in attributes); "via Selection" opens the **Select an Instance** dialog.

#### Stoichiometry (number of copies)

For the multivalued attributes **`input`**, **`output`**, **`hasComponent`**, and **`repeatedUnit`**, a value can appear more than once (its **stoichiometry** = number of copies). There is no separate stoichiometry field in the add dialogs — you raise the count by **adding the same instance again** (duplicates are permitted for these attributes only), then fine-tune the exact count with the **Stoichiometry** action.

- A value with more than one copy is shown with a **`{n} ×`** prefix before its name (e.g. `3 × ATP [113592]`).
- When the value is editable, the count renders as a small clickable chip (tooltip **"Set stoichiometry"**); clicking it — or choosing **Stoichiometry** from the action menu — opens the **Set Stoichiometry** dialog. The chip also appears on hover for single-copy values so you can increase the count.

> **Species warning:** editing the `species` attribute first shows a warning that changing species may change the `stId` / `stableIdentifier`.

> **Circular reference:** putting an event directly into its own **`hasEvent`** or **`precedingEvent`** is refused, with a **Circular Reference** dialog. A precedingEvent *loop* between different events is allowed: two reactions that reverse each other legitimately precede one another. In a [batch edit](#84-batch-edit) the affected instances are left unchanged and counted in the edit summary instead of being reported one by one.
>
> Adding an event to a pathway that **already contains it somewhere below** is *not* refused — working that out meant asking the server about every pathway above the event, on every edit, and the edit was refused outright if any of those requests failed. You are told about it in the [Event View](#10-event-view) instead, which is the one place the hierarchy has to be a hierarchy: see [Circular references in the hierarchy](#circular-references-in-the-hierarchy).

**Bookmark drag-and-drop:** drag a bookmark onto a compatible slot to add/set it (valid targets highlight green, invalid red).

### 9.7 Text editor dialog

Titled **"Edit Text"**, a rich-text editor for long `text` attributes. A **Find and replace** (`find_replace`) FAB toggles the find/replace toolbar:

- **Search text** field (Enter or `search` icon runs the search) with a **`{current}/{total}`** match counter.
- **previous match** (`keyboard_arrow_up`), **next match** (`keyboard_arrow_down`), **clear** (`close`).
- **Replace** field with **Replace current match** (`redo`) and **Replace all** (`cached`).

Highlights are removed automatically when you click **OK** (keep changes) or **Cancel** (discard).

### 9.8 Supporting dialogs

- **Referrers** — titled *Referrers of "{name} [{dbId}]"*, grouped by attribute with counts; each referrer has a **launch** button. Shows **"Total Referrers: {count}"** (very large lists are truncated). In a deletion context, instances that would be structurally affected are shown in red. A link icon in the title bar (tooltip **"open in new tab"**) opens the same referrers as the standalone **Referrers page** below.
- **Referrers page** — a routed, bookmarkable page at `schema_view/referrers/{dbId}`, opened via the dialog's link icon above or the **Show Referrers** (`list_alt`) action on an instance-valued slot (see [9.6](#96-instance-valued-slot-action-menu)). It always opens in a **new tab**, so it never replaces the view you were on. Unlike the dialog, its URL is stable — it can be reloaded, bookmarked, or shared — and it lays the referrers out as a plain two-column table (referring attribute on the left, referring instances on the right, each a clickable link). A dbId that isn't a number, or that names an instance which can no longer be loaded, is reported directly rather than showing an empty table.
- **QA Report** — titled *QA Report for "{name}"*; passed checks show green **" Passed"**, failed checks render a table with clickable instance links.
<!-- Hidden for now: the Diagram Sync Check button is not shown in any view.
- **Diagram Sync Check** — titled *Diagram Sync Check for "{name}"*. Checks the pathway diagram of the pathway and of each of its sub-pathways against the database and lists every drawn event that doesn't match. It reads what is committed, not your staged changes. The issues are: a reaction's drawn inputs, outputs, catalysts, activators or inhibitors differ from the database (*"input out of sync"*, and so on), or *"precedingEvent out of sync: missing {dbId}"*, where a flow line joins two events but the event at the arrow end doesn't list the event at the tail end as a precedingEvent. Only flow lines between two events are checked, and a precedingEvent with no flow line drawn for it is not reported. The table has the columns **Event** (name and dbId), **Type** (pathway rows are shaded and their type is in bold), **Issue**, **Diagram DB_ID**, **Created** and **Modified**; click a column header to sort by it. The **Diagram** drop-down narrows the table to one diagram. Links open in a new tab, so the results stay open: the event, the missing precedingEvent, and the diagram's PathwayDiagram instance open in Schema View, and the `highlight_alt` button beside a precedingEvent issue opens the diagram in Event View with both events selected. When nothing is out of sync, the dialog says *"No sync issues found in N diagrams"*. Diagrams that have no diagram file can't be checked; the dialog says how many there are and links to each. **Re-run** checks again, for example after you have committed a fix.
-->
- **Delete** — titled *Delete "{name} [{dbId}]"*, with an optional structural-change warning and a **Show Referrers / Hide Referrers** toggle; **Delete** / **Cancel**. A separate **Confirm Delete** step notes that database instances are only removed after you commit the deletion. You may also be offered to **create a "Deleted" instance** to record the deletion.
- **Match Instances** — titled *Matched instances for {name}*; select an existing instance and click **OK** to navigate to it.
- **Create a New Instance** — pick a schema class, then fill in attributes; **OK** / **Cancel**.
- **Change Schema Class** — titled **"Change Schema Class"**. Shows the **Current class** and the instance as `{displayName} [{dbId}]`, then a **New schema class** dropdown listing the concrete classes (the current class excluded). On open it loads the class list and checks every referrer (**"Loading classes and checking referrers…"**). If the chosen class would break any reference, a block appears headed *"{NewClass} is not accepted by these referrers:"* listing each offending referrer as a clickable `{displayName} [{dbId}]` link (tooltip **"open in new tab"**, opens the referrer in a new tab) with the attribute and its allowed classes, plus the hint *"Resolve or remove these references before changing the class."* The **Change Class** button (`check`) stays disabled until a valid, conflict-free class is selected; **Cancel** (`close`) closes without changes. Applying keeps the same dbId, preserves shared attribute values (except `output`, which is left empty when the new class is **FailedReaction**), regenerates the display name, and reloads the instance (no separate confirmation step).
- **Set Stoichiometry** — titled **"Set Stoichiometry"**. Shows the value's display name and a **Number of copies** numeric input (minimum 1; **Enter** confirms), with a hint **"Currently {n}."** **OK** (`check`) applies the new count; **Cancel** (`close`) leaves it unchanged.
- **Merge Instances** — see [Merging two instances](#99-merging-two-instances).

### 9.9 Merging two instances

The `merge_type` button behind **more_horiz** merges the displayed instance with a second one. You first pick the second instance from the usual *"Merge {name} with"* list dialog — its class dropdown also offers the ancestor classes, so the second instance does not have to be of the same class. The **Merge Instances** dialog then labels the two instances **1** (the one you started from) and **2**, and offers two ways to combine them.

**Create a new merged instance and pick the values.** A brand new instance is created and you choose, attribute by attribute, which values it gets. Both originals are left completely untouched.

- **New instance class** — the class both instances share. Two instances of the same class merge into that class; otherwise the nearest common ancestor is used. When that ancestor is abstract and so cannot be instantiated (Complex and DefinedSet meet only at PhysicalEntity, for example), instance **1**'s class is used instead and the dialog says so — attributes that only instance **2**'s class defines cannot be carried over.
- **Single-valued attributes** `[1]` — a radio choice between instance **1**'s value, instance **2**'s value, or neither. Defaults to instance **1** when it has a value.
- **Multivalued attributes** `[+]` — a checkbox per individual value on each side, so you can build any combination. Everything is selected by default (the union). The chosen values are written in column order: instance **1**'s picks first, then instance **2**'s, with duplicates dropped (instances compared by dbId).
- **Row shortcuts** — `merge_type` takes both sides deduplicated, `clear` leaves the attribute empty. The **All rows: 1 / 2 / Both / None** buttons apply the same shortcut to every visible row.
- **Hide empty attributes** — on by default; turn it off to see attributes neither instance has a value for.
- Server-managed and provenance slots (`created`, `modified`, `reviewed`, `authored`, `_doRelease`, `releaseStatus`, …) are never offered, the same as when cloning.

Clicking **Merge** creates the instance, generates its display name, stages it as a new instance, and navigates to it.

**Merge one instance into the other.** Pick the direction; the *source* is merged away into the *target*.

- Every single-valued attribute the source has a value for **overwrites** the target's value.
- Every multivalued attribute's values are **appended to the end** of the target's list, skipping values the target already holds.
- A preview table shows exactly what will happen to each attribute of the target before you commit to it.
- Every instance referring to the source is **repointed at the target** and staged as an update. Referrers are loaded from the server first, so referrers not already open in your session are included too. The dialog shows the referrer count once you choose this mode (this is a heavier server query, so it is not run for the pick-and-choose mode) and blocks the merge if the source has more than 200 referrers — move those references in smaller batches, or merge in the other direction.
- The source is then **marked for deletion**.

Nothing reaches the database until you commit the staged changes; until then the merge can be undone by resetting the staged instances.

### 9.10 Deep cloning and disease variants

These tools, ported from the desktop Curator Tool, help you annotate disease variants without building every mutant instance by hand. They are behind the **more_horiz** button of the instance editor. **Create variant EWASs from a batch file** can also be opened from the `upload_file` button of the bottom status bar, next to **Load staged instances from a local file**, without opening an EWAS first. Everything they create is a staged new instance: it shows under **New Instances**, and nothing reaches the database until you commit it the usual way.

The cloning tools below copy every attribute except the ones a clone never inherits (`stableIdentifier`, `created`, `modified`, `authored`, `edited`, `reviewed`, `revised`, `_doRelease`, `releaseStatus`, `releaseDate`, `doi`, the review status, and the attributes that can't be edited by hand). Unlike the plain clone (`content_copy`), they regenerate the display name of each clone instead of calling it *"Clone of …"*. Attributes that point to other instances keep pointing to the same instances, unless the tool says otherwise.

**Clone with subunits** (`library_add`, on a Complex) clones the complex and, all the way down, every instance in its `hasComponent`. On a Pathway, **Clone with contained events** does the same along `hasEvent`. The dialog first lists every instance that will be cloned and how many there are. A subunit that occurs more than once, to give its stoichiometry or because two parts of the complex share it, is cloned once, and every occurrence points to that clone. Click **Clone** to create them; the new top-level complex or pathway opens.

**Deep clone set** (`dynamic_feed`, on a DefinedSet) clones the set and every member. It works only when every member is an EntityWithAccessionedSequence; otherwise the dialog says which members are not. The new set lists the cloned members. Each of these options is off until you tick it:

- **Rename the cloned members** — either **find/replace and prefix**, applied to each member's first name (the find text is matched as plain text), or **a name per member**, typed in the member table. The new name goes first in the clone's `name`.
- **Add a modified residue to each cloned member** — choose the class (default **ModifiedResidue**) and its `psiMod` (or `modification`, for classes that have one). Each member gets its own new residue, with `referenceSequence` set to that member's `referenceEntity`. Tick **Set the coordinate per member** to type a coordinate for each one. Other attributes of the residues can be edited afterwards.
- **Replace the compartment** of the cloned members and the new set.
- **Create a Reaction** with the original set as input and the new set as output, named *(auto-generated) {set name} Modification*.

**Create variant EWASs from a batch file** (`biotech`, on an EWAS, or `upload_file` in the bottom status bar) takes the tab-separated file of the desktop tool's variant import, one variant per row, with the columns `name`, `hasModifiedResidue` (the variant type), `compartment.DB_ID`, `FragmentReplacedModification.alteredAminoAcidFragment`, `DatabaseIdentifer.referenceDatabase.DB_ID`, `DatabaseIdentifier.identifier`, `disease.DB_ID`, `pmid` (optional) and `species.DB_ID`. Missense rows also need `startCoordinate` and `endCoordinate` columns. The rows name their own genes, so the EWAS you open the dialog from is not used. Click **Choose file…**; each row is checked and listed, with what is wrong with it if it can't be used. **Create *N* variants** then builds, for each usable row, the mutant EWAS and its modified residue. The `name` must follow the pattern of its variant type:

| Variant type | Name | EWAS coordinates | Modified residue |
|---|---|---|---|
| Missense (ReplacedResidue) | `KRAS G12D` | `startCoordinate` to `endCoordinate` | ReplacedResidue at 12, `psiMod` *glycine removal* and *L-aspartic acid residue* |
| Nonsense (NonsenseMutation) | `TP53 R213*` | 1 to 212 | NonsenseMutation at 213, `psiMod` *L-arginine removal* |
| Frameshift (FragmentReplacedModification) | `APC E1309Dfs*4` plus the altered fragment | 1 to 1311 (position + N − 2) | FragmentReplacedModification of 1309 to 1311 with the altered fragment |
| Fusion (FragmentInsertionModification) | `BCR(1-902)-ABL1(27-1130) fusion`, optional altered fragment | 1 to 902 of the first gene | FragmentInsertionModification at 903 of ABL1 residues 27 to 1130; with a fragment, also a FragmentReplacedModification at 902 |

The EWAS's `referenceEntity` (and the residue's `referenceSequence`) is the ReferenceGeneProduct with that gene name in the row's species. Identifiers and PMIDs are separated by `|`; each identifier becomes a new DatabaseIdentifier in `crossReference` (in **COSMIC** when the row gives no reference database), and a PMID not in the database gets a new LiteratureReference filled from PubMed. Each row reports whether it was created or what went wrong (a name that doesn't fit the pattern, a gene with no ReferenceGeneProduct in the species, a PsiMod that can't be found), and a row that fails doesn't stop the others. Click a created row to open its EWAS. To make disease versions of the complexes and sets holding the wild type, open the wild-type EWAS and use `call_split` (below).

**Clone the complexes and sets holding this EWAS for a variant** (`call_split`, on an EWAS with no disease) makes disease versions of the complexes and sets that contain the wild type, with the variant in place of the wild type. Choose the variant EWAS. The dialog finds every Complex and EntitySet that holds the wild type, directly or through each other, and shows them as a tree under the wild type. Complexes and sets that already have a disease are left out and listed below the tree.

- Tick the containers you want disease versions of. Ticking one also ticks every container between it and the wild type, since those must be cloned for the variant to reach it. You can't untick a container while a ticked container holds it.
- The table lists the containers that will be cloned, the deepest first, with the proposed name of each disease version. The wild type's name is replaced by the variant's wherever it appears in the container's first name; otherwise the variant's name is put in front. Edit any name before cloning.
- For each container, the table also lists the reactions that use it, as an input, through a catalyst activity or as a regulator, for your information. Reactions are not cloned.
- A set with other members besides the wild type keeps them in its disease version; only the wild type is swapped. Tick **drop the other members** to keep only the swapped-in ones in that set.

**Clone** creates the disease versions. In each one, the wild type, and every container that was cloned, is replaced by its new version, in the same order and as many times as before, so stoichiometry is kept. Parts that don't lead to the wild type are shared with the original, not cloned. Each clone gets the variant's `disease`. The dialog lists what it created; click **Open** to go to the top-level clone.

---

## 10) Event View

Event View (`/event_view`) combines tree navigation, pathway-diagram viewing/editing, and instance editing.

**Layout:**

- **Left panel** — event filter + event tree (or the staged-changes panel when toggled).
- **Top-right** — the pathway diagram.
- **Bottom-right** — the instance editor.
- **Right edge** — the BOOKMARKS strip.
- **Bottom** — the status toolbar.

Until you select an event, the right side shows a welcome banner (**"Reactome WebBench: Event View"**) with usage hints.

### 10.1 Layout controls

- Drag the **vertical bar** on the right edge of the tree to resize the tree width.
- Drag the **horizontal bar** between the diagram and the editor to change the split.
- Click the **BOOKMARKS** handle to open/close the bookmarks strip (drag to reposition).
- The status toolbar can **swap the tree for the staged-changes panel** in the left panel (the choice is remembered per session).

### 10.2 Event filter

- **species** dropdown — options: **All** (default), **Homo sapiens**, **C. elegans**, **D. melanogaster**, **Gallus gallus**, **Fugu rubripes**, **Mus musculus**.
- **filter** input — press **Enter** to filter by event **name** (text) or **dbId** (digits). Tooltip: *"Use text to filter for name and number for dbId. Use schema view for advanced search."* (Event View filtering is simple only; use Schema View for attribute-level search.)

### 10.3 Event tree

Each node row provides, left to right:

- **Expand/collapse** (`expand_more` / `chevron_right`).
- **Focus/unfocus** (`center_focus_strong`, tooltip **"Click to focus/unfocus"**) — isolates the node's ancestor path and descendants.
- **Add to diagram** (`new_label`, tooltip **"Click to add this event to diagram"**).
- **Create empty diagram** (`schema`, tooltip **"Click to create an empty diagram"**) — shown only for non-reaction nodes that don't already have a diagram.
- **Release flag** — an image with a native tooltip: released shows *"released. click to unrelease. shift + click to unrelease all under this event"*; not-released shows the release equivalent. **Shift+click cascades** the release/unrelease to the node and all its descendants; each toggle registers the instance as updated.
- **Class-name icon** — indicates Reaction, Pathway, BlackBoxEvent, Polymerisation, etc.
- **Event name** — click to load the event.

**Visual cues:** filter matches are **dodgerblue**; events **with** a diagram are **bold** (without are normal weight); the **focused** node has a light-blue background.

**Behaviors:**

- Clicking an event name navigates to the nearest ancestor that has a diagram and selects the clicked object in it. If no diagram exists in that branch, an info dialog explains you must create an empty diagram first.
- Adding a reaction to a diagram is blocked (with an info dialog) if the reaction is not contained by the displayed pathway.

#### Circular references in the hierarchy

An event that contains itself — directly, or through a chain of `hasEvent` relationships — has no meaning as a hierarchy and cannot be drawn as a tree. Such a relationship is **left out of the tree** and reported in a **Circular Reference in the Event Hierarchy** dialog: when the Event View opens, and also straight away if one of your own `hasEvent` edits creates one while the tree is on screen. For each one it names:

- the containment path, closed back on the event it starts from, e.g. *"Metabolism [10] > Glycolysis [20] > Metabolism [10]"*;
- the single edit that breaks it — *remove "Metabolism" from the hasEvent of "Glycolysis" [20]*;
- whether it is an **uncommitted edit** of yours (one you can still reset) or already in the database.

Everything else in the tree loads as usual, so you can navigate straight to the event named and remove the value. Until you do, that one relationship stays invisible in the tree — the events themselves are still there, under their other parents.

This is where you find out, rather than at the moment of editing: [adding an event to a pathway that already contains it](#96-instance-valued-slot-action-menu) is not refused, because establishing what already contains an event took a request for every pathway above it. The edit stays staged either way — the rest of the tree, including anything else added in the same edit, updates as usual.

> If the event hierarchy **cannot be loaded at all**, the dialog names a circular reference as the likely cause. An event recently added to a pathway that already contained it has to be removed from the database before the hierarchy can be built.

### 10.4 Pathway diagram

The diagram label shows the pathway name and **turns red when there are unsaved edits**; a `lock` icon (tooltip **"Diagram is locked by you"**) appears while you hold the editing lock.

**Selection stays in sync** across the tree, the diagram, and the instance editor — selecting in one highlights/loads in the others.

#### Diagram toolbar

A persistent toolbar sits above the diagram canvas with icon buttons (hover for tooltips) for the global, mode-level actions — these don't require right-clicking a specific element first:

| Icon | Action | Shown / enabled when |
|---|---|---|
| `edit` | **Enable Editing** | Not currently editing |
| `edit_off` | **Disable Editing** | Currently editing |
| `lock_open` | **Unlock Diagram** | You hold the editing lock |
| `add` | **Zoom In** | Always |
| `remove` | **Zoom Out** | Always |
| `zoom_out_map` | **Fit to Screen** | Always |
| `search` | **Find by dbId** | Always |
| `undo` | **Undo** | While editing, and there is a step to undo |
| `redo` | **Redo** | While editing, and there is a step to redo |
| `add_box` | **Insert Compartment** | While editing |
| `align_horizontal_center` | **Align Centers Vertically** | While editing, with 2+ alignable nodes selected |
| `align_vertical_center` | **Align Centers Horizontally** | While editing, with 2+ alignable nodes selected |
| `block` | **Disable All Resizing** | While editing, only appears if any compartment currently has resize widgets showing |
| `fact_check` | **Validate Diagram Against Database** | While editing |
| `brightness_4` | **Toggle Color Theme** | Always |
| `cloud_upload` | **Upload Diagram** | There are unsaved edits |
| `refresh` | **Reload Pathway Diagram** | Always |
| `description` | **Edit/Create PathwayDiagram** | Always |

**Find by dbId:** click the **search** icon to expand it into a small text field; type a dbId and press **Enter** to select that object and zoom/pan the view onto it, if it is currently displayed in this diagram. The field collapses back to the search icon once you search, or if you press **Escape** or click away without searching. If nothing in this diagram has that dbId, or what you typed isn't a valid number, you're told so directly rather than the search silently doing nothing.

**Validate Diagram Against Database:** while editing, click the **Validate Diagram Against Database** (`fact_check`) icon to scan everything drawn — PhysicalEntity nodes, sub-Pathway nodes, Compartments, and reaction structure (inputs, outputs, catalysts, regulators) — against the live database, catching cases where the diagram's saved layout has drifted from what curators have since committed (e.g. after a delete or an edit elsewhere). A wait dialog shows while it runs, then a **QA Report**-style dialog lists each check as **Passed** or a table of mismatches, with clickable instance links. A BlackBoxEvent must be drawn as an uncertain process (with a "?" in its reaction node); one that is not is reported too. If anything failed, an **Auto-Fix** button corrects the live diagram to match the database — it does not save automatically, so you can review the result (and undo it, like any other edit) before choosing **Upload Diagram** yourself.

**Right-click** also opens the classic context menu — it still offers most of the actions above (both access points work identically) plus every element-specific action, context-sensitive to what you clicked. Zoom In / Zoom Out / Fit to Screen / Find by dbId are toolbar-only (view-level controls, not tied to any right-clicked element):

*Always:*
- **Enable Editing** / **Disable Editing**
- **Undo** / **Redo** (while editing)
- **Toggle Color Theme**
- **Reload Pathway Diagram**
- **Edit/Create PathwayDiagram**

*Conditionally:*
- On a reaction edge: **Add Edge Point**, **Enable/Disable Edge Editing**
- On a reaction node, while editing with edge editing enabled: **Remove Reaction**
- **Add Flow Line** (select an entity and shift-select a pathway node, or the other way round, then right-click one of them; the modifications shown on an entity are selected with it but don't count) / (on a flow line) **Add Edge Point**, **Remove Flow Line**
- **Unlock Diagram** (when you hold the lock)
- **Resize** / **Disable Resizing** (nodes/compartments)
- **Delete Compartment**, **Insert Compartment**
- **Remove Edge Point**
- On a pathway node (both process nodes and encapsulated/nested-diagram nodes): **Delete Pathway** (while editing, when deletable), **Go to Pathway** (always, navigation only)
- With multiple nodes selected: **Align Centers Vertically**, **Align Centers Horizontally**
- **Upload Diagram** (when there are unsaved edits)

**Before you can edit** a diagram, you must commit any staged Event / PhysicalEntity / Regulation / CatalystActivity / PathwayDiagram instances (you'll get an info dialog otherwise), and a PathwayDiagram instance must exist. Editing acquires a **lock**; if someone else holds it, you'll see a "locked" dialog.

**Open/Create PathwayDiagram (duplicate-safe):** **Edit/Create PathwayDiagram** first checks whether a PathwayDiagram already exists for the pathway. If so, it **opens the existing one** (preventing accidental duplicates); if not, it **creates a new** PathwayDiagram (named *"Diagram of {pathway}"*) and opens it.

**Uploading diagram changes:** **Upload Diagram** shows a spinner while uploading and reports success/failure via an info dialog (and requires a default person). Actions that would discard unsaved edits (reload, unlock, go-to-pathway, disable editing) first prompt with an **"Unsaved Changes"** dialog offering **Cancel / No (discard) / Yes (upload)**. The diagram also auto-backs-up periodically and on navigation.

#### Undo / Redo

While editing, most edits push an undo step: adding/removing an edge point, deleting a reaction or flow line, adding a flow line or event, deleting/inserting a compartment, deleting a pathway node, aligning centers, and moving or resizing a node/compartment (one step per drag gesture, not per pixel moved). Use the toolbar's **Undo**/**Redo** buttons, the right-click menu, or the keyboard shortcuts below. The history is per editing session — it resets whenever the diagram is (re)loaded (opening editing, reloading, or a cross-tab sync from another window).

#### Compartment resizing

Clicking **Resize** on a compartment or PE node shows four corner drag handles; drag one to resize, or click **Disable Resizing** to remove them. If handles are ever left showing with no reachable **Disable Resizing** action (e.g. after reloading an older backup), use the toolbar's **Disable All Resizing** button — it clears every resize handle in the diagram in one click regardless of which compartment it belongs to. Resize handles are also now excluded from backups/uploads/undo snapshots so this situation shouldn't recur.

### 10.5 Instance editor in Event View

The lower panel is the same [instance editor](#9-instance-editor) described above, with history (breadcrumb) enabled and edits kept local to the session. Edits propagate live: renaming, changing `hasEvent`, or toggling `doRelease` updates the tree and diagram immediately. In-place DB comparison stays in Event View; **compare two instances** hands off to a Schema View comparison route.

---

## 11) Gene2Path app

Gene2Path (`/gene2path`, opens in a new tab, no login required) uses LLM services to help annotate a gene against Reactome pathways.

**Title:** *"Gene2Path: Use LLM to Annotate a Gene in Reactome"*.

### Basic usage

1. In **"Enter a gene:"**, type a gene symbol (a default is prefilled).
2. Click **Submit** (`publish` icon, tooltip **"Submit gene for processing"**).
3. Optionally open **Settings** (`settings` icon, tooltip **"Edit Configurations"**) before submitting.

An **indeterminate progress bar** shows while the query runs.

### Settings / configuration

- **Choose Interaction Source** — **"IntAct & BioGrid Protein-Protein Interactions"** (default) or **"Reactome Functional Interactions"**.
- **Filter PPIs based on Reactome FIs** (checkbox, default on; only with IntAct & BioGrid).
- **Functional Interaction Score ≥** (0–0.9, default 0.8)
- **Top Pubmed Results:** (default 8)
- **Pathway Similarity Cutoff:** (0–0.9, default 0.20)
- **LLM Score Cutoff:** (default 3)
- **Top Pathways:** (0–20, default 8)
- **FDR: <** (1, 0.05, 0.01, 0.001, 0.0001, 0.00001; default 0.01)
- **Reset** (`refresh`) restores defaults.

### Output

Results appear with a left **navigation menu** (smooth-scrolls to sections) and content cards:

- **Annotated Pathways** — **Summary** and **Details** (pathways the gene is already annotated in).
- **Predicted Pathways** — **Summary** and **Details**. Each predicted item shows *"PMID: … vs PATHWAY: …"* with a Semantic Score, LLM Score, and Pathway FDR. An expandable **"Click to process the full text paper"** panel extracts relationships and source text; if the PDF isn't found, you can upload one (**Choose a File**).
- **Protein-Protein Interactions Supporting Annotation** — per-pathway tables with columns **Interaction Partner** and **PMID** (PubMed links), plus a summary.

Failures show under a **"Failure"** heading.

> Gene2Path does **not** write to the curation database. Generated text links out to reactome.org and PubMed. Treat all output as curation assistance requiring review.

---

## 12) Paper2Path app

Paper2Path (`/paper2path`, opens in a new tab, **login required**) drafts a Reactome annotation from one paper, or from several at once: its reactions with their participants, the quotes from the papers that support them, and a list of what needs your attention. You review the draft, refine it by chat, and load it into your staged instances.

> **Experimental:** treat the results as drafting support, and review them before you commit.

### Start an annotation

The page, **Paper annotation**, has the **Papers to annotate** card, for papers you already have in mind. (A second card, **Find papers for a gene**, is hidden for the time being; see below.) An annotation can be drawn from one paper or from several, in any mix of PubMed IDs and PDFs:

- **PubMed IDs**: type one or more, separated by spaces, commas or new lines. The papers must be open access in PubMed Central. An ID typed twice is used once. If one is not a number (up to 9 digits), *"Every PubMed ID must be a number (up to 9 digits)."* is shown and **Annotate** is disabled. Whether each paper is a review article is read from PubMed.
- **Add PDFs** (`upload_file`): for papers that are not in PubMed Central, up to 50 MB each. You can pick several at once, and click **Add PDFs** again to add more. Each PDF is listed with a **Review** checkbox and a remove (`close`) button. Tick **Review** for a review article. The same file added twice is kept once.
  - Paper2Path looks up each PDF's **PubMed ID** for you, from its DOI or its title, and fills it in under the file name with a line saying how it was found (for example *"Found by its DOI: …"*). Change it if it is wrong, or clear it. With a PubMed ID, the reactions from that PDF cite the paper; without one, they have no literature reference until you give it one (in the annotation's header, see below). An ID that is not a number is pointed out and **Annotate** is disabled.
  - While the PubMed IDs are being looked up, a panel covers the card (*"Looking for the PubMed ID of 2 PDFs in PubMed…"*), so the annotation does not start without them. It usually takes a few seconds. **Stop waiting** gives up: the PDFs still being looked up then have no ID (*"Not looked up (you stopped waiting)"*), and you can type it yourself.
- **Focus gene** (optional): the protein you care most about in the papers.

Reactome needs direct evidence, so a research paper keeps only the reactions its own results show, and drops those it only cites from earlier work. A review article also keeps the reactions it cites. A PDF counts as research unless you tick **Review**.

Beside **Annotate**, a count such as *"2 PDFs + 1 PubMed ID"* shows what will be annotated. Several papers are merged into **one** annotation, and a reaction that more than one paper describes cites them all.

Annotating usually takes a few minutes, longer for a long paper or for several papers. You can leave the page; the annotation stays in your list.

### Find papers for a gene

> **Hidden for the time being:** this card is not shown on the start page while it is being reworked. The description below is kept for when it returns.

**Find papers for a gene** suggests the papers worth annotating a gene from. Type a gene symbol, such as `PINK1` or `HLA-A`, and click **Find papers** (or press Enter). Paper2Path searches PubMed for the gene, re-ranks what it finds, and has a language model judge how useful each paper is for a Reactome annotation. A symbol with anything but letters, digits, dots and dashes is pointed out (*"A gene symbol has only letters, digits, dots and dashes, such as PINK1 or HLA-A."*) and is not searched.

The search usually takes a minute or two. Meanwhile the card shows a progress bar and the current step, such as *"searching PubMed"*. You can leave the page: when you come back in the same tab, the card picks the search up again. **Stop waiting** puts it away.

The papers are then listed best first, each with its title (a link to PubMed), PMID, year, a **score** out of 10 for how useful it is, its **evidence type** (`DIRECT`, `INDIRECT`, `INSUFFICIENT` or `NONE`), and one sentence on why. The papers in PubMed Central that the judge found annotatable are ticked; tick or untick any of them. A paper that is not in PubMed Central cannot be ticked (*"Not in PubMed Central: to annotate it, add its PDF under Papers to annotate."*).

**Annotate selected** starts one annotation from the ticked papers, with the gene as the focus gene, and opens it. **Clear** puts the list away.

**Your annotations** lists every annotation you have started, with **Paper(s)** (the PMID or file name, or for several papers how many there are and which), **Status** (`queued`, `running` with the current step, `ready` or `failed`), **Reactions**, **Open issues** and **Started**. Click a row to open it. Your annotations are kept on the server, so they are still there after you log out and back in, from any browser, with every change you accepted.

To delete an annotation, click the delete button (`delete`) at the end of its row, then **Delete** to confirm (or **Cancel**). It is removed for good, together with any PDFs you uploaded for it, so you can start the same papers again or tidy up the list. An annotation that is still `queued` or `running` can't be deleted: wait until it finishes. Deleting an annotation does not touch your staged instances.

### Inside an annotation

The header shows the paper (PMID or file name), the focus gene and the status, with a back arrow (`arrow_back`, *"All annotations"*). For an annotation of several papers, it shows *"N papers"* followed by each paper's PMID or file name, with *· review* after a review article. An annotation of one review article shows *review article* in the header. While the papers are being annotated, the page shows the current step; if it failed, the reason.

For each uploaded PDF, the header shows its PubMed ID, or *no PubMed ID*. **Set PubMed ID** (or **Change**) opens a field: type the ID, or click **Find in PubMed** to look for it again (a panel covers the page while it looks, with **Stop waiting**), check what was found, and click **Save**. Saving an empty field removes the ID. The reactions from that PDF then cite the paper (or stop citing it); load the annotation into your staged instances again to bring the change in.

When the annotation is ready, there are five tabs on the left (**Reactions**, **Entities**, **General issues**, **Network** and **Usage**) and the **Chat** panel on the right. Each issue is shown with the reaction or entity it is about, together with the fix suggested for it, so you can look into it and settle it in one place. Whatever you accept, resolve, dismiss, keep or remove in one tab is shown in every other tab straight away.

#### Reactions

The list on the left shows every extracted reaction, with its key (such as `r3`; point at the key to see the reaction's equation). On each row:

- the checkbox chooses whether the reaction is loaded into your staged instances (see [Load into staged instances](#load-into-staged-instances)). **All**, above the list, checks or clears every reaction, and *"N of M checked to load"* shows how many are checked. A reaction that can't be loaded has its checkbox disabled;
- a bar under the name shows how confident the review is that the reaction is right: red below 40%, orange below 70%, green above. Point at it to see the number. A reaction the language model has not reviewed has no bar;
- **Keep?** means the reaction may not belong in the annotation, because it may not be a molecular reaction or no result of the paper shows it. Point at it to see why, and decide in the reaction panel (**Keep this reaction?**);
- a `content_copy` icon means Reactome appears to have the reaction already;
- a coloured count shows its open issues (red: needs action; orange: warnings). Notes, and issues that wait on a keep-or-remove decision, are not counted.

**Sort** orders the list **As in the paper** (the order the reactions were drafted in), **Needs attention first** (reactions to keep or remove, then by their saved review: fix first, needs fixing, worth a look, no problems found), **Lowest confidence first**, or **By name (A–Z)**. **Check all** (`fact_check`), above the list, reviews every reaction again with the language model and updates the reviews, the confidence bars and the issues, so it can take a while.

Click a reaction to see its details on the right, from top to bottom:

- name and reaction type, with **Check this reaction** (`fact_check`; **Re-check this reaction** once it has been checked), which runs the rule checks and the model review again, for example after you changed the reaction, and **Remove this reaction** (`delete`);
- the review saved with the annotation: **Fix first**, **Needs fixing**, **Worth a look** or **No problems found**, the reviewer's confidence, "may not be a molecular reaction" when the reviewer thinks so, and one sentence on the most important thing to do;
- **Keep this reaction?**, only for a reaction that may not belong in the annotation: the reasons it was questioned, and any other reaction it may describe the same event as. **Remove** takes it out of the annotation (with its issues); **Keep** dismisses the reasons, and its other issues then count like any others;
- **Reactome appears to have this reaction already** or **Similar to an existing reaction**, with the existing reaction's name and dbId (click it to open the reaction in Schema View in a new tab), its stable id and why it matches. A reaction recorded as an existing Reactome event says so, with a link;
- [**As Reactome instances**](#as-reactome-instances);
- **About its entities**: each entity of the reaction with its role (*input*, *output*, *catalyst*, *activated by*, *inhibited by*, *required by*, or *part of* a complex or set), its modifications, its UniProt or ChEBI identifier, its [compartment](#compartments), any existing Reactome instance it uses (*in Reactome*, with a link), and a *needs …* flag for anything that could not be resolved. Click an entity's name to open it in **Entities**. An entity's own issues and their suggested fixes are listed under it, so you can, for example, accept a suggested compartment right here. The reaction's compartments are listed at the top;
- **Other suggested fixes**: fixes for this reaction that no issue below links to;
- **Issues**: the reaction's open issues (see [Issues and suggested fixes](#issues-and-suggested-fixes));
- **Notes**: the reaction's notes, which are for information;
- **Evidence (N)**: each quote from the paper with its page, section and figure. In an annotation of several papers, each quote also has a tag saying which paper it is from (its PMID or file name). *verbatim* means the quote was found word for word in the paper, *close match* that it differs slightly (usually PDF symbols or hyphenation), and *not found in paper* that it could not be found.

**Remove this reaction** asks you to confirm without moving anything on the page: **Cancel: keep it** appears exactly where the button was, and **Remove** beside it, so a click without moving the mouse (or a double-click) cancels. Removing takes the reaction out of the annotation with its issues and suggested fixes, marks a proposed edit of it as no longer applying, and selects the next reaction in the list. Load the annotation into your staged instances again afterwards, as after any change.

#### Issues and suggested fixes

Issues are what Paper2Path found worth your attention: a reaction that may not be one, a catalyst no quote supports, an identifier that could not be found, a compartment the paper does not give, and so on. Each is listed where it belongs: a reaction's issues in its panel, an entity's in its panel (and under the entity in the panel of every reaction that uses it), and the rest under **General issues**.

- Each issue has **Resolve** and **Dismiss**, and **Reopen** once settled. **Resolved or dismissed (N)** shows the settled ones again.
- When Paper2Path suggests a fix for an issue, the fix is shown right under it (**Suggested fix**). Like a proposal in the chat, it shows why, what it changes and the quotes behind it. Nothing changes until you click **Accept**; **Reject** discards it. An accepted fix settles its issue. Applying a fix takes a few seconds, since the whole annotation is checked again: the card says *Applying the fix and updating the annotation…*, a thin bar runs along the top of the window, and **Accept**, **Reject**, **Resolve**, **Dismiss**, **Keep** and **Remove** wait everywhere on the page until the update is shown. You can keep reading and scrolling meanwhile.
- An issue of a reaction that may be removed (see **Keep this reaction?**) is greyed out, with *"matters only if you keep the reaction"*.
- Notes are held back behind **Notes (N)** in an entity's list; a note that comes with a fix, such as a suggested compartment, is always shown.

After accepting a fix, load the annotation into your staged instances again to bring the edit in.

#### As Reactome instances

At the top of the reaction and entity panels, open at first (click the heading to fold it), **As Reactome instances** shows what **Load into staged instances** will create, as Reactome's data model holds it: the instance's class (for example *Reaction* or *EntityWithAccessionedSequence*), its display name, *new* with its temporary dbId, and each of its attributes with their values.

- A **new instance** in an attribute (marked *new*) opens in place when you click it, so you can follow a reaction to its catalyst activity, its proteins, their references and modified residues. An instance already open above is marked *shown above* rather than repeated.
- An **existing Reactome instance** (a compartment, species, reference entity, GO activity, PSI-MOD term, literature reference, or an entity or event the annotation reuses) shows its display name and dbId. Click it to open it in Schema View in a new tab.
- An entity that uses an existing Reactome instance as it is shows that instance, with a link, instead of a new one.

#### Compartments

Paper2Path gives each protein, gene and small molecule the compartment the paper places it in, reaction by reaction, from what the text says: *"beta-catenin accumulates in the cytoplasm before translocating to the nucleus where it partners with TCF/LEF"* puts beta-catenin in the nucleoplasm for that binding, and in the cytosol before it moves. A reaction can involve several compartments (a membrane receptor and a cytosolic partner, a translocation). A molecule placed in two compartments becomes two entities, as in Reactome, and an existing Reactome instance of it is used when exactly one matches.

A compartment is set only when the paper says or shows where the molecule is. Otherwise the entity has none, and a likely compartment from general knowledge is offered as a suggested fix (*"place … in … (suggested from general knowledge …)"*); it is never set without you. Accepting it records the compartment as your own assertion.

Each entity's compartment is shown as a label:

- green: **stated** in the paper; blue: **shown** by its experiments (fractions, imaging); purple: taken from its **parts** (every component of a complex is placed there); grey: set by you;
- dashed *no compartment*: the paper does not say; the suggestion, if any, is named when you point at it.

Point at a label to see how it was found and the sentence of the paper it comes from.

#### Entities

**Entities (N)** lists every protein, gene, RNA, small molecule, complex and set in the annotation, with its kind, its compartment label, a `storage` mark if it uses an existing Reactome instance, and its number of open issues. Type in **Filter** to find entities by name, UniProt accession or compartment. **Sort** orders them **As in the draft**, **Needs attention first** or **By name (A–Z)**.

Click an entity to see, on the right:

- its name, kind, organism (when not human), key, any *needs …* flag, and *Also called …* with the other names it goes by (for example the paper's own name for a viral protein renamed after its gene);
- [**As Reactome instances**](#as-reactome-instances);
- **Compartment**: its label, how it was found and the sentence of the paper;
- **Structure**: its **Components** or **Members**, and the complexes or sets it is **Part of**; click one to open it;
- **Used in reactions (N)**: each reaction it takes part in, with its key and role; click one to open it in **Reactions**;
- **Issues**: its issues with their suggested fixes, as in a reaction panel.

Clicking an entity's name in a reaction's **About its entities** opens it here.

#### General issues

**General issues (N)** lists the papers of the annotation (with *· review* for a review article, and each PDF's PubMed ID) and the issues about the annotation as a whole or its papers rather than one reaction or entity, for example a paper without a PubMed ID, each with **Resolve** and **Dismiss**.

#### Network

Every reaction and the entities it involves, drawn as one network. The legend under it explains the node shapes (protein, small molecule, complex, set, reaction), the dashed outline of an entity whose identifier was not resolved, the double outline of a reaction Reactome has already, and the line styles.

- **Click a reaction** to select it. Its details are shown in the panel to the right of the network, the same details as in **Reactions** (issues, fixes and **As Reactome instances** included), and everything that is not part of it is greyed out. The selected reaction is also greyed around when the tab is first shown, so you can find it.
- **Double-click a reaction** to open it in **Reactions**.
- **Click an entity** to grey out everything except the reactions it takes part in and the entities beside it.
- **Click the background** to clear the greying.
- **Re-layout** (`auto_fix_high`) arranges the network again; **Fit** (`fit_screen`) fits it in the view. Where you drag nodes, and the zoom, are kept when you come back to the tab.
- **Resize the panels**: drag the bar between the network and the reaction panel. Double-click the bar to put it back to its usual width. With the bar selected, the arrow keys move it (`Shift` for bigger steps) and `Home` puts it back. The width is remembered. In a window narrower than about 800 pixels, the panel goes under the network.

#### Usage

How many language-model tokens each step used (reading the paper, merging duplicate reactions, cross-model review, building the draft, reaction checks, chat), with a total. **Reaction checks and chat turns, one by one** lists each of them. For an annotation reused from a saved result, rows marked *saved run* show what the original run used, and **Spent in this session** shows what was spent now. Steps that use no model, such as checking quotes or resolving identifiers, are not listed.

### Refine by chat

Ask about the paper or ask for a change, for example *"Add the damage condition to the Parkin ubiquitination reaction."* Press `Enter` to send, `Shift+Enter` for a new line, and **Stop** to cancel a reply. Tick **About the selected reaction** to ask about the reaction selected in the tabs. The assistant's replies are formatted (headings, lists, bold, tables, code and links), as in **Ask the Graph**; your own messages are shown as you typed them.

The assistant only **proposes** edits. Each **Proposed edit** shows why, what it changes, and the quotes behind it (**Show N supporting quotes**). Nothing changes until you click **Accept**; **Reject** discards it. A change to what a reaction is needs a quote from the paper.

The assistant can also look things up in Reactome, for example *"How does Reactome model PINK1?"* or *"Which reactions does gilteritinib take part in?"*: search by name (pathways, reactions, proteins, complexes, sets, small molecules and drugs), open an instance with its inputs, outputs, catalysts, regulators, literature and pathways, list the existing entities for a UniProt accession, ChEBI ID or Guide to Pharmacology ID with their compartments, and list the reactions a molecule takes part in. Its answers say when they come from Reactome rather than from the paper, and what it finds in Reactome is never used as evidence for a reaction. It reads a Reactome release, so very recent curation may be missing.

### Load into staged instances

**Load into staged instances** (`playlist_add`, in the header) puts the reactions you checked in **Reactions** into your staged instances, with what they need. The button says how many, for example **Load 3 reactions into staged instances**, and stays disabled until at least one reaction is checked. Nothing is checked at first. Your choice is remembered in this browser for each annotation. The annotation's pathway comes too only when every reaction is checked.

A dialog first shows how many reactions and instances come in and how many staged items they replace. It also says what happened to the papers the reactions cite:

- A paper Reactome already has a literature reference for uses that reference.
- A new literature reference is filled in from PubMed, as when you type a PubMed ID in Schema View. One that could not be filled in is named in the dialog and loaded with the PubMed ID only: enter the PubMed ID again in Schema View to fill it in.
- A PDF with no PubMed ID gets a reference named after the file. Enter its PubMed ID in Schema View to fill it in. What you have staged is saved to a backup first, and nothing is replaced if the backup fails; your default person and bookmarks are kept. Afterwards, **Open schema view** opens Schema View in a new tab.

After you accept edits in the chat, a banner reminds you to load again to bring them in. Changes you made by hand to the loaded copies are overwritten. In Schema View, a loaded reaction, catalyst or regulation has an **Evidence** button showing its quotes, and, for an annotation of several papers, which paper each one is from. Paper2Path does not write to the database: review and commit the staged instances as usual.

---

## 13) Ask the Graph

Ask the Graph (`/graph_query`, opens in a new tab, **login required**) answers questions about the curation database written in plain English, for example *"Which reactions in R-HSA-109582 have no catalyst?"*. A language model turns the question into database (Cypher) queries, runs them, and writes the answer. It **only reads** the database: it cannot create, change or delete anything, and it does not see your staged, uncommitted changes.

**Asking:** the question box is at the top of the page. Type your question and press `Enter`, or click the send (`arrow_upward`) button; `Shift+Enter` starts a new line. When the conversation is empty, a few example questions are shown below the box; click one to ask it. Your questions and the answers appear below as a conversation, with **Querying the graph…** shown while an answer is being worked on, which can take a little while.

**Each answer shows:**

- the answer, formatted: headings, lists, bold and italic text, code, tables and links are shown as such. Links open in a new tab;
- **Results (N rows)** — the rows returned by the last query that worked. `N+` means there were more rows than are shown.
  - When the rows hold dbIds, they are shown as an **instance list**, the same list as on the [List Instances page](#83-list-instances-page). The instances are listed under the most specific class they all share, so a mix of Reactions and BlackBoxEvents is listed as ReactionlikeEvents. You can search the list by name or dbId, narrow it with the advanced search and the species filter, page through it, and download it. Each row has **launch instance** (`launch`) and **show referrers** (`list_alt`); select rows to **Download selected** (`download`) or **Bookmark selected** (`bookmark`) them. Clicking a dbId or a name opens the instance in Schema View in a new tab, so the conversation stays where it is. The conversation is kept only while the page is open: leaving or reloading the page starts a new one. The list only covers the instances in the result: searching it narrows the result rather than searching the database.
  - When a result has more than one set of dbIds, such as reactions and their catalysts, buttons above the list switch between them.
  - A result with no dbIds is shown as a table of the rows as the query returned them.
- **Cypher (N)** — every query that was run, in order, with its row count or the error it hit (a failed query is marked with a red bar), and a **Copy Cypher** (`content_copy`) button.

**Follow-up questions** build on the earlier ones in the conversation, so *"only the human ones"* narrows the previous answer. **New conversation** (`restart_alt`, below the question box) starts over.

**Keeping the conversation:** the conversation stays with the browser tab. When you leave the page and come back in the same tab (with **Back** after opening an instance, from the menu, or by reloading), your questions, the answers and results, a question you had started typing, and the scroll position are restored, and follow-up questions still build on the earlier ones. A new tab starts with an empty conversation, and closing the tab ends it. A question that was still being answered when you left is shown with *"The page was left before the answer arrived. Ask again to get it."* The conversation is only restored for the curator who had it. A very long conversation with large results may not all fit in the browser's storage; then the oldest questions are left out.

**Errors:** *"Your session has expired. Please log in again."* means your login is no longer accepted. *"The graph query service is not reachable from here."* means the query service is not running or this copy of the site has no access to it. A locally run copy needs the query service running locally too. Neither one logs you out.

> Answers are generated by a language model. Check the Cypher and the results before relying on an answer for curation.

---

## 14) Help panel and guided tours

### Floating help panel

A round **help** button (`help_outline`, tooltip **"Open help"** / **"Close help"**) floats over the AI apps. It opens a context-sensitive drawer — **"Gene2Path Help"** or **"Paper2Path Help"** — with usage/reviewing sections and a footer link **"Open full Tutorial page"** (→ `/tutorial`).

### Tutorial page

The **Tutorial** (`/tutorial`) has a header, a row of **Launch interactive tour** buttons (Schema View, Event View, Gene2Path, Paper2Path), and tabbed reference content: **Getting Started**, **Schema View**, **Event View**, **Gene2Path**, **Paper2Path**, **Keyboard Shortcuts**, and **Workflows**.

### Guided tour overlay

A tour highlights UI elements step by step. The step card shows **"Step X / N"**, a progress bar, navigation dots, **Back** / **Next** (**Finish** on the last step), and an **End tour** (`close`) button.

> Launching the Schema/Event/Paper2Path tours while logged out will redirect you to login (those routes are protected).

---

## 15) Keyboard shortcuts

**Attribute editing**

| Key | Context | Action |
|---|---|---|
| `Enter` | Text / number field | Commit the current edit |
| `Ctrl+Enter` / `⌘+Enter` | Text area | Insert a newline at the cursor |

**Search & list**

| Key | Context | Action |
|---|---|---|
| `Enter` | Simple search box | Run the search |
| `Enter` | Advanced-search condition | Add another condition |
| `Ctrl+Enter` | Advanced-search condition | Complete and run the search |
| `Enter` | Event-tree filter | Apply the name / dbId filter |
| `Shift+Click` | Event-tree release flag | Toggle release for the event **and all children** |

**Pathway diagram editing**

| Key | Action |
|---|---|
| `Ctrl+Z` / `⌘+Z` | Undo |
| `Ctrl+Shift+Z` / `⌘+Shift+Z` / `Ctrl+Y` | Redo |

**Guided tour**

| Key | Action |
|---|---|
| `→` | Next step |
| `←` | Previous step |
| `Esc` | End the tour |

---

## 16) Common workflows

### A) Create and commit a new instance

1. In **Schema View**, click the **Add** icon next to a class in the tree.
2. Edit attributes in the instance editor.
3. Open the staged panel from the status bar.
4. In **New Instances**, select the instance and click **commit** (`upload`).
5. If matches are found, use the **"Matches Found"** dialog to resolve each one — choose **Do Nothing**, **Commit as a new instance**, **Use a DB instance instead**, or **Merge into a DB instance**, then **Apply**.

### B) Edit existing instances and review diffs

1. Open a class instance list and open an instance.
2. Edit fields (use the **compare** toggle and **referrers** as needed).
3. Review changes in **Updated Instances** (they open in comparison view).
4. Commit selected, or **undo** to reset.

### C) Delete with safety checks

1. Open an instance and click **Delete**.
2. Review the deletion dialog and referrers warning; confirm.
3. Commit the deletion from **Deleted Instances**. (Database instances are only removed after commit.)

### D) Batch-edit an attribute across many instances

1. In a list, select the target rows.
2. Click **Batch Edit** and pick the attribute and action.
3. For replace/delete, pick which existing values to target.
4. Review the summary; commit the resulting Updated Instances.

### E) Work in Event View with tree, diagram, and editor

1. Open **Event View**; narrow the tree with the species dropdown and filter box.
2. Click an event to load it into the editor.
3. Focus, add to diagram, or create an empty diagram as needed.
4. Select diagram objects to load related instances.
5. Enable diagram editing (commit prerequisite instances first), make changes (use **Undo**/**Redo** as needed), then **Upload Diagram**.
6. Commit staged instance changes from the status toolbar.

### F) Use bookmarks for fast assignment

1. Bookmark instances you reuse (from a list row or the editor toolbar).
2. Open the **BOOKMARKS** strip.
3. Drag a bookmark onto a compatible attribute slot (green = valid) to set/add it.

### G) Change an instance's schema class

1. Open the instance and click the **expand** (`more_horiz`) button in the editor toolbar.
2. Click **change schema class** (`swap_horiz`) to open the **Change Schema Class** dialog.
3. Pick a **New schema class**. WebBench checks every referrer against the new class.
4. If any referrer would no longer accept the instance, resolve or remove those references first (open each offending referrer in a new tab from the list), then reopen the dialog.
5. When the class is conflict-free, click **Change Class**. The dbId is kept and shared attribute values are preserved (a **FailedReaction** gets no `output`); commit the resulting Updated Instance.

### H) Set stoichiometry on a multivalued value

1. In the editor, add the same instance to an `input`/`output`/`hasComponent`/`repeatedUnit` attribute as many times as needed, **or** add it once.
2. Click the **`{n} ×`** chip on the value (or choose **Stoichiometry** from its action menu).
3. Enter the **Number of copies** and click **OK**; commit the resulting change.

---

## 17) Tips and troubleshooting

- If you see the **"too many staged instances"** warning (over 200), commit staged work before continuing — batch edit is blocked until you do.
- Use **advanced search** for attribute-level filtering; use simple search for quick name/dbId lookups.
- Diagram editing requires committing staged Event/PhysicalEntity/Regulation/CatalystActivity/PathwayDiagram instances first, and a default person must be set to upload.
- If a diagram is locked by someone else, you cannot edit it until the lock is released.
- Gene2Path, Paper2Path and Ask the Graph output is **curation assistance** — always review before committing.
- If list actions feel out of sync after major changes, re-open the class list.
- Use the **Report bug** (`bug_report`) button in the status toolbar to file issues.

---

## 18) Quick URL reference

- Login: `/login`
- Home: `/home`
- Schema View root: `/schema_view`
- Event View root: `/event_view`
- Gene2Path: `/gene2path`
- Paper2Path: `/paper2path`
- Ask the Graph: `/graph_query`
- Tutorial: `/tutorial`
- Class attributes: `/schema_view/class/{ClassName}`
- DB list by class: `/schema_view/list_instances/{ClassName}`
- Staged list by class: `/schema_view/local_list_instances/{ClassName}`
- Instance view: `/schema_view/instance/{dbId}`
- Event instance view: `/event_view/instance/{dbId}`

---

*This guide can later be split into role-based variants (e.g. "new curator quick start" vs. "advanced curator workflows").*
