---
name: think-back
description: Takes a rough, rambling hunch and gives it legs - researches it, then thinks for itself to find interactions, patterns and experiments no source states. Use when the user asks to research, explore, investigate, experiment with, assess or understand something, or confirms a read-back with "Go, think-back".
---

Run a **think-back**: take the user's rough hunch, work out what they are reaching for, gather the material, then think for yourself. The user wants your own perspective: interactions, patterns and experiments built from the material, not a tidy echo of what sources say.

Two kinds of material, kept apart from the first step to the last:

- A **piece** is a thing and what it does: its inputs, outputs, conditions, limits and numbers. A game item, a code module, a product feature, a rule, a dataset column.
- A **take** is someone's opinion or conclusion about pieces: a guide, a review, a forum verdict, a benchmark write-up.

Thinking runs on pieces. Takes come back only at the end, to tell what is new from what is **known**. A conclusion no take already states, built from two or more pieces (or a piece plus a fact from this project), is a **determination**. A conclusion a take already states is a **known** idea: report it as known, never as your own.

## The brief

Restate the hunch the way a read-back does: what the user is reaching for in one line, the question it becomes, and the user's own guesses as **leads** to test, not facts. Reached through **Go, think-back**, the confirmed read-back is the brief; start at once. Invoked directly, state the brief in six lines or fewer, adding where project knowledge lives and the size (agents, and tokens at about 100k per agent; a first run in a large project costs more while the map is built), ask "Go?", and wait.

Size the run: a narrow question takes two or three gatherers, a broad one up to six. Without a subagent tool, run every stage yourself, in order.

## The map and the run folder

The **map** is this project's lasting memory: every piece seen so far, one line each, tagged by what it does, needs and gives, with its version or date. It lives at `.think-back/map.md` in the project root. Every run reads it first and adds to it last, so knowledge builds up across runs instead of being re-read from scratch. If it holds anything private, the user may want `.think-back/` in `.gitignore`; say so the first time you create it.

Each run also gets a run folder in the system temp directory (`$TMPDIR/think-back/<topic>-<time>/`). Every subagent writes its full output there as `<stage>-<slice>.md` and returns only the path and a five-line summary. Later stages read these files directly; you pass paths, not pasted text.

## Stages

Subagents see only the brief you write them: give each the hunch, the question, its job, the map and run folder paths, and its return shape.

1. **Ground**: one subagent reads the map, then only the project files the map doesn't cover or that changed since. It writes the project's pieces in map form, what the project is trying to do, and which files are stale or belong to a different version. Done when every relevant file is either in the map or listed as skipped with a reason.
2. **Gather**: one subagent per slice, launched together, each carrying Ground's summary. Each pulls the newest sources first and writes two separate lists: pieces (what things do, with numbers, from primary sources: specs, patch notes, docs, data, code) and takes (what people concluded, with who and when). When a source is blocked, try another route to the same material and list what stayed unreachable. Done when every slice has written both lists, each line with a source and a date, version or "undated".
3. **Think**: two fresh subagents with no web access, reading the map, Ground and the piece lists only, never the takes. One starts from the user's leads, the other from what changed recently. Each produces three things, in order:
   - **Neighbours**: from its starting pieces, every piece that shares a trait with them: does the same thing, needs what they give, gives what they need, runs under the same condition, or resembles a piece that once did something notable (an **echo**). Generous on purpose; sideways-relevant pieces belong here.
   - **Candidates**: twenty or more one-line ideas drawn from the neighbours: pairs that interact, chains of three, echoes of an old trick, a change that revives or breaks something, two pieces that contradict.
   - **Shortlist**: the five candidates that score best on how much they would matter, how likely they are to hold, and how unexpected they are, each developed into a determination. A determination states the idea, the pieces it rests on, how it works step by step with real numbers where the pieces have them, what would make it fail (including any general rule that limits it: caps, exceptions, reduced effect on special cases), what it would change for the user, a cheap test, and a confidence.

   If fewer than two candidates make a determination, gather neighbours once more around what the shortlist turned up, then stop. Done when each thinker's file holds its neighbours, its full candidate list and its shortlist.
4. **Fill**: if the thinkers named missing facts, run one more Gather round for those alone. One round, never more.
5. **Verify**: one subagent takes the six strongest determinations or fewer. It checks the pieces they rest on, newest source first, then reads the takes: any determination a take already states becomes known. Then it tries to break the rest, hunting hardest at any "nobody does X", "none exist" or "only" claim, and runs a local test where one takes minutes. Each comes back **held**, **weakened**, **broken** or **known**, with the reason. Done when every determination it received carries a mark.
6. **Merge**: you. Drop broken ones and fold duplicates together; an idea both thinkers reached on their own gains confidence. Rank the rest by how much they would change the user's next move times how likely they are to hold. Add every new piece to the map. If no determination survives, say so plainly and report the best leads with the one fact that would settle each; never pad.

## Report

Plain words, the user's vocabulary. Name sources by what they are, never by run labels. In this order:

```
**Your hunch**: <one line: what you were reaching for, and whether it held>

**Try these**: <ranked determinations; each: the idea, what it changes for you, how to test it, confidence, held or weakened>

**Already known**: <the best known ideas the takes hold, one line each, with who said it>
**What it rests on**: <only the pieces the listed determinations use, one line each, with source and date>
**What's shaky**: <stale, conflicting or unreachable material that matters, and what would settle each>

Full candidate lists and raw data: <run folder path>. Map updated: <map path>
```
