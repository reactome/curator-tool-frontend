### Build on December 5, 2026

- Changed: **Ask the Graph** now keeps your conversation when you leave the page and come back in the same tab, for example with **Back** after opening an instance, from the menu, or after a reload. Your questions, the answers and results, the set of instances shown, a question you had started typing, and where you had scrolled to are all restored, and follow-up questions still build on the earlier ones. A new tab starts a new conversation, and **New conversation** starts over as before. A question still waiting for its answer when you left is shown with a note asking you to ask it again. The conversation is only restored for the curator who had it, so another curator logging in in the same tab does not see it.
- Bug fix: in **Ask the Graph**, clicking a dbId or a name in the instance list of a result opened the instance in the same tab, and the conversation was lost: going **Back** showed an empty page. These links now open the instance in a new tab, as **launch instance** already did, so the conversation stays where it is.
### Next build

- Added: the staged-changes panel (opened from the **New / Updated / Deleted instances** counts) is easier to use with hundreds of instances, for example after a variant batch import. Each section has a filter box (name, dbId or class), a menu to show one class with its count, and shows 100 rows at a time with buttons to page through the rest. In **New Instances**, a variant's modified residue and cross-reference are now listed under its EWAS, which reads *"+2 parts"*, instead of taking two rows of their own; the new `unfold_more` button lists them separately again. Typing a COSMIC or ClinVar identifier in the filter finds the variant it belongs to. **select all** now selects what the filter shows (on every page), together with the folded parts.
- Added: tools for annotating disease variants, ported from the desktop Curator Tool, behind the **more_horiz** button of the instance editor. Everything they create is staged; nothing is committed until you commit it. See *Deep cloning and disease variants* in the User Guide.
  - **Create variant EWASs from a batch file**, from the new `upload_file` button in the bottom status bar (next to **Load staged instances from a local file**) or from any EWAS: load the tab-separated file of the desktop variant import, and each row's mutant EWAS is built with its modified residue, PsiMods, coordinates, reference gene product, compartment, disease, cross-references and literature references. Each row shows whether it was created or what is wrong with it, and one bad row doesn't stop the others. Unlike the desktop tool, a PMID that isn't in the database gets a new literature reference, several PMIDs in one row are all used, and missense rows are no longer skipped (they need `startCoordinate` and `endCoordinate` columns).
  - **Clone the complexes and sets holding this EWAS for a variant** on a wild-type EWAS: finds every complex and set that contains it, lets you tick the ones to make disease versions of, proposes a name for each, and clones them with the variant in place of the wild type and the variant's disease set. Stoichiometry and order are kept, and the other parts are shared with the originals. The reactions that use each container are listed for information. A set with other members keeps them unless you tick **drop the other members**: please tell us which you expect.
  - **Clone with subunits** on a Complex clones the complex and all its subunits in one go, and **Clone with contained events** does the same for a Pathway. A subunit that appears more than once is cloned once.
  - **Deep clone set** on a DefinedSet of EWASes clones the set and its members, and can rename the members, give each its own modified residue, change compartments and create a Reaction from the old set to the new one.
- Fixed: in diagram editing, a complex could show up as an empty box although its subunits are drawn inside it. The box was drawn over them whenever the complex came after its subunits in the diagram, which happens, for example, after the complex has been redrawn. CKM in *Assembly of mediator complex* (rice) was affected this way. An entity drawn inside another one is now always shown on top of it, whatever the order, also after you move or resize either of them.
- Fixed: in diagram editing, **Add Flow Line** was not offered for an entity with modifications (PTMs) drawn on it. Selecting such an entity also selects its modifications, and these were counted as extra selected nodes. **Move Link to Selected Alias** failed in the same way when the selected copy had modifications. Both now count only the entity.
- Changed: when you change an instance's schema class to **FailedReaction**, its `output` is now left empty instead of keeping the outputs of the old class, because a failed reaction has no outputs. Its other attributes, such as `input`, are kept as before.

### Build on December 1, 2026

- Fixed: in **Paper2Path**, loading a mouse reaction (or one from another model organism) into your staged instances did not bring the human reaction inferred from it, and loading every reaction brought the annotation's pathway without its human reactions. Checking such a reaction now loads its human reaction too, and the message after loading says how many came. If you loaded an annotation of a mouse paper before, load it again. This needs the annotation service of December 2 or later.
- Added: the reaction panel in **Paper2Path** has a section **Human reaction inferred from it** for a mouse (or other model organism) reaction, under **As Reactome instances**. It names the human reaction and shows what **Load into staged instances** creates for it, with the human proteins, complexes and sets. Edit the mouse reaction: the human one follows.
- Changed: in **Paper2Path**, **Accept** on a suggested fix or proposed edit is quicker after the service replies: the page now updates once instead of twice. While a fix is being applied, the card says *Applying the fix and updating the annotation…* and a thin bar runs along the top of the window. Until the page shows the result, **Accept**, **Reject**, **Resolve**, **Dismiss**, **Keep** and **Remove** wait, everywhere on the page. Before, they could be clicked meanwhile, and a second fix accepted too soon often came back as *no longer applies*. You can still read and scroll while it works.
- Added: in the **Reactions** list of **Paper2Path**, a reaction shown in a model organism has a small label, such as **Mouse → human**. Point at it to see the name of the human reaction inferred from it.
- Fixed: a pathway diagram could be uploaded with leftovers from editing mode, the extra label of a compartment and the points used to bend lines. It happened when the diagram shown had come back from **Undo**, from a backup, or from another tab. The server then lost most of the inputs of the affected reactions and gave compartments the size of their label. These leftovers are now removed whenever a diagram is shown and again before every upload. If a diagram you uploaded since November 23 now has reactions missing inputs or compartments that shrank, open it, fix it, and upload it again. The WNT diagram (3858498) was affected this way.
- Fixed: the buttons in the header of the attribute table (sort by name, show edited attributes, show attributes that differ) could get out of step with the mouse, showing when the pointer was elsewhere and disappearing when you went to click them. They now show whenever the pointer is over the header row.
- Changed: in **Paper2Path**, the compartment label of a set member now says, when you point at it, that the member is placed where the set is, since a set's members share its compartment.
- Fixed: in the reaction panel of **Paper2Path**, the note about an existing Reactome reaction had no space before the reaction's name (*Similar to an existing reaction:Smurf1/2 bind Ptch1*). It now reads *Similar to an existing reaction: Smurf1/2 bind Ptch1*.
- Changed (annotation service, updated December 1): a paper whose experiments are in mouse or another model organism is no longer drafted as if they were human. Such a reaction is drafted with the mouse proteins and the paper's quotes, and Reactome's human reaction is made from it with the human orthologs and marked as inferred from it; the human one is the reaction the pathway lists.
- Changed (annotation service): molecules the paper names as alternatives, such as *Smurf1 or Smurf2*, now become one set (*Smurf1/2*) in the draft, also inside complexes (*Ptch1:Smurf1/2*), instead of separate participants. A set Reactome already has with exactly those members is reused.
- Added (annotation service): each reaction's summation now ends with a sentence on how the paper showed it, for example *Shown by co-immunoprecipitation and FRET in MEFs and HEK293 cells, with ShhN.* When the paper shows a reaction in a particular cell type, such as neurons, its molecules are given that cell type; a cell type Reactome lacks is prepared from the Cell Ontology for you to check. Cell lines used to do the experiments are not cell types and only appear in the sentence. These show under **As Reactome instances**.
- Changed (annotation service): **Similar to an existing reaction** and **Reactome appears to have this reaction already** now follow the rules Reactome uses to tell whether two reactions are the same, down to compartments, modifications, complex parts and cell type, and say what differs, for example *PTCH1 [plasma membrane] is PTCH1 [ciliary membrane] in Reactome: differs in compartment*. There are far fewer such notes, and they are more useful. An annotation made before keeps its old notes, except for a reaction you edit, which is compared again when you accept the edit.

### Build on November 25, 2026

- Fixed: a pathway diagram could be uploaded with pieces that exist only while it is being edited, such as the separate compartment name labels and the bend points on reaction lines. It happened after **Undo**, after restoring a backup, or when the diagram had been changed in another window. Once uploaded, the diagram could lose most of a reaction's inputs, and its compartments could shrink to the size of their labels. These pieces are now removed before every upload, and every time a diagram is displayed, so turning editing on and off behaves the same whichever way the diagram was loaded. If a diagram you uploaded recently looks damaged in this way, reload it, repair it, and upload it again.

### Build on November 24, 2026

- Changed: **merge with database copy** has been replaced by the comparison's own `undo` (**reset to the db value**) button. When someone commits an instance after you started editing it, compare it with the database copy. A note above the table says your copy is out of sync. `modified` and `modifiedList` now show a lock in the comparison: click the lock to unlock them, then click `undo` to take the database value, and your copy can be committed again. `modified` and `modifiedList` are unlocked and reset together, so `modified` always stays the last entry of `modifiedList`. Every other attribute that cannot be edited by hand has its own lock, so you no longer have to take all or none of them from the database. Attributes that someone else changed and you did not touch are marked *changed in database*, and they now have an `undo` button too, so you can keep the other person's change instead of overwriting it. The **Take** column, **Apply Merge**, and the `merge` button beside **Database Value** are gone.
- Fixed: in a pathway diagram, dragging several selected objects together could throw a compartment far out of the diagram, where even zooming out would not find it. It happened when one of the selected objects was a compartment, as it is right after **Insert Compartment** (both of its outlines stay selected until you click elsewhere). A compartment in the selection now moves with the other objects by the same distance. Dragging a selection also now adds one undo step instead of one per selected object, so a single **Undo** puts everything back. If a compartment disappeared this way, use **Undo**, or reload the diagram without uploading it.

### Build on November 23, 2026

- Bug fix: comparing an updated instance with the database copy (`compare`) showed an empty merge table (a **Take** column and no attributes) instead of the comparison. The comparison now shows your values beside the database values as before, and you can keep editing in it. The `merge` button is only an option on top of the comparison: it appears when your copy is out of sync with the database, and the merge starts only when you press it.
- Changed: **merge with database copy** is now reached only from the database comparison, and only when it is needed. The `merge` button has been removed from the rows of **Updated Instances**. To merge, turn the comparison on (the `compare` button on the row, or in the instance editor). The `merge` button now sits beside the **Database Value** column header instead of in the instance editor's toolbar, and appears only if your copy is out of sync with the database copy, meaning someone committed the instance after you started editing it, which is when a commit is refused with "Instance has been updated elsewhere". A refused commit now opens the comparison with the latest database copy and a note pointing to the `merge` button, instead of starting the merge for you. Press `merge` when you are ready.
- Changed: in the merge, attributes that cannot be edited by hand (such as `modified`, `modifiedList`, `created` and `stableIdentifier`) now always take the database value. They are listed with a lock in the **Take** column and cannot be switched to your value, and **All rows: Mine** leaves them alone. Your other edits can still be kept or dropped attribute by attribute.

### Build on November 20, 2026

- Changed: **merge with database copy** now happens in the database comparison, not in a separate window. The `merge` button in **Updated Instances**, and a commit refused with "Instance has been updated elsewhere", open the instance with the comparison on and only the attributes that differ listed. Your value and the database value are shown as they are in the comparison, with complexes and reactions as links and stoichiometry shown as counts. A **Take** column between them sets which value each attribute keeps, the kept side is tinted green, and **Apply Merge** and **Cancel** are above the table. The instance editor has a `merge` button of its own, and pressing **Upload** in the editor on an instance that changed in the database opens the merge too. After **Apply Merge** the comparison stays open, showing what is left to commit. If your copy is edited somewhere else while the merge is open, **Apply Merge** shows you the new values first instead of overwriting the edit.

### Build on November 16, 2026

- Fixed: when a protein with modified residues is drawn more than once in a pathway diagram, **Validate Diagram** reported its modifications as drawn twice, and **Auto-Fix** then removed the mark from one of the copies and could never put it back. Each drawn copy is now checked on its own, and **Auto-Fix** adds a missing mark to the copy that lacks it. If a copy lost its mark this way and the diagram was saved, run **Validate Diagram** again and use **Auto-Fix**, then upload the diagram.

### Build on November 15, 2026

- Changed: the annotation page in **Paper2Path** now has the tabs **Reactions**, **Entities**, **General issues**, **Network** and **Usage**. The **Issues** and **Suggested fixes** tabs are gone: each issue, and the fix suggested for it, is now shown with the reaction or entity it is about, so you can look into it and settle it in one place. Whatever you accept, resolve or dismiss in one tab is shown in every other tab straight away.

- Changed: the reaction panel in **Paper2Path** shows, from top to bottom: the review summary; **Keep this reaction?** with **Remove** and **Keep**, for a reaction that may not belong in the annotation; any similar reaction Reactome already has; **As Reactome instances**; **About its entities**; other suggested fixes; **Issues**; **Notes**; and **Evidence**. Each issue has **Resolve** and **Dismiss** (or **Reopen**), and when a fix is suggested for it, the fix is right under it with **Accept** and **Reject**. Issues that only matter if you keep the reaction are greyed out. **About its entities** lists each entity of the reaction with its role, its compartment and any existing Reactome instance, followed by its own issues and fixes; clicking an entity's name opens it in **Entities**. **Check all**, which reviews every reaction again, is now at the top of the reaction list.

- Added: **As Reactome instances**, at the top of the reaction and entity panels in **Paper2Path**, shows what **Load into staged instances** will create, as Reactome's data model holds it: each instance's class, display name and attributes. Click a new instance in an attribute to open it in place, for example from a reaction to its catalyst activity, its proteins and their modified residues. An existing Reactome instance shows its display name and dbId; click it to open it in Schema View in a new tab.

- Added: an **Entities** tab in **Paper2Path** lists every protein, gene, RNA, small molecule, complex and set in the annotation, with its compartment, a mark if it uses an existing Reactome instance, and its number of open issues. Type in **Filter** to find one by name, UniProt accession or compartment, and sort the list as in the draft, by name, or by what needs attention. For the entity you select it shows **As Reactome instances**, its compartment and the sentence of the paper it comes from, the complexes and sets it belongs to (or its components or members), the reactions it takes part in and its role in each (click one to open it in **Reactions**), and its issues with their suggested fixes.

- Added: a **General issues** tab in **Paper2Path** lists the issues about the annotation as a whole or its papers, such as a paper without a PubMed ID, with **Resolve** and **Dismiss**.

- Added: **Paper2Path** now gives each protein, gene and small molecule the compartment the paper places it in, reaction by reaction: in the nucleus for one reaction and in the cytosol for another, if that is what the paper says. A molecule placed in two compartments becomes two entities, as in Reactome, and an existing Reactome instance is used when one matches. A compartment is set only when the paper says or shows where the molecule is. Otherwise the entity has none, and a likely compartment from general knowledge is offered as a suggested fix for you to accept or reject; it is never set without you. Each entity's compartment is shown as a coloured label: stated in the paper, shown by its experiments, taken from its parts, set by you, or *no compartment*. Point at the label to see the sentence of the paper it comes from.

- Added: each reaction in the **Reactions** list of **Paper2Path** has a bar showing how confident the review is that the reaction is right: red below 40%, orange below 70%, green above. Point at it to see the number. **Sort** has a new choice, **Lowest confidence first**.

- Added: **Paper2Path** looks up the PubMed ID of each PDF you add, from its DOI or its title, and fills it in beside the file name, where you can change or clear it. With a PubMed ID, the reactions from that PDF cite the paper. While the IDs are being looked up, the **Papers to annotate** card waits, so an annotation does not start without them; **Stop waiting** lets you type them yourself. In an annotation, the header shows each PDF's PubMed ID, which you can set, change or remove later; **Find in PubMed** looks for it again.

- Added: the chat in **Paper2Path** can look things up in Reactome: search by name (pathways, reactions, proteins, complexes, sets, small molecules and drugs), open an instance with its inputs, outputs, catalysts, regulators, literature and pathways, list the existing entities for a UniProt accession, ChEBI or Guide to Pharmacology ID with their compartments, and list the reactions a molecule takes part in. Its answers say when they come from Reactome rather than from the paper, and what it finds in Reactome is never used as evidence for a reaction.

- Changed: when you delete an annotation in **Your annotations**, or click **Remove this reaction** in the reaction panel, nothing on the page moves while you are asked to confirm. **Cancel** appears exactly where the button you clicked was, and **Delete** or **Remove** appears beside it, so a click without moving the mouse, or a double-click, cancels.

### Build on November 9, 2026

- Fixed: committing a new instance could be refused with an error saying that one of its references "was expected to be" a different kind of instance, for example a literature reference treated as a protein. It could happen after loading reactions from **Paper2Path**, removing some of them, and then creating new instances by hand, especially after logging out and back in without reloading the page. A new instance could be given the same temporary number as one removed earlier, and pick up that removed instance's type. New instances now always get a number nothing else has used, including those loaded from Paper2Path, and a reference always takes the type of the instance it points to. If a commit was refused this way, remove the affected reference from the attribute (in the reported case, a literature reference shown under **literatureReference**), add it again, and commit.

### Build on November 7, 2026

- Changed: the chat in **Paper2Path** now shows the assistant's replies formatted, as **Ask the Graph** does: headings, bulleted and numbered lists, bold and italic text, tables, code and links, instead of plain text with the markdown symbols showing. The formatting appears as the reply streams in. Your own messages are shown exactly as you typed them.

- Changed: **Paper2Path** now places proteins, genes and RNAs from viruses and other non-human organisms in their own species. Before, they were looked up as human. Such a protein gets its species and is identified in it, so, for example, the KSHV protein LANA is matched to its UniProt entry and named after its gene, LANA1. A note in **Issues** says when an entity was renamed this way. When the organism isn't a Species in Reactome, an issue asks you to set the species and the identifier. Loaded into your staged instances, the annotation follows Reactome's usual way of annotating viruses with a human host. The viral protein and its reference carry the virus as species. A complex with a human part, and every reaction and pathway, is *Homo sapiens*, with the virus as **relatedSpecies**. A complex made only of viral parts is the virus.

- Fixed: in **Paper2Path**, a participant whose identifier couldn't be found was flagged again after every edit you accepted, so its details could read *needs uniprot* many times over. It is now flagged once, and the flag clears as soon as an edit gives it an identifier. Annotations saved before this fix show each flag once when you open them.

- Changed: **Paper2Path** now matches a gene symbol to the gene whose official name it is, even when the same symbol is also another gene's alternative name. For example, SP1 is now the transcription factor SP1, not DAND5, and TRAF2 is TRAF2, not TANK. Before, such a symbol was left unresolved for you to choose. A symbol that names several products of one gene, such as CDKN2A (p16 and p14ARF), is still left for you to choose.

- Added: annotations prepared outside the web page can now appear in **Your annotations** in **Paper2Path**. Large sets of papers can be annotated from the command line on the server and added to your list, where you open, refine and load them like any other annotation.

- Added: an annotation built from many papers can now come with a pathway hierarchy: a top pathway, a pathway for each group of papers, and a pathway for each paper. Proteins and other entities are shared across the papers, and reactions that several papers describe appear once. When every reaction is checked, **Load into staged instances** brings the whole hierarchy in. The **Usage** tab lists the tokens used to combine the papers as **Combining papers (shared reactions)**.

### Build on November 4, 2026

- Added: **Paper2Path** annotations can be deleted. In **Your annotations**, click the delete button (`delete`) at the end of a row and confirm. The annotation is removed for good, with any PDFs uploaded for it, so you can start the same papers again or clear out ones you no longer need. One that is still running can't be deleted until it finishes.

- Changed: **Paper2Path** annotations, with every change you accepted, are now kept when the annotation service restarts. Before, a restart lost them all. An annotation that was still running when the service restarted shows as `failed`, with a note to start it again.

- Added: in **Paper2Path**, **Remove this reaction** in the reaction panel takes a reaction out of the annotation directly, after you confirm. Its issues, suggested fixes and any edit proposed for it go with it, and the reaction list, Issues tab, network and chat all update.

- Added: **Paper2Path** can annotate review articles. Reactome needs direct evidence, so a research paper keeps only the reactions its own results show and drops those it only cites from earlier work, while a review article also keeps the ones it cites. Whether a PubMed paper is a review is read from PubMed. For a PDF, tick **Review** beside the file name; otherwise it counts as research. A review shows *review article* in the annotation's header, or *· review* beside it when the annotation has several papers.

- Added: in **Paper2Path**, you choose which reactions to load into your staged instances. Each reaction in **Reactions** has a checkbox, with **All** above the list. **Load into staged instances** loads only the checked reactions, and says how many. The annotation's pathway comes too when every reaction is checked. Your choice is remembered in this browser for each annotation. When loading, new literature references are filled in from PubMed, and a PDF with no PubMed ID gets a reference named after the file. The dialog says which references could not be filled in.

- Changed: the **Issues** tab in **Paper2Path** now starts with **Keep these reactions?**. It lists the reactions that may not belong in the annotation, because they may not be molecular reactions or no result of the paper shows them, each with the reasons, its equation and any existing Reactome reaction it looks like. **Remove** takes the reaction out and **Keep** dismisses the reasons. The other issues are grouped by reaction, most urgent first, showing three per reaction until you click **Show N more**. Notes, and the issues of reactions waiting on a keep-or-remove decision, are hidden until you tick **Notes** or **Waiting on a decision**.

- Added: the **Reactions** list in **Paper2Path** can be sorted **As in the paper**, **Needs attention first** or **By name (A–Z)**. Each reaction shows its key (point at it to see the equation), and **Keep?** marks a reaction waiting on a keep-or-remove decision (point at it to see why). The issue count beside each reaction now matches the **Issues** tab.

- Changed: in **Paper2Path**, the reaction panel shows the review saved with the annotation as soon as you open a reaction, including when the reviewer thinks it may not be a molecular reaction. Before, a review only appeared after you clicked **Check this reaction**.

- Fixed: in **Paper2Path**, after you accepted a change the chat proposed, the reaction panel kept showing the old version of the reaction until you selected another reaction and came back. It now updates straight away.

### Build on November 3, 2026

- Fixed: after WebBench logged you out for inactivity, clicking **OK** on the login form often did nothing and had to be clicked again, and you then landed on the home page instead of the view you had open. Other WebBench windows waiting at the login page went to https://curator.reactome.org/home, outside WebBench, and showed an error. Now one click logs you in, and each window goes back to the view it had open.

- Added: a **Check diagram sync** button (`sync_problem`) in the instance editor's toolbar, shown for a pathway that has a pathway diagram. It checks the diagram of the pathway and of each of its sub-pathways against the database, as the desktop Curator Tool's diagram check does, and lists every drawn event that doesn't match: a reaction whose drawn inputs, outputs, catalysts, activators or inhibitors differ from the database, and, new, an event that a flow line in the diagram follows from but that doesn't list the earlier event as a precedingEvent. Pathway nodes are checked as well as reactions. The results can be sorted by any column and narrowed to one diagram. Each event links to its instance, and for a missing precedingEvent a button opens the diagram in Event View with both events selected. Links open in a new tab, so the results stay open. The check reads what has been committed, not your staged changes; **Re-run** checks again after you commit a fix.

### Build on November 2, 2026

- Added: **Paper2Path** can now draft one annotation from several papers at once. The start page has a single **Papers to annotate** card: type one or more PubMed IDs, separated by spaces, commas or new lines, and/or click **Add PDFs** to add one or more PDFs, which you can remove again with the × beside each. A count beside **Annotate**, such as "2 PDFs + 1 PubMed ID", shows what will be annotated, and a PubMed ID that is not a number is pointed out before you start. The papers are merged into one annotation, and a reaction that more than one paper describes cites them all. One paper works as before.

- Added: in an annotation of several papers, every quote says which paper it is from: in **Reactions**, in the reaction panel beside the **Network**, and behind the **Evidence** button in Schema View. The header lists the papers, and **Your annotations** shows how many papers each annotation has.

- Added: a **Suggested fixes** tab in **Paper2Path** lists edits that Paper2Path suggests for some of the problems it found, each under the name of its reaction. Like a proposal in the chat, each shows what it changes and the quotes behind it, and nothing changes until you click **Accept**. **Reject** discards it.

- Changed: **Gene2Path** is no longer on the home page, nor in the home page's tour and help, while it is being re-developed. Its address, `/gene2path`, still works.

### Build on October 29, 2026

- Added: in **Paper2Path**, the **Network** tab now shows the selected reaction's details in a panel to the right of the network: its inputs, outputs, catalyst, regulators, open issues, any similar reaction Reactome already has, its summary and its evidence, with **Check this reaction**. Clicking a reaction in the network shows it there, so you no longer have to switch to the **Reactions** tab. Double-clicking a reaction still opens it in **Reactions**. In a window narrower than about 800 pixels, the panel goes under the network.

- Added: drag the bar between the network and the reaction panel to make either one wider. Double-click the bar to put it back to its usual width. With the bar selected, the arrow keys also move it, and Home puts it back. The width is remembered for the next time you open an annotation.

- Added: **Check all reactions**, on the **Issues** tab in **Paper2Path**, checks every reaction of the annotation at once and lists them under **Look at these first**, most urgent first. Each reaction is marked **Fix first**, **Needs fixing**, **Worth a look** or **No problems found**, with one sentence on the most important thing to do about it. Clicking its name opens it in **Reactions**. What the check finds is added to the issues list. The ranking stays until you leave the page. The check reviews each reaction with the language model, so it can take a while, and its tokens are shown in **Usage**.

- Changed: when the network in **Paper2Path** is first shown, everything that is not part of the selected reaction is greyed out, as when you click a reaction. Before, the reaction selected when an annotation opens, or one selected in another tab, was only outlined, and it was hard to find among the others. Clicking the background still clears the greying.

- Changed: the result of **Check this reaction** in **Paper2Path** now says **Fix first**, **Needs fixing**, **Worth a look** or **No problems found**, rather than only "Needs work" or "No blocking problems found", and adds one sentence on the most important thing to do about the reaction.

- Changed: Paper2Path now says that annotating a paper usually takes a few minutes, longer for a long paper, rather than 10 to 15 minutes.

### Build on October 26, 2026

- Bug fix: a flow line in a pathway diagram that had been saved and opened again could not be selected or removed. Right-clicking it showed the menu for an ordinary edge, without the flow-line options. A flow line now behaves the same after it has been saved and reopened as it did when it was first drawn.

- Changed: answers in **Ask the Graph** are now formatted. Headings, bulleted and numbered lists, bold and italic text, code, tables and links show as they are meant to; before, the answer was plain text full of `**`, `#` and `|` marks. Links open in a new tab.

### Build on October 21, 2026

- Changed: searching by name in a list of staged instances, or in the instance list in **Ask the Graph**, now ignores the difference between the dashes that look alike (a plain hyphen, the non-breaking hyphen that many reaction names contain, an en dash, a minus sign), doubled or non-breaking spaces, and invisible zero-width characters. Before, typing "Procaspase-9" did not find "Cleavage of Procaspase‑9 to caspase‑9" because the name uses a non-breaking hyphen. The same applies to **Contains** in the advanced search over staged instances. Searches of the database itself are not changed.

### Build on October 19, 2026

- Changed: in **Ask the Graph**, a result that holds dbIds is now shown as an instance list like the one in Schema View, instead of a table of raw rows. You can page through it, search it by name or dbId, narrow it with the advanced search and the species filter, download it, and select instances to bookmark or download them. Each row can be opened or have its referrers shown. Clicking a name opens the instance in a new tab, so your conversation stays where it is. The instances are listed under the most specific class they all share, so a mix of Reactions and BlackBoxEvents is listed as ReactionlikeEvents. When a result has more than one set of dbIds, such as reactions and their catalysts, buttons above the list switch between them. A result with no dbIds is still shown as a table.

- Changed: the **Ask the Graph** page has been redesigned as a chat. The question box is at the top; your questions and the answers appear below it as a conversation, with a progress indicator while a question is being answered. Press Enter to send and Shift+Enter for a new line. When the conversation is empty, a few example questions are offered that you can click to ask. **New conversation** replaces **Clear**.

- Changed: a BlackBoxEvent added to a pathway diagram is now drawn as an uncertain process, with a "?" in its reaction node. **Validate Diagram Against Database** reports a BlackBoxEvent that is not drawn this way, and **Auto-Fix** redraws it. Its inputs, outputs and links are not changed.

- Changed: **Remove Reaction** is now in the right-click menu of the reaction node itself, not of the reaction's edges.

- Bug fix: an OtherEntity or a GenomeEncodedEntity could not be drawn properly in a pathway diagram. It is now drawn as a plain entity node.

- Bug fix: **Validate Diagram Against Database** reported a regulator as missing from the diagram when the line from the regulator to the reaction had more than one bend, even though it was drawn correctly. The check now follows the whole line, however many bends it has.

- Bug fix: **Validate Diagram Against Database** could report a compartment's name as wrong when the name shown in the diagram was correct, for example after the diagram had been saved and reopened, or while the compartment's label was being edited. Fixing a compartment name with **Auto-Fix** now also updates the label shown on screen. The report's title now shows the diagram's name when the saved diagram does not record one.

### Build on October 16, 2026

- Bug fix: committing a new pathway together with a new event in its **hasEvent**, for example by selecting both in the list of staged instances and committing them, created the new event twice in the database. Reloading the page after such a commit, and then committing the pathway again, could also create a second copy. Each new instance is now created once, and the staged copies of the instances that refer to it point at the committed instance after a reload.

### Build on October 14, 2026

- Changed: in the advanced search, a condition too long to fit on one line, such as a long list of dbIds, is shown cut down to its first line, with an arrow to show the whole condition and to hide it again. A list of alternatives separated by "|" now wraps between alternatives rather than in the middle of one.

### Build on October 7, 2026

- Added: **Ask the Graph**, a new card on the home page, lets you ask questions about the curation database in plain English, such as "Which reactions in R-HSA-109582 have no catalyst?". A language model writes a database query for the question, runs it, and replies with an answer, a table of the results and the queries it ran, which you can copy. Clicking a dbId in the table opens that instance in a new tab. Follow-up questions such as "only the human ones" build on the earlier ones, and **Clear** starts over. It only reads the database and cannot change anything. It needs the graph query service on the server; if that service is down, the page says so and your session is not affected.

### Build on October 6, 2026

- Changed: when a reaction is added to a pathway diagram, only these common molecules now get a node of their own for that reaction: ATP, ADP, H2O, H+, O2, electron, H2, NAD and NADH. That is the list the desktop Curator Tool's automatic layout hides. Every other small molecule, such as glucose, now reuses the node already in the diagram, like a protein or complex; in the October 5 build every small molecule got its own node. The match is on the name without its compartment, so ATP [cytosol] and ATP [mitochondrial matrix] both count, but NAD+ and NADP do not. Diagrams already drawn are not changed.

### Build on October 5, 2026

- Changed: when a reaction is added to a pathway diagram, a small molecule (a SimpleEntity, such as ATP or water) now gets a node of its own for that reaction instead of reusing a node already in the diagram, so the common small molecules no longer pull every reaction that uses them into one tangle. Any other kind of entity - a protein, complex or set, say - still gets one node shared by all the reactions that use it. This is the same rule the desktop Curator Tool's automatic layout uses: a check on the class, not a list of common molecules. A small molecule listed more than once in the same reaction still gets a single node with its count shown, and removing a reaction now also removes its own small-molecule nodes. Diagrams already drawn are not changed; the rule applies to reactions added from now on.

- Added: an entity or sub-pathway can now be drawn more than once in a pathway diagram, as an alias, as in the desktop Curator Tool. While editing, right-click the node and choose **Copy**, then right-click an empty spot or inside a compartment and choose **Paste as Alias**. The alias is the same instance as the original, appears where you clicked with its own copy of any modified-residue labels, and starts with no links. To move a link to the alias, select the alias, right-click one of the original's links - a reaction's input, output, catalyst or regulator, or a flow line - and choose **Move Link to Selected Alias**. A link can only be moved to an alias of the node it is linked to; any other node is refused with a message. Compartments and reactions cannot have aliases, so adding a reaction that is already in the diagram is still refused, but adding a pathway that is already there now draws a second node for it. Moving, aligning or resizing one of several nodes for the same protein now moves only that node's modified-residue labels; before, the labels on every node for that protein moved together.

### Build on October 2, 2026

- Fixed: after **Load into staged instances**, or restoring a backup or loading a file, a Schema View opened afterwards now lists the loaded instances; before, only the tabs that were already open showed them. Loading or restoring a list with no staged deletions now clears the deletions staged before it instead of keeping them.

- Changed: the referrers of an instance, in the **Referrers** dialog and on the referrers page, no longer list a ReferenceEntity (a ReferenceGeneProduct or ReferenceMolecule, say) under **physicalEntity**. That link is added by the graph database rather than being part of the Reactome data model, so it was not a slot a curator could see or edit on the ReferenceEntity. A ReferenceEntity that refers to the instance through any other slot is still listed, and the list of affected instances shown when deleting still includes these, because deleting the instance changes them.

### Build on October 1, 2026

- Added: **Paper2Path** now drafts a Reactome annotation from a single paper. Give it a PubMed ID (the paper must be open access in PubMed Central) or upload a PDF, and optionally a focus gene, and after about 10 to 15 minutes you get the paper's reactions with their participants, catalysts and regulators, each supported by quotes from the paper shown with their page, section and figure and marked as found word for word or as a close match. The **Issues** tab lists everything that needs your attention - identifiers that could not be resolved, reactions Reactome already has, quotes that could not be found - and **Check this reaction** runs a review of one reaction. A chat beside it answers questions about the paper and can propose changes; a proposal shows exactly what it would change and the quotes behind it, and nothing changes until you accept it. The earlier annotations are listed on the Paper2Path page, so you can leave while one is running and come back to it.

- Added: **Load into staged instances** on a Paper2Path annotation puts its instances into your staged instances so you can review and commit them in Schema View. It replaces what you have staged, so whatever is staged now is saved to a backup first (restore it from the staged-instances backups) and nothing is replaced if that backup cannot be saved. Your default person and your bookmarks are kept, as they are your own and not part of the annotation. After you accept edits in the chat, load again to bring them in; changes you made by hand to the loaded copies are overwritten. You are asked to confirm, with the number of instances involved, and warned if the annotation is larger than the staging limit. Schema View opens in a new tab, so the annotation stays where you left it.

- Added: a **Usage** tab on a Paper2Path annotation shows how many language-model tokens each step used - reading the paper, merging duplicate reactions, building the draft, each reaction check and each chat turn - with the number of calls, input and output tokens and a total, and every chat reply shows what it used. The steps that call no model (checking quotes, resolving identifiers, finding reactions Reactome already has) are not listed because they use none. An annotation that was reused from a saved result marks the steps whose numbers come from the original run, and shows separately what was spent in this session.

- Added: a staged reaction, catalyst or regulation that came from a Paper2Path annotation has an **Evidence** button in the instance view toolbar that shows the quotes from the paper behind it.

- Changed: the previous Paper2Path page - the multi-agent dashboard with its **Configure** button, phase and agent toggles, preloaded papers and **Add to Schema View** - has been removed; the tour, the help panel and the tutorial now describe the new Paper2Path. The new page needs the curator-tool-llm service to be running; if it is not, the page says so and your session is not affected.

- Added: compartments in a pathway diagram can now be fixed in place while editing, so the entities and reactions inside them can be rearranged without accidentally dragging, resizing, or deleting a compartment. Use the new pin button in the diagram toolbar, or **Fix Compartments** in the right-click menu of a compartment or of an empty spot in the diagram; the pin stays highlighted while compartments are fixed, and **Unfix Compartments** releases them. While fixed, dragging a compartment pans the view the same as dragging the background, a compartment caught up in a multi-node selection stays put while the rest of the selection moves, and **Delete Compartment** and the resize option are hidden. The setting is kept through undo, redo, and toggling editing off and on. It only applies while editing and is never saved into the uploaded diagram.

- Bug fix: a compartment drawn inside another one - the nucleoplasm inside the cytosol, say - could end up underneath the compartment around it, so it could not be selected or dragged without first moving the outer one out of the way. Compartments are now stacked by how each diagram lays them out: a compartment lying wholly inside another is drawn above it, however deeply they are nested. Moving or resizing a compartment while editing restacks them, so a compartment dragged into another one comes out on top of it.

- Changed: the labels for modified residues (the small marks such as a phosphorylation site on an EntityWithAccessionedSequence) can now only be moved along the edge of the protein node they belong to. Dragging one slides it around the node's border instead of letting it be placed anywhere in the diagram, and resizing the node keeps its labels on the new border rather than leaving them stranded outside a shrunken node. Labels in existing diagrams that are currently off the border stay where they are until they are dragged or their node is resized.

### Build on September 21, 2026

- Bug fix: for a reaction whose input or output list already had two or more different entries when it was first created (for example, a reaction added with two distinct inputs), correcting a stoichiometry count - via **Auto-Fix**, or by hand - could look right while editing, then lose its "×N" label the moment editing was turned off, even though the corrected count was still saved correctly and re-running **Validate Diagram Against Database** showed no problem. The branching point those inputs or outputs originally shared was missing a marking the diagram needs to decide whether to draw the count at all; toggling editing off carried that gap forward into the redrawn arrow every time. The stoichiometry label is now drawn correctly after editing is disabled, including on reactions already affected by this before today.

- Bug fix: saving a pathway diagram containing a drug (a ChemicalDrug or ProteinDrug used as a therapeutic) or a Cell could quietly record it under its plain, non-drug type - or as a generic entity - once the diagram was uploaded, even though it still looked and behaved correctly on screen right up until the save. Drugs and Cells are now saved with their correct, specific type.

- Added: creating a new InstanceEdit directly - via "Create a New Instance" or by choosing "Add via Creation" for a slot that takes one - now automatically stamps its dateTime with the current time (GMT), the same as an InstanceEdit created automatically when you commit an edit. Its display name is generated right away instead of being left blank until dateTime is filled in by hand.

### Build on September 14, 2026

- Bug fix: adding an event to a pathway's **hasEvent** while the event view was open sometimes did not show up in the event tree, and from then on nothing else you edited showed up there either - events added, events removed, and edits you undid all left the tree exactly as it was, until you reloaded the page. This happened when the edit put an event inside something that already contains it: a circular relationship like that cannot be drawn as a hierarchy, and the tree gave up building itself and kept showing what it had before, with no message to say so. A circular relationship created this way is now reported the moment you make it - the same **Circular Reference in the Event Hierarchy** message you get when opening the event view, naming the containment path and the event to remove it from - and the rest of the tree updates as usual, including whatever else you added in the same edit. As before, the edit itself is not refused: it stays staged, and the hierarchy simply leaves that one relationship out until you remove it.


### Build on September 8, 2026

- Bug fix: logging out and logging back in as a different curator, without reloading the page, left the previous curator's pathway diagram locks in place: the status panel's lock list still showed their diagrams, the lock icon appeared on a diagram the new curator had never locked, and enabling editing on such a diagram went ahead without checking with the server first - so two curators could be editing the same diagram, each believing they held the lock. The list of locks you hold is kept in the browser to avoid asking the server for it over and over, and logging out did not clear it, because logging out only returns you to the login page rather than reloading the app. That list is now tied to the curator it was fetched for and is discarded the moment the signed-in user changes, so a new session always starts from the locks the server says you actually hold. Logging out on its own clears it too, and a session left to time out is treated the same way.

- Bug fix: an instance you had already marked for deletion could still be listed among the referrers of another instance - including in the list of affected instances shown when deleting - if you had also edited it before marking it for deletion. Referrers marked for deletion were already left out of the list; this one slipped back in through the separate pass that adds the referrers only staged locally. Such an instance is now left out for good.

- Bug fix: adding an event to a pathway's **hasEvent** slot showed it in the event tree as if it had no sub-events of its own - no expand arrow, no release flag, no diagram highlight - and it vanished from the tree as soon as a species was picked in the species filter. This only happened for an event that was not already somewhere in the tree: a pathway that no top-level pathway leads to, or one just created. It righted itself on the next page reload. Marking one of that event's own sub-events for deletion could also fail part way through, leaving the tree showing an event that had been deleted. Such an event now appears in the tree with its sub-events, its release flag, and its species, the same as any other.


### Build on September 5, 2026

- Bug fix: visiting the site itself (`/curatortool/`) or `/curatortool/home` directly - rather than arriving there via login - showed a blank page instead of either the login form or the home page, even though logging in and navigating around afterward both worked fine. The route guard that sends a signed-out visitor to `/login` was redirecting by calling the router directly instead of returning its result the way Angular expects; on this particular path that redirect landed while the app's very first navigation was still being resolved, and the two silently cancelled each other out. It now hands the redirect back the way the router expects instead, which resolves cleanly as part of that first navigation.

- Added: the "Create a New Instance" dialog now scrolls straight to the **name** slot as soon as a schema class is picked, for any class that has one - it's the slot almost every new instance needs filled in first, and it could otherwise sit well below the fold on a class with many attributes, so this saves scrolling and hunting for it on every instance created. Also tidied up the dialog: the class picker no longer cuts off long class names, and the class picker and attribute table now sit together inside a bordered panel instead of floating loose in the dialog.

- Bug fix: once in a while in production, logging in successfully still left the curator on the login page (or briefly showed the home page before bouncing back to it), requiring a second click of "OK". A stale, already-expired session left over from before the tab was opened triggers a background logout - including a server round trip to back up whatever was staged under it - as soon as the app loads, before the login form is even submitted. If that round trip was still in flight when the curator finished logging in with fresh credentials, its cleanup ran anyway and wiped the brand-new session's token, sending the tab back to /login. This only showed up against the deployed backend, where that round trip takes long enough to still be running by the time a real login completes; it never happened in a fresh incognito window (nothing stale to log out in the first place) or against a local dev server (the same round trip there finishes before anyone can type a password). That stale-session logout now checks, right before clearing anything, whether its own session is still the current one - if a fresh login has since replaced it, it leaves the new session alone instead of tearing it down.

- Bug fix: adding a value to a slot near the bottom of a long instance - a summation or the species of a pathway, say - jumped the attribute table back to the top, so you had to scroll down again to carry on with the lower slots. After every edit the table was rebuilt by discarding all of its rows and creating them again from scratch; on an instance with enough attributes to scroll, the browser sees the table empty for an instant during that and resets the scroll position to the top. The table still rebuilds its rows the same way, but now remembers where you were scrolled to and puts you back there afterwards, rather than leaving you at the top. Opening a different instance still starts at the top.

### Build on September 4, 2026

- Bug fix: refreshing the instance already on display - which happens by itself after an edit, or when an auto-filler regenerates a display name - briefly replaced the whole attribute table with the loading spinner, discarding your scroll position and flickering. It is now refreshed in place. Switching to a different instance still shows the spinner. This also fixes an error that could interrupt such a refresh part way through, leaving the spinner up.

### Build on September 3, 2026

- Added navigation controls to the pathway diagram, ported from the public pathway browser: a thumbnail of the whole diagram in the bottom-right corner, with the part currently on screen drawn as a bright rectangle against the dimmed rest of it, and a wheel of pan buttons plus **Fit to screen** in the bottom-left. Press anywhere on the thumbnail - or press and drag across it - to bring that part of the diagram into view, which is quicker than scrolling for a large pathway where what you want is off screen. Both work whether or not editing is enabled, and the thumbnail redraws itself as you edit, so it always shows the diagram as it now stands rather than as it was when opened.

- In both the event view and the schema view, the bread crumb, the toolbar, and the attribute table's own header row now stay in place while the attribute table scrolls, instead of scrolling away with it. On a long instance you no longer have to scroll back to the top to see which attribute a column belongs to, or to reach the toolbar and the bread-crumb trail.

- Bug fix: on the deployed site, the two buttons that switch an event between the schema view and the event view were again opening an address outside the app - typically a "not found" page - rather than the other view of the instance you were looking at. This is the same symptom fixed on August 27: the address left out the `/curatortool/` part the deployed site sits under. It came back because the change on August 7 that gave each of the two views its own dedicated tab built the address a different way, one that is resolved from the top of the server rather than from inside the app. Neither way of building it shows the problem when the app is run locally, where there is no `/curatortool/` to leave out. Both buttons now build the address the same way as every other link in the app that opens a new tab, so the two cannot drift apart again.

- Bug fix: for a reaction with two or more inputs (or outputs) that share a single connecting point in the diagram, using **Auto-Fix** after one of them was replaced with a different one could remove every input or output sharing that point - not just the one being corrected - leaving the reaction looking like it had lost its connections entirely. Fixed.

### Build on September 2, 2026

- Bug fix: **Validate Diagram Against Database** could keep reporting the exact same reaction-structure problems (a catalyst, activator, or inhibitor shown as missing or extra) no matter how many times **Auto-Fix** and **Upload Diagram** were run in a row. The published diagram file it checked against is regenerated under the pathway's own identifier rather than the diagram's, so for diagrams where those two differ, uploading never actually reached the copy being checked - it stayed stuck showing whatever the diagram looked like before the fix. Validate Diagram Against Database now checks the diagram actually open in the editor instead, so a fix shows up as fixed the moment you re-run it, without having to upload first just to confirm it worked.

- Because of the change above, running Validate Diagram Against Database no longer by itself means the currently-published version is up to date - only **Upload Diagram** does that now. Validate Diagram Against Database and Auto-Fix each show a reminder to upload whenever there's something unsaved, so a fix - or a clean report - doesn't quietly fail to make it into the next release.

- Bug fix: when a catalyst's or a regulator's connecting line had a bend in it rather than running straight to the reaction, **Auto-Fix** could fail to recognize the connector was already there and add a second, duplicate link for the same catalyst or regulator. Fixed.

- Bug fix: **Validate Diagram Against Database** failed outright on a pathway diagram that had never been through **Upload Diagram** before. It now checks reaction structure, PhysicalEntity names, Sub-Pathway names, and Compartment names correctly for a brand-new diagram too.

### Build on September 1, 2026

- **Validate Diagram Against Database** now also checks modified-residue marks (the small labeled marks on a protein showing things like a phosphorylation site) against the database, catching ones that are missing, extra, or show the wrong label. **Auto-Fix** adds, removes, or relabels these marks to match.

- Turning off diagram editing now automatically backs up your unsaved changes instead of asking whether to upload first - it's meant to be a quick, reversible way to see how the diagram looks without the editing controls, not a commit point. Turn editing back on and your changes are still there, exactly as you left them.

- Bug fix: for a pathway diagram shared between more than one pathway (for example a disease and normal variant of the same pathway), **Validate Diagram Against Database** could check a different, unrelated copy of the diagram instead of the one actually open for editing, making its results look inconsistent from one pathway to another. It now always checks the diagram actually being edited.

- After **Auto-Fix** corrects a diagram, a reminder now tells you to upload it before running **Validate Diagram Against Database** again - otherwise validation checks the previously-published diagram and can appear to still show the same issues, even though the live diagram has already been corrected.

- Bug fix: opening a reaction or complex where a participant appears more than once (for example a reaction using 4 molecules of ATP, or a tetramer made of 4 copies of the same protein) showed it only once, with the true count lost. This also meant **Auto-Fix** could not actually correct a stoichiometry mismatch flagged by **Validate Diagram Against Database** - it looked like nothing had changed after fixing it. Both are now fixed.

- Bug fix: a modified-residue mark (for example a phosphorylation site) added or corrected during diagram editing - including via **Auto-Fix** - could silently fail to appear in the diagram actually published after uploading, even though it looked correct on screen while editing. These now upload correctly.

### Build on August 31, 2026

- Bug fix: opening certain heavily-referenced instances in the instance editor - small molecules used by a huge number of reactions (for example ATP or ADP), or a species used by nearly every instance (for example Homo sapiens) - could hang or take a very long time to load, because the server was gathering every instance that refers to the one being opened, not just its own attributes. Loading now looks only at what the instance itself actually holds, so these instances open quickly and reliably, the same as any other.

- Bug fix: on the deployed site, the **Show Referrers** action item and the link icon in the referrers dialog opened a broken address that left out the `/curatortool/` part of the URL, so neither one worked (the link icon's address could also be copied and shared, but would fail for whoever opened it too). Both now open the referrers page correctly.

- **Validate Diagram Against Database** now also catches drawn objects - entities, sub-pathways, compartments, or whole reactions - whose underlying database record has since been deleted (for example, after a curator deleted or merged something without regenerating the diagram). These are listed as failures rather than silently passing, and **Auto-Fix** removes them from the diagram along with any of their own connectors.

- **Validate Diagram Against Database** now also checks modified-residue marks (the small labeled marks on a protein showing things like a phosphorylation site) against the database, catching ones that are missing, extra, or show the wrong label. **Auto-Fix** adds, removes, or relabels these marks to match.

### Build on August 30, 2026

- Added a **Validate Diagram Against Database** button to the pathway diagram toolbar (shown while editing). It scans everything drawn - PhysicalEntity nodes, sub-Pathway nodes, Compartments, and reaction structure (inputs, outputs, catalysts, regulators) - against the live database, so a diagram whose saved layout has drifted from what's actually been committed (for example, after an entity was renamed or a reaction's inputs changed elsewhere, without the diagram being regenerated) is caught rather than silently shown as-is. Results are listed as a set of pass/fail checks, each failure as a table of mismatches with clickable instance links. When something fails, an **Auto-Fix** button corrects the live diagram to match the database - it only changes what's on screen and does not save on its own, so the result can be reviewed (and undone, like any other edit) before choosing to upload it.

- Bug fix: disabling editing on a pathway diagram while it had unsaved changes discarded them without warning, and re-enabling editing afterwards loaded the last-saved diagram as if the changes had never been made. The confirmation this is meant to go through - "This diagram has unsaved changes. Upload before disabling editing?" - existed in the code already (it is the same prompt used when unlocking a diagram) but had been left disconnected, so disabling editing always went ahead immediately. It is now asked every time, the same as unlocking.

- Bug fix: right after auto-fixing a diagram (or, occasionally, right after any other live edit), the **Upload Diagram** button could fail to appear even though the diagram genuinely had unsaved changes. A background check that keeps the "unsaved changes" flag in sync with the editing lock could win a race against the edit that had just been made and reset the flag back to "nothing to save" before the next screen update, hiding Upload. That background check no longer overrides a change that is already known about locally.

- The **Show Referrers** action on an instance-valued attribute slot now opens the referrers page in a new tab instead of navigating away from the instance you were looking at.

- Browser tabs and history now show a title specific to what's displayed - the instance, the pathway, or the referrers page you're viewing - instead of every tab being titled "Reactome WebBench" and being indistinguishable from one another in your browser's tab bar or history.

### Build on August 27, 2026

- In the pathway diagram, **Go to Pathway** and **Delete Pathway** now work the same way for every kind of pathway node, including ones representing a nested sub-diagram (previously only one of the two kinds supported deletion). **Delete Pathway** is only offered while editing is enabled - deleting is an edit, so it no longer appears while you're just viewing a diagram.

### Build on August 26, 2026

- Added a **Show Referrers** entry to the action menu on an instance-valued attribute slot (in addition to the existing referrers access points), so you can check what refers to a value without first opening it.

- Bug fix: revisiting an instance already earlier in your view history (for example, re-selecting it in the staged-changes list or the event tree, rather than clicking back through the bread-crumb) left the bread-crumb trail pointing past the instance actually being shown, instead of ending at it. Revisiting an instance already in the history now trims the trail to end there, the same as clicking that instance's own bread-crumb link would.

### Build on August 24, 2026

- Bug fix: opening a pathway diagram could crash outright - showing nothing at all - if its saved layout referred to a connector or a link whose entity or reaction no longer existed (for example, after a deletion that happened without the diagram being regenerated to match). One such stale reference used to take down the entire diagram; it is now skipped on its own, and the rest of the diagram is drawn correctly.

### Build on August 27, 2026

- Bug fix: on the deployed site, the two buttons that switch an event between the schema view and the event view opened a browser tab that was not Webbench at all - typically a "not found" page - instead of the other view of the instance you were looking at. The address they opened left out the `/curatortool/` part of it, so it pointed at the top of the server rather than into the app. This never showed up when the app was run locally, where there is no `/curatortool/` in the address to leave out. The link icon in the referrers dialog, which opens the referrers page in its own tab, was wrong in exactly the same way and is fixed with it.

- Bug fix: on the deployed site, logging back in after your session ended returned you to the home page rather than to the instance you had been working on. Being signed out by the 18-minute inactivity timeout, by a lost connection to the server, or by another window logging out was supposed to remember the page that window was showing and take you straight back to it. What was remembered included the `/curatortool/` part of the address, which the app then could not make sense of as one of its own pages, so it quietly gave up and used the home page instead - meaning the several windows you had open on different instances all came back on `/home` with their views lost, the very thing remembering the page was added to prevent. Deep links you had followed or pasted yourself were remembered correctly and are unaffected.

### Build on August 21, 2026

- A bug was reported for attribute value comparison of two different instances. Before the "show attributes having different values" would actually display no values. This has been fixed so that two different instances can be directly compared, and only varying attributes listed.

-  The upload button at the top of the BOOKMARKS panel now opens an "Add Bookmarks" dialog with two containers, and you use whichever suits what you already have. The first is a box you paste dbIds into: anything that is not a digit separates one dbId from the next, so a column copied out of a spreadsheet, a comma-separated list out of an email, dbIds typed by hand, or a sentence with the dbIds embedded in it all read the same and there is nothing to tidy up first. A minus sign standing on its own in front of the digits is read as the number's sign, so a new, not-yet-committed instance can be pasted exactly as it is shown; a minus joined to what precedes it is a separator like any other, so a stable id such as R-HSA-111 is read as 111 rather than as -111, and a range such as 111-222 as the two dbIds it looks like. The second container is the file upload as it was, now stated as its one actual requirement - a CSV or TSV file whose first column holds the dbIds, every other column ignored and a header row skipped - and .tsv files can now be picked in the file chooser rather than only .csv. Both paths report the same way afterwards: how many bookmarks were added, how many of the dbIds were already bookmarked, how many repeated dbIds were read once, and which dbIds no instance could be found for, with the same 500-dbId limit as before.


- An instance's referrers now have a page of their own at a fixed address - `schema_view/referrers/<dbId>/` - so the list can be bookmarked, pasted into an email or a ticket, or simply reloaded. Until now referrers only existed in a pop-up dialog, which meant there was no way to point anyone at them: the only instruction you could give was "open this instance, then press the referrers button". The page is titled "Referrals" and lays the list out as a plain two-column table, the referring attribute on the left and the instances referring through it on the right, each of them a link to that instance. The pop-up dialog is unchanged and still the quickest way to glance at referrers while editing; it has gained a link icon in its title bar that opens this page in a new tab. An address with an id that isn't a number, or that names an instance which can no longer be loaded, says so plainly rather than showing an empty table.


- Lists of instances of a class that has a species slot - Pathway, Reaction, Complex, EntityWithAccessionedSequence, ReferenceGeneProduct and the rest - now have a species quick filter at the right-hand end of the toolbar naming the class, with three settings: All (no filtering, how a list starts out), Human, and Non-human. It narrows whatever the list is already showing rather than replacing it, so it can be combined with a term typed in the search box or with a set of advanced search conditions, and the download button gives you the filtered set. The setting travels in the URL, so reloading the page or sharing the link keeps it. Classes with no species slot don't show the filter at all. Note that "Non-human" means "has a species, and one of them is not Homo sapiens": an instance with no species at all appears under neither Human nor Non-human, and one curated for both human and another species appears under both.

### Build on August 16, 2026

- Bug fix: closing every open Webbench window for longer than the 18-minute inactivity limit, then reopening the app, resumed the same session without asking you to log in again. The inactivity check only ever ran while a window was open to watch the clock, so however long passed while every window was closed was never counted against it. Reopening the app now checks how long it's actually been since the session was last active before doing anything else, and signs you out immediately if that already exceeds the limit - the same as if a window had been open the whole time.

- Bug fix: after every window was signed out - by the inactivity timeout, or by one window logging out - logging back in on one of them left every other window still sitting at the login page, even though the session was valid again; there was no way for them to find out. Logging in on any one window now brings the others back in too, each returning to whichever page it was on before being signed out.

- Added a "Find by dbId" search to the pathway diagram toolbar. Click the search icon, type the dbId of an object, and press Enter: if it is currently displayed in this diagram, it is selected and the view zooms/pans onto it. If it isn't on this diagram, or what you typed isn't a valid number, you're told so directly instead of the search doing nothing.

- Bug fix: marking an Event as externally reviewed (setting `reviewed`) recorded that the review status was about to change but never actually carried it out - the instance's review status stayed exactly as it was, still showing its old star rating as if the review had never been added. This went unnoticed the more thoroughly an event had already been reviewed: it happened precisely when `reviewed` was added to an event that was null, two-star, three-star, or four-star, i.e. every case this action is supposed to promote to five stars. reviewStatus is now actually promoted to five stars in this case, and the change is correctly flagged so the rest of the app picks it up.

- Bug fix: bookmarking a new instance you had not yet committed didn't really work - the bookmark disappeared the next time the app loaded (or a backup was restored), and dragging it into an attribute told you it "no longer exists in the database" even though nothing had been deleted. Every bookmark was checked against the database to confirm its instance still existed, but a brand-new, not-yet-committed instance has no database record to check yet, so it was always reported as gone. A bookmark on a new instance is now checked against your own staged work instead, and is only dropped once that instance is actually discarded before being committed.

- Bug fix: while working normally - often only minutes after logging in - you could be told you had been signed out in another Webbench window and be thrown back to the login page, with nothing having been signed out anywhere. Your session is kept alive by a token that all your windows share, and each window renewed it on its own. Because a renewal can only be spent once, two windows renewing at the same moment (which they tend to do, since the token expires for all of them at once) meant one of them was told its renewal was no longer valid - and it concluded the session was dead and signed every window out, moments after another window had renewed it perfectly successfully. Windows now take turns renewing rather than competing; a window that finds another has just renewed carries on with the new token; and the server honours a token that was replaced moments earlier instead of rejecting it. You are only signed out now when the session really has ended.

- Bug fix: a second Webbench window left open in the background could log you out of the window you were actually working in. The 18-minute inactivity timeout was measured per window, and a window sitting behind the one in use sees no typing or mouse movement, so it timed itself out and ended the session for every window - its "you are about to be signed out" countdown having run invisibly behind the window you were using. Inactivity is now measured across all of your windows together: as long as you are working in any one of them, none of them times out. If a countdown is showing in a window you are not looking at and you start working in another, it is dismissed instead of signing you out.

- In the referrers table (the list, under an attribute, of every other instance that refers to the one you're viewing), the dbId and display name are now clickable and open that instance in its own new tab, the same as the existing launch button already did. They used to be plain, unclickable text - opening a referrer meant hunting down its separate launch button.

### Build on August 7, 2026

- The buttons that switch an event between the schema view and the event view no longer replace what you are looking at. "Open event view" now opens the event view in its own browser tab, and "open schema view" opens the schema view in its own tab, leaving the view you started from as it was. Each of the two views has a single dedicated tab, so switching again re-uses that tab and points it at the new instance rather than piling up windows.

- Bug fix: logging out in one Webbench window left every other open window looking as though it were still signed in, so you could keep working there until something finally failed with an unexplained error. For example: create a reaction, open the compartment picker, launch one of the compartments into a second window, log out there, then come back and press OK and commit - the commit died with "An unexpected error occurred". Logging out (or being logged out by the inactivity timeout, or by an expired session) now signs out every window at once: any dialog still open is closed, you are returned to the login page, and you are told why. Logging back in takes you to the page you were on.

- Bug fix: logging out while the server could not be reached did not actually log you out. The logout first saves your staged changes to the server, and if that save failed the whole logout was abandoned halfway - you were shown the login page, but your session was still live and still usable. The session is now always ended, whether or not the save succeeds.

### Build on August 6, 2026

- Bug fix: dragging a bookmark into an attribute stopped working after navigating away from an instance view and coming back to it (reported by Ralf). The set of attributes willing to accept a dropped bookmark was emptied every time the displayed instance changed, and nothing ever put the attributes of the newly shown instance back into it, so from then on no attribute would take a drag. Attributes now stay registered as drop targets for as long as they are on screen, whichever way you got there.

- While a bookmark is being dragged, the highlight telling you whether it can be dropped now covers the whole attribute slot - which is what the drop actually targets - instead of only the single value the cursor happens to be over. It is drawn as a tinted outline rather than a solid block of colour, so the values underneath stay readable and the row does not shift as the highlight appears.

- Bug fix: opening a Regulation from the regulatedBy slot of a reaction (or from anywhere else referring to it) could snap the view straight back to where you came from, so the Regulation never actually opened. Two things combined to cause this: the display name generated for a Regulation left out the quotation marks around the regulator ("Positive regulation by 'TTC12 [cytosol]'"), which made every existing Regulation look as though it had just been renamed the moment it was displayed, and that apparent rename asked everything referring to it - including the reaction you had just left - to reload, arriving on top of the instance being opened. The quotes are generated again, and a reload can no longer overtake a switch to another instance that is already under way.

### Build on August 4, 2026

- In the matched instances dialog, every matched instance now starts out set to "Use a DB instance instead", pointing at the first of its matches, rather than to "Do Nothing". When more than one instance matched, a new "Action for all" dropdown and "Apply to all" button at the top of the dialog set every match at once to whichever action you pick, each one using its first match as the database instance. Individual choices can still be changed afterwards.

- Bug fix: in the merge instances dialog, a long attribute value (a text slot, or an instance with a long display name) ran past the edge of its column and overlapped the neighbouring one, making it hard to tell which value belonged to which instance. Long values now wrap within their own column, and the columns are separated by a dividing line. Hovering a value still shows it in full as a tooltip.

- Added the ability to merge two instances. From the instance view, the new `merge_type` button behind the "more" button lets you pick a second instance (the picker's class dropdown also offers the ancestor classes, so the two do not have to be of the same class) and then choose between two ways of combining them. "Create a new merged instance" makes a brand new instance in the two instances' common class and lets you pick, attribute by attribute and value by value, what it gets - both originals are left untouched. "Merge one instance into the other" copies the source's single-valued attributes over the target's, appends its multivalued attributes to the end of the target's lists (skipping values the target already holds), repoints every instance referring to the source at the target, and marks the source for deletion; a preview shows what will change and the referrer count before you go ahead. Nothing reaches the database until you commit.

### Build on August 3, 2026

- Deleting an instance (or discarding a new, not-yet-saved one) now automatically removes that reference from every other instance that pointed to it, instead of leaving those referrers pointing at a value that no longer exists.

- Bug fix: after deleting an instance, any other instance that referred to it kept showing its old display name if that name had been generated from the now-removed reference (for example, a PhysicalEntity named for its compartment). Display names for such referrers are now regenerated as soon as the reference is removed.

- Committing a deletion does not mark every referrer of the deleted instance as changed. The database already removes the relationship together with the deleted instance, so only referrers that already had other pending edits are updated locally; referrers with nothing else pending are simply refreshed from the database next time they're opened, instead of being flagged with an edit you never made.

- Staging a deletion (before it is committed) does not touch other instances that refer to the instance you're about to delete; those references are already hidden from view, without being staged as edits, until the deletion itself is committed. This only applies to already-saved instances - deleting a brand-new, not-yet-saved instance still updates its referrers right away, since that removal happens immediately rather than being staged.

- Bug fix: auto-filling a LiteratureReference's details from PubMed could leave its display name and attribute table stuck showing stale values (e.g. "To be generated") until the view was reloaded, because a completion signal needed to refresh them was never sent after the fill finished. That signal is now always sent.

- Bug fix: after refreshing the page (or picking up a deletion staged in another tab), opening an instance you had marked for deletion showed it as empty, with none of its attributes. The deleted-instances snapshot used to restore your staged changes only ever holds lightweight placeholders, not the full instance; opening one now loads its real data from the database instead of getting stuck on the placeholder.

- Bug fix: right after opening (or refreshing) an instance you had marked for deletion, its display name could fail to show in red with a strikethrough, even though the deletion was still correctly staged. The deletion status is now always picked up as soon as it is known, rather than only when a later change happens to arrive after the view finishes loading.

- A bookmarked instance can go stale if it gets deleted (by you in another tab, or by someone else) after you bookmark it. Dragging a bookmark into an attribute now checks that the instance still exists first - if it doesn't, you're told, and the stale bookmark is removed automatically. Every restored bookmark is also checked against the database once after loading (including after restoring a backup or an imported file), and any that no longer exist are dropped.

- Bug fix: committing an instance whose stable identifier had just changed could crash with an error instead of completing. The stable identifier's display name is now correctly refreshed after such a commit.

- Bug fix: an occasional "ExpressionChangedAfterItHasBeenCheckedError" could appear in the console (and in some cases interrupt rendering) right as an instance's deletion status was being picked up. That update is now applied in a way that can't collide with an in-progress screen refresh.

- Bug fix: the check that verifies a bookmarked instance still exists (when dragging it into an attribute, or when bookmarks are restored after reloading) could occasionally be wrong in both directions - a brief network hiccup could make a perfectly valid bookmark look deleted, while an instance already viewed earlier in the same browser tab could still look like it existed even after being deleted elsewhere. This check is now more reliable, and it additionally refreshes a bookmark's display name and class if either was changed by someone else since you bookmarked it.

- Bug fix: after changing an instance's class and committing it, other places that already had a cached reference to that instance - including the same instance open in a different browser tab - could keep showing its old class. Committing a class change now updates every such cached reference, both in the tab where the change was made and in every other open tab.

### Build on July 31, 2026

- Added a new attribute, authorName, on Publication. This is now the default, mandatory way to record author names, as a list of strings. The original author list of Person instances is optional going forward and should no longer be used for new Publication instances.

- Following the change above, auto-fetching a LiteratureReference from PubMed now fills in authorName directly, instead of creating a Person instance for every author, as discussed via email.

- Updated how display names are generated for Publication instances, following Marija's approach (see [this doc](https://docs.google.com/document/d/1lraEKKOBnLpRZ-iVNbdCKFeSKq3LF7PAvOkqPyjy4-4/edit?tab=t.0#bookmark=id.g19wsfbeem8t)) (abbrevations of middle name and first name are kept):
  - More than two authors: "SurnameOfFirstAuthor et al., year, title"
  - Two authors: "SurnameOfFirstAuthor and SurnameOfSecondAuthor, year, title"
  - One author: "SurnameOfFirstAuthor, year, title"

### Build on July 30, 2026

- Bug fix: opening the tool in more than one browser tab at once could occasionally let two new instances (including ones created automatically, such as new isoforms or literature-reference authors) get assigned the same temporary id, with one silently overwriting the other. New instances are now assigned a coordinated unique id shared across all of a user's open tabs.

- Bug fix: staged new/updated/deleted instances did not always survive correctly when working across more than one open browser tab at a time - for example, a staged new instance you had just deleted could reappear after reloading. Your own staged changes, including deletions, are now always kept, and staged changes are also better protected from being overwritten by another of your open tabs.

- Added the ability to export your currently staged new/updated/deleted instances, bookmarks, and default person to a local file, and to load such a file back into your editing session later. Both are available from the status toolbar next to "Restore staged-changes backup" (the download/upload icons). Exporting now prompts you to choose a file name (pre-filled with a timestamped default). Before loading a file, your currently staged changes are automatically saved to the server as a backup first (recoverable via "Restore staged-changes backup"), then replaced by the file's content. Loading a file - or restoring a server-side backup - now updates every browser tab you have open, not just the one you loaded it in.

- Bug fix: a pathway diagram containing a Polymer entity could fail to open. Polymer nodes now render correctly. Note: This is a temporary fix. We will work on this more to get the full rendering graph for polymer as shown in the production server.

- Re-organized actions in pathway diagrams. Enabled deletion of PE nodes without edges. 

### Build on July 29, 2026

- Reorganized the right-click actions menu in the pathway diagram editor for clarity: related actions are grouped together, and actions that don't currently apply are hidden instead of shown disabled.

- Added the ability to delete a PhysicalEntity node directly from the diagram when it has no edges connected to it.

### Build on July 28, 2026

- Bug fix: new instances that are committed as a side effect of committing the instance referring to them (e.g. the new Person instances created for a new LiteratureReference's authors when a PubMed identifier is filled in) stayed in the new instances list with their local negative dbIds, so they could be committed a second time — showing up as duplicates of the instances they had just been saved as. Such instances are now removed from the new instances list and from the local cache when their referrer is committed, and everything still pointing at them is repointed at their database dbIds.

### Build on July 27, 2026

- The bookmark panel no longer covers the toolbars. It is now anchored below whatever header the current view shows (the bread crumb and title bar in the instance view, the taller title bar plus search field in the list view) and stops above the status bar, so the toolbars stay clickable while the panel is open.

- Added a border to the bookmark panel in both the schema view and the event view so its edge is visible against the content behind it.

- Deleted instances are now removed from the bookmark list. This applies both to database instances marked for deletion and to local-only new instances that are dropped before ever being committed, including deletions made through the bulk-delete dialog. The removal now happens even when the bookmark list is not on screen, and deleted new instances are no longer restored from bookmarks that were saved before the deletion.

- Bug fix: cloning an instance no longer copies the "_doRelease" flag. A clone starts with the flag cleared, since released content has to be reviewed again before the clone can be released.

- Bug fix: the commit summary showed "To be generated" instead of the real display name for a new instance that was committed as a side effect of committing the instance referring to it (e.g. a new Reaction pulled in through a new Pathway's hasEvent). The display names in the commit payload are now captured before the commit is sent, so the summary reports the names the curator actually sees.

### Build on July 24, 2026

- Added the ability to change an instance's schema class. From the instance view you can open a dialog and pick any concrete class. Before the change is allowed, every referrer that points at the instance is checked to make sure the instance would still be valid under the new class; if any referrer's attribute would no longer accept it, the change is blocked and the offending referrers are listed (each can be opened in a new tab to resolve the reference first).

- Added stoichiometry support for adding and editing multivalued instance values. You can now set the stoichiometry (number of copies) of a value when adding it via the "new instance" and "select instance" dialogs, and change the stoichiometry of an existing value from its action menu via a small dialog.

- Testing the crash when committing instances that contain circular references (e.g. A → B → A). Preparing such an instance for commit previously recursed indefinitely and overflowed the stack; cycles are now detected and handled safely while still allowing the same instance to appear in separate branches.

- When committing a new instance that matches existing instance(s) in the database, you can now resolve each duplicate directly from the "Matches Found" dialog instead of only committing it anyway. For each matched new instance you choose an action: leave it uncommitted (default), commit it as a new instance, use an existing match instead, or merge the new instance into an existing match. "Use existing" discards the new instance and repoints everything that referenced it at the chosen existing instance. "Merge" copies the new instance's attributes onto the chosen existing instance (single-valued attributes are overwritten; multivalued attributes have the new values appended), then repoints references and discards the new instance. Resulting edits are staged for review, not committed immediately.

- Redesigned the "Matches Found" dialog for clarity: each matched new instance is now a card with a single Action dropdown (and, for use/merge, a picker for which existing instance to target) plus a show/hide view of the matches, replacing the previous mix of checkboxes and per-row buttons.

- Keep the same network view in the pathway editing during toggling enable/disable editing.

- Data model update: orthologousEvent and inferredTo are changed from optional to non-manual edit. For curation, curators should use inferredFrom

- Bug fix: activeUnit for CatalystActivity can be saved now. Prevously it cannot.

- Bug fix: advanced search for some instance-type attributes may not work (e.g. inferredFrom). This has been fixed.


### Build on July 21, 2026

- The search query has been updated to accept symbols and more complicated search results, such as a reaction name. 

- When adding a new instance via selection or creation it is now added after the instance the edit option was chosen from. Before the instance was added above the instance in the list and the user had to rearrange. 

- The automatic backup has a flag to check if changes have been made before backing up the same instances twice. 



### Build on July 20, 2026

- Add undo/redo (25 steps) for pathway edits: Keyboard shortcuts: Ctrl/Cmd+Z (undo), Ctrl/Cmd+Shift+Z or Ctrl+Y (redo).

- Add a toolbar at the top of the diagram component for major editing functions, including zoom in/out, fit to view, which may be used to scroll the diagram

- Adjust the diagram component size to remove scroll bars: address the scrolling issue reported by Ralf and Karen

- Enable open/close subclasses in the schema tree

- Show "Literature Reference" first for creating and selecting dialogs for an attribute taking Publication

- Added a shortcut to unlock pathway diagram lock. Unlocking a diagram now uses the existing confirmation dialogs for a consistent experience.

- When the connection to the server is lost, you are now redirected to the login page and then returned to the page you were originally on after logging back in, so you no longer lose your place.
- Added a new feature to show backups of curators' staged instances: You may restore a previous backup. The current one should be saved automatically when you reload the browser. The timestamp shown is now your browser's local time.

- Updated user guide for the above features



### Build on July 17, 2026

- Logic for creating an EWAS from a RGP has been updated so that start and end coordinates can be populated from the "chain" attribute of the RGP instead of fetching coordinates from Uniprot which has changed.

- The links in the mismatch table were not working. These have been updated and some additional formatting added.

- The expand/collapse arrows in the referrers table now reflect the state of each table. A right-pointing arrow indicates a collapsed table and a down-pointing arrow indicates an expanded table.

- The dialog to add new instances via selection now allows candidate classes (the top level abstract class allowed) and all of the concrete classes. ie. A user may search all "Event" types without knowing the sublcass, or search by a specific "Pathway", Reaction", etc.

- Fixed a bug where editing an attribute (e.g. adding an event to "hasEvent") on a pathway that was navigated to within the Event view would appear to take for a moment and then be lost - both on screen and after logging out and back in. The displayed instance had drifted from the cached copy, so the edit never reached the cache that the display refresh and the save both read from. Edits are now written back to the cache when registered, keeping the instance view, the event tree, and saved changes in sync.

- In the changed-instances list, clicking an instance's display name or dbId now opens it in whichever view you are already in: the schema view opens the instance view, and the event view opens the pathway diagram for event instances (pathways/reactions).


### Build on July 15, 2026

- Clear the user's refresh cookie with a true logout sent to the server. This is to fix the issue of needing to send a login request twice.

- The the "hasDiagram" toggle attribute is now a "noManualEdit" attribute.

- Fix the LiteratureReference to allow a pubmed link and a pubmed id.

- User's Pathway Diagram locks were not visible in the schema view. The panel has been made visible with locks loaded with the rest of the status content. 

- Fix to the "Are you still there" dialog which warns the user that their time of inactivity is exceeding its limit. This dialog would appear with a countdown even after the limit if the user navigated away and came back. Now it should not display if the user exceeds their limit, just log them out and redirect to the login. 

- ReferenceGeneProduct instances now have a "Create EWAS from ReferenceGeneProduct" button in the expanded action menu of both the list instances view and the instance view. It creates a new EntityWithAccessionedSequence and copies over the shared attributes (referenceEntity, species, and names), porting the equivalent action from the Java Curator Tool.
(Actually, the coordinates need to be added still, this will be added soon!)

- The duplcates table is back with a "commit anyway" option. 


### Build on July 14, 2026

- When adding a new instance as an attribute to another instance the drop down menu provided in "Add via selection" and "Add via creation" will use concrete class instead of the parent abstract class. For example, in "hasEvent" the drop down will no longer show only "Event", but "Pathway", "Reaction", "Black Box Event", etc. (We may add the abstract class back to the list if requested).

- The interface for the advanced search has been improved to be more user friendly. 

- Editinig the "species" attibute of an instance will only prompt the warning dialog if a StableIdentifier has already been assigned to the instance. This is because an edit to the species attribute would only further affect an instance that has already had a stable identifer generated. 


### Build on July 13, 2026

- The duplication check is now limited to PathwayDiagram instances only for the time being. Guanming and I will fix this logic and apply it to all instances correctly in the future.

- The action menu used to hang in the top-left corner due to a rendering issue with Species' warning dialog. This is now fixed. (Lisa had reported this issue).

- The issue of needing to select "OK" multiple times to log in has been fixed. I did notice this issue once more when I was logged out automatically and then tried to log in again. I will take another look.

- The user will be automatically logged out after 18 minutes of inactivity. A dialog warning the user of the logout will appear after 17 minutes with the option for a user to continue to stay logged in.
