# Content guide

How to write a unit, whether you're a person or Claude. Follow this page and `pnpm content:check` should pass. Passing only
proves the files are built correctly. The two checks below are what make the facts right.

The examples come from a country we made up called Veldra. None of the history or chemistry is real. The complete fake course
is in `content/_fixtures/sample-course/`, and it uses every feature, so copy from there when you're stuck.

## Where content comes from

1. **The class materials** in `resources/<course-id>/<unit-id>/`: study guides, handouts, review sheets. These stay on your
   computer. Never commit them, never paste from them word for word, and never type that folder's path in a content file (the
   check fails if you do). Cite them by name: `Teacher study guide, Unit 5`.
2. **What a strong student at that level should know.** AP courses follow the College Board Course and Exam Description
   (CED). Honors and CP courses go as deep as the class does and no deeper.

**When the teacher and the standard version disagree,** the class is tested on the teacher's version. Present that one, put
the other in a `<TeacherNote>` with both sources cited, and list the disagreement in the pull request. Never pick one
silently.

## The files

```
content/courses/<course-id>/
  course.yaml
  units/<unit-id>/
    unit.yaml
    terms.yaml
    questions.yaml
    frq.yaml               optional
    cards.yaml             optional
    cheatsheet.yaml        optional
    topics/
      <topic-id>.mdx       one per topic
public/content/<course-id>/   images, if you have any
```

Edit only the course you were asked to work on. Never write code for a course.

### Ids
- Lowercase letters, numbers, and hyphens: `apush`, `u5`, `5-3-compromise-of-1850`.
- A course or unit id matches its folder name. A topic id matches its file name.
- **Ids never change once they're live.** Student progress is saved under them. You can fix a title any time.
- Elsewhere in a unit, refer to a topic by its id alone (`topic: 1-2-river-compact`).
- A question id has three parts, `<course-id>.<unit-id>.q<anything>`: `apush.u5.q0042`. No two questions share one.

### Writing YAML safely
- Misspelled or extra fields are errors. Leave out an optional field you don't need.
- Put quotes around text. A colon followed by a space breaks unquoted text.
- Put quotes around topic numbers. `number: 1.10` turns into 1.1, but `number: "1.10"` is right.
- Every list item starts with a hyphen. `terms.yaml`, `questions.yaml`, `frq.yaml`, and `cards.yaml` are each one list.

### Status
`draft`, then `review`, then `verified`. Students see only `verified`. Admins also see `review`. To see drafts on your own
computer, run `CONTENT_DRAFTS=1 pnpm dev`.

The course, unit, topic, and question each have a status, and a student sees something only when everything above it is
verified too. Terms, cards, timeline events, processes, and formulas have no status. They go live with their topic.

### Sources
Every topic, unit, term, card, and question has a `sources` list. Anything verified needs at least one source.

| Field | | What goes in it |
| --- | --- | --- |
| `label` | required | The name a student could look up: `"OpenStax U.S. History, 14.2"` |
| `kind` | required | `resource` (class material), `ced`, `textbook`, `primary`, `reference`, or `web` |
| `locator` | optional | Page, section, or paragraph: `"p. 412"` |
| `url` | optional | Must start with `https://` |
| `accessed` | optional | The date you opened a web page: `2026-12-19` |

## course.yaml

```yaml
id: veldra
title: "History of Veldra"
shortTitle: Veldra
level: Honors
type: history
description: "How six salt towns became one country."
units: [u1]
status: verified
```

| Field | Rules |
| --- | --- |
| `title`, `shortTitle` | Up to 80 and 24 characters |
| `level` | `AP`, `Honors`, or `CP` |
| `type` | `history`, `science`, `math`, `english`, `language`, `social-science`, or `other` |
| `description` | One sentence, up to 200 characters |
| `exam` | Optional, AP only. The exam's name exactly as it's written in `content/courses/exam-dates.yaml`, like `exam: Biology` |
| `units` | Unit ids, in order. **A unit folder that isn't listed is skipped without an error.** |

## unit.yaml

```yaml
id: u1
number: 1
title: "Salt and union"
subtitle: "How Veldra became one country"
years: [1702, 1791]
bigPicture:
  - title: "Salt draws people inland"
    body: "Salt springs were the only way to keep fish through winter. By 1702 six towns had grown up around them."
  - title: "Towns fight over the river"
    body: "Every town shipped salt on the same river, the Osk. Tolls rose until trade nearly stopped in 1731."
  - title: "A compact keeps the peace"
    body: "The River Compact of 1734 set one toll. It left workers out, so the peace held only between town councils."
topics: [1-2-river-compact]
timeline:
  - { id: toll-war, date: "1731", label: "The Toll War closes the Osk River", topic: 1-2-river-compact }
  - { id: compact, date: "1734-05-02", label: "The River Compact sets one toll", topic: 1-2-river-compact }
processes:
  - id: making-salt
    title: "Making salt from brine"
    topic: 1-2-river-compact
    steps: ["Pump brine from the spring", "Filter out the sand", "Heat the brine", "Dry the salt"]
categories:
  - id: who-wanted
    title: "Who supported it?"
    buckets: [Councils, Workers, Both]
    items:
      - { text: "One river toll", bucket: Both }
      - { text: "Control of the springs", bucket: Councils }
      - { text: "Shorter night shifts", bucket: Workers }
      - { text: "Fines for late salt", bucket: Councils }
formulas:
  - { id: heat, name: "Heat", tex: "q = mc\\Delta T", note: "T in °C", topic: 1-2-river-compact }
status: verified
sources:
  - { label: "The Veldran Almanac (invented)", kind: reference, locator: "pp. 10–14" }
```

| Field | Rules |
| --- | --- |
| `number`, `title` | Required. `number` is a whole number, 0 or higher. Title up to 100 characters |
| `subtitle` | Optional, up to 140 |
| `bigPicture` | 3 to 5 steps of cause and effect, 2 or 3 sentences each. Title up to 100, body up to 900 |
| `topics` | Topic ids, in order. **A topic file that isn't listed is skipped without an error.** |
| `years` | The first and last year the unit covers. Required if there's a timeline. BCE years are negative: `[-509, 476]` |
| `timeline` | Optional. Each event needs `id`, `date`, `label` (up to 160), and `topic` |
| `processes` | Optional. Steps in order: `id`, `title`, `topic`, and at least 3 `steps` (up to 160 each) |
| `categories` | Optional. 2 or 3 `buckets` (up to 40 each) and at least 4 `items` (up to 120 each). An item's `bucket` must match a bucket name exactly |
| `formulas` | Optional. `id`, `name`, `tex`, `topic`, and an optional `note` (up to 300) |

**Timeline dates** can look like `"1734"`, `"1734-05"`, `"1734-05-02"`, `"May 1734"`, `"c. 1200"`, or `"300 BCE"`. The check
fails if it can't find a year, or if the year falls outside `years`.

Write `timeline`, `processes`, and `categories` whenever the unit has them, because the games run on them. Order it uses 6
timeline events or process steps. Sort it uses 10 category items, so a set
with fewer is never played. Use people and events a student who studied would know, hard to sort but never obscure. Speed recall needs at least 8 key terms.

## Topics

`topics/1-2-river-compact.mdx`, one file per topic. The part between the `---` lines is YAML. Everything after it is the notes.

```mdx
---
id: 1-2-river-compact
number: "1.2"
title: "The River Compact"
dates: "1731–1734"
focus: "How did the towns stop fighting over the river?"
points:
  - "Six separate tolls cost more than the salt is worth"
  - "1731: trade stops in the Toll War"
  - "1734: the town councils agree on one toll, shared equally"
status: verified
checks:
  pass1: { by: "Claude, writing session", at: 2026-12-17 }
  pass2: { by: "Claude, fresh session", at: 2026-12-18 }
sources:
  - { label: "The Veldran Almanac (invented)", kind: reference, locator: "p. 12" }
  - { label: "Letters of Oma Teld (invented)", kind: primary }
---

## The Toll War

- Every town shipped salt on the <Term id="osk-river">Osk River</Term>, and each one charged a toll.
- By **1731** six tolls cost more than the salt was worth, and trade stopped.<Cite n="1" />

## The fix

1. The councils met at Harrow Bridge and agreed on one toll.
2. They signed the <Term id="river-compact">River Compact</Term> on May 2, 1734.<Cite n="1" />

<TeacherNote>
The class uses May 2 as the signing date. One letter says May 4.<Cite n="2" />
</TeacherNote>

<WorkedExample title="Finding a town's share">

Six towns split 120 barrels of tolls equally. How much does each one get?

1. Write the formula: <Formula tex="s = \frac{T}{n}" />
2. Put in the numbers: <Formula tex="s = \frac{120}{6} = 20" />
3. Each town gets **20 barrels**.

</WorkedExample>

<Difference title="Compact or Charter?">

| | River Compact (1734) | Union Charter (1791) |
|---|---|---|
| What it did | Set one toll | Made one country |
| Who signed | Councils only | Councils and workers |

</Difference>

<Check q="Who was left out of the River Compact?" a="Spring workers. Only council members signed it." />
<Check q="What is each share if \(T = 60\) and \(n = 6\)?" a="\(60 / 6 = 10\) barrels." />
```

| Field | Rules |
| --- | --- |
| `number`, `title`, `focus` | Required. `focus` is one question the topic answers, up to 300 characters. Students see it only until `points` is written |
| `points` | Optional, but write them. 3 to 6 bullets, up to 160 characters each, for the unit's study guide. See below |
| `dates` | Optional, up to 60 characters |
| `cedRef` | Optional. The CED topic it matches: `"Topic 5.4"` |
| `checks` | `pass1` and `pass2` are required before `status: verified`. Dates can't go backward |
| `sources` | Numbered from 1 in the order you list them. `<Cite n="2" />` points to the second one |

### Style: short notes
Write the notes a good student would take, not a textbook. This is for every course.

- **Bullets, not paragraphs.** They don't have to be full sentences: "Barbed wire (1874) ends the open range."
- **Main points only.** If a student could get full marks without knowing it, leave it out.
- **In the order it happened**, so cause and effect are easy to follow.
- **Key terms inside the notes**, with `<Term>`. Say what the term is in a few words right after it.
- Comprehensive but short: about 400 to 550 words a topic. Add a line only if it's useful: why something happened, what it led
  to, or a name, date, or number worth knowing.
- At most one chart, and only if it shows something the bullets can't.
- No exam tips, common mistakes, or guesses about what's on the test or what students don't know.

**Organize the unit yourself.** Number topics from 1 with no gaps (6.1, 6.2, 6.3), in the order that makes the story easiest to
follow. Don't copy the College Board's numbers, a video's, or a textbook's. Put the official topic in `cedRef`.

### The study guide
Each unit opens with a study guide: the whole unit on one page that a student can scroll through before a test. Aim for a
10-minute read. The site builds it from what you already wrote. Nothing is written just for it except `points`.

| On the study guide | Comes from |
| --- | --- |
| The big picture, timeline, formula sheet | `unit.yaml` |
| The main points of each topic | the topic's `points` |
| Terms and definitions | terms with `mustKnow: true` |

- Points are part of their topic. Say only what the notes already say, so the same sources back them up, and run the two
  checks on them too.
- They're plain text. Bold, math code, and components fail the check.
- About 4 to 6 must-know terms per topic.
- The timeline shows every event at once, so keep it to the 15 to 25 that a student should be able to place.

### Sections
Students see a list of the page's sections beside the notes, so break a topic up. Each `##` heading starts a section.
Worked examples, comparisons, and check-yourself questions get a section of their own when they come after the notes.

- Start the notes with a `##` heading.
- Keep headings to about 2 to 6 words that say what's in the section: "The Toll War", not "Background".
- Aim for 3 to 6 bullets in a section. If it runs longer, split it or use `###`.

### Order inside a topic
Notes first, then a worked example (math, science, economics) if the topic needs one. The page adds the key terms and sources
at the bottom.

### What you can use in the notes
Headings (`##` and `###`), bullets, numbered lists, **bold**, *italics*, `code`, tables, and these components:

| Component | Attributes |
| --- | --- |
| `<WorkedExample>…</WorkedExample>` | `title` (optional). Show every step |
| `<Difference>…</Difference>` | `title` (optional). A table or bullets |
| `<TeacherNote>…</TeacherNote>` | None. Where the teacher and the standard version differ |
| `<Check />` | `q` and `a` |
| `<Term>…</Term>` | `id`, which must be in this unit's `terms.yaml` |
| `<Cite />` | `n`, a number from this topic's `sources` |
| `<Formula />` | `tex` |
| `<Chart>…</Chart>` | `type` (`bar` or `line`), `title`, `alt`, and an optional `unit`. See [Charts and flows](#charts-and-flows) |
| `<Flow>…</Flow>` | `title`. See [Charts and flows](#charts-and-flows) |
| `<Figure />` | `src`, `alt`, `credit`, `license`, and an optional `caption` |

Things that fail the check or go wrong:
- Anything else in angle brackets, links, plain web addresses, blockquotes, `#` headings, comments, imports, or `---` lines.
- Curly braces, and `<` right before a number or letter. Write `\{` and `\<`.
- A straight double quote inside a `"..."` attribute. Put single quotes around the attribute: `a='She said "no"'`.
- Attributes in curly braces. Write `n="1"`, not `n={1}`.

### Charts and flows

A picture breaks up a page of bullets. Use one when it shows something faster than a sentence would.

| You want to show | Use |
| --- | --- |
| How amounts compare | `<Chart type="bar">` |
| How an amount changed over time, with 3 or more dates | `<Chart type="line">` |
| How one thing led to the next | `<Flow>` |
| How two things differ in words | `<Difference>` |
| One or two numbers | A sentence |

```mdx
<Chart type="bar" title="Salt shipped on the Osk" unit="barrels" alt="Shipments fall each time a toll is added, and nearly stop after the last one.">

| Year | Barrels |
|---|---|
| 1725 | 900 |
| 1728 | 610 |
| 1731 | 40 |

Four tolls in 1725, five in 1728, and six in 1731.<Cite n="1" />

</Chart>

<Flow title="Why the councils gave in">

1. Every spring closed for nine days in November.
2. Towns ran low on the salt that kept fish through winter.
3. The councils let workers vote.<Cite n="1" />

</Flow>
```

**Every chart needs a cited source.** Put `<Cite n="1" />` after the title, after a number, or on a line under the table. The
check warns you when a chart has none, and fails once the topic is verified. A `<Cite>` outside the chart doesn't count. With a `<Cite>` in the title, put single quotes around the title:
`title='Track in use<Cite n="1" />'`.

For both:
- Leave a blank line above and below the table or list.
- Use plain text and `<Cite>` only: no bold, key terms, or math. Titles are up to 100 characters.
- You can add one line of text above or below the table or list, up to 200 characters. Students see it under the picture.

For `<Chart>`:
- The table has 2 to 12 rows and one or two columns of numbers. The first column names the rows, up to 40 characters, or 12 on a
  line chart.
- Write numbers like `30,600`, `4.5`, `$12`, or `8%`, up to 12 characters. Words go in `unit` ("millions of people"). Nothing below zero.
- Every number shares one scale that starts at zero. Two columns need the same unit, so don't put miles next to dollars.
  Say what it is in `unit`, unless every number has a `$` or `%`.
- On a line chart, years go from earliest to latest. They're spaced by time, so a missing decade shows as a wider gap.
- `alt` describes the pattern in words, up to 300 characters: what rises, falls, or stands out. Leave the numbers out, because
  screen readers get the table too.
- The first column's heading shows on the chart when its rows are plain numbers, so name what they count ("Minutes," not "Time").
  `Year` and `Decade` don't show, since years explain themselves.

For `<Flow>`:
- 3 to 6 steps, up to 160 characters each. Short is better: three steps of 90 characters or less sit side by side on a wide
  screen.
- Each step has to cause the next one. For events that only happened in order, use the unit's `timeline`.

## Math

Math is written in [TeX that KaTeX supports](https://katex.org/docs/supported). **How you write it depends on where it goes.**

| Where | How | Example |
| --- | --- | --- |
| Topic notes | `<Formula>`, one backslash | `<Formula tex="M = \frac{n}{V}" />` |
| `q` and `a` in `<Check>` | `\( ... \)`, one backslash | `a="0.5 M, because \(1 / 2 = 0.5\)."` |
| Question `prompt`, choice `text` and `explanation`, question `explanation`, rubric points, card `front` and `back`, term `definition` and `whyItMatters`, topic `points`, the big picture, formula notes, and everything in a cheat sheet but its titles | `\\( ... \\)` in double quotes, two backslashes everywhere | `"\\(M = \\frac{3.0}{1.5} = 2.0\\)"` |
| `tex` in `unit.yaml` formulas | No parentheses, two backslashes | `tex: "q = mc\\Delta T"` |

A `<Formula>` alone on its line is centered and larger. Inside a sentence it stays in the line. In YAML, `\\[ ... \\]` gives a formula
its own line.

Fractions, sums, and limits show at full size, in a font made for math. A new symbol may be missing from that font, so look at the page.

Watch for these, because the check won't catch them:
- `\( ... \)` in the topic notes loses its backslashes and shows as plain text. Use `<Formula>` there.
- Nothing else supports math. In term names, titles, stimulus text, timeline labels, process steps, and category items, students
  would see the raw code. Type the characters instead: x², ×, °, Δ, →.

Dollar signs are always dollar signs. `$5` is safe anywhere.

## terms.yaml

Key terms and people. Each one becomes a definition students can tap, a row in the topic's key terms table, a flashcard, and an
item in the games. Once a unit has 20 must-know terms, Match and Speed recall use only those.

```yaml
- id: osk-river
  term: "Osk River"
  definition: "The one river all six towns used to ship salt"
  whyItMatters: "Sharing it caused the Toll War"
  topic: 1-2-river-compact
  mustKnow: false
  kind: other
  sources: [{ label: "The Veldran Almanac (invented)", kind: reference }]
- id: river-compact
  term: "River Compact"
  definition: "The 1734 agreement that set one shared river toll"
  whyItMatters: "It was the first rule all six towns followed"
  topic: 1-2-river-compact
  mustKnow: true
  kind: law
  aliases: ["The Compact"]
  sources: [{ label: "The Veldran Almanac (invented)", kind: reference }]
```

- `kind` is `term`, `person`, `event`, `law`, `case`, `concept`, `formula`, or `other`.
- `mustKnow: true` is for terms you'd be lost without on the test. If every term is a must-know, none of them are.
- `term` is up to 100 characters. `definition` and `whyItMatters` are up to 400 each, and shorter is better.
- Keep the term itself out of its definition. The games show a definition and ask for the term.

## cards.yaml (optional)

Flashcards beyond the key terms, such as formulas and dates. Don't repeat a term here, since it already has a card.

```yaml
- id: compact-date
  front: "When was the River Compact signed?"
  back: "May 2, 1734"
  topic: 1-2-river-compact
  mustKnow: true
  sources: [{ label: "The Veldran Almanac (invented)", kind: reference, locator: "p. 12" }]
```

Most of the deck should be key terms. The check warns you when more than a quarter of it comes from this file.

`front` is up to 300 characters and `back` up to 500. `mustKnow` is optional here and means no if you leave it out.

## cheatsheet.yaml (optional)

One printed letter page for the whole unit. It's about how things changed and why, not a list of events. Take every claim from
the unit's own checked topics, and record two checks.

```yaml
thesis: "Salt brought six towns together on one river, then workers forced them to share power."
columns: ["In 1702", "In 1791"]
changes:
  - ["River", "Many tolls", "One toll"]
sections:
  - title: "Workers"
    points: ["**Left out** of the compact", "**Strike** for nine days, then win the vote"]
status: verified
checks:
  pass1: { by: "Claude", at: 2026-12-19 }
  pass2: { by: "Claude, separate checking session", at: 2026-12-19 }
```

The first column is headed "What changed". For a unit that isn't about change, name it yourself, as in `rows: "Test"`.

Use 3 to 7 changes and 12 to 14 sections of 3 to 5 points. `**Bold**` and `*italics*` work in points. Print it and check that it
fills one page and no more.

## questions.yaml

```yaml
- id: veldra.u1.q0001
  topic: 1-2-river-compact
  kind: mcq
  stimulus:
    type: table
    content: |-
      Year | Tolls on the Osk | Salt shipped (barrels)
      1725 | 4 | 900
      1728 | 5 | 610
      1731 | 6 | 40
    source: { label: "The Veldran Almanac (invented)", kind: reference }
  prompt: "What does the table suggest about tolls and trade?"
  choices:
    - { id: A, text: "More tolls, more salt", explanation: "Shipments fell each time a toll was added." }
    - { id: B, text: "Fewer tolls, less salt", explanation: "The number of tolls rose across the table." }
    - { id: C, text: "More tolls, less salt", explanation: "Each added toll came with a drop in shipments." }
    - { id: D, text: "Tolls had no effect", explanation: "Shipments fell from 900 barrels to 40." }
  answer: C
  skill: "Data analysis"
  terms: [osk-river]
  difficulty: 2
  status: verified
  sources: [{ label: "The Veldran Almanac (invented)", kind: reference }]
- id: veldra.u1.q0002
  topic: 1-2-river-compact
  kind: numeric
  prompt: "You dissolve 3.0 mol of salt in 1.5 L of water. What is the molarity?"
  numeric: { value: 2, tolerance: 0.05, unit: "M" }
  explanation: "\\(M = \\frac{3.0}{1.5} = 2.0\\)"
  difficulty: 2
  status: verified
  sources: [{ label: "The Veldran Almanac (invented)", kind: reference }]
```

| Field | Rules |
| --- | --- |
| `kind` | `mcq`, `numeric`, or `frq` |
| `prompt` | Up to 1,500 characters |
| `difficulty` | `1` recall, `2` apply it, `3` takes a few steps |
| `skill` | Optional: `"Causation"`, `"Sourcing"`, `"Data analysis"`, `"Close reading"` |
| `terms` | Ids from `terms.yaml` that the question tests. See below |
| `choices`, `answer` | `mcq` only. Exactly A, B, C, and D in that order, one answer, and **an explanation on every choice**. Text up to 400 characters, explanation up to 800 |
| `numeric` | `numeric` only. `value`, `tolerance` (how far off still counts, `0` for exact), and an optional `unit` |
| `explanation` | The worked solution. Required for `numeric`. For `frq` it's a model answer. Up to 2,000 characters |
| `rubric` | `frq` only, and required there |
| `stimulus` | Optional. See below |

A **stimulus** is what the student reads or looks at first. It always needs a `type`, `content`, and one `source`.

- `text`: an excerpt, up to 4,000 characters. Quote it exactly.
- `table`: one row per line, with ` | ` between cells. The first row is the headings.
- `image`: `content` is the image path. It also needs `alt`, `credit`, and `license`. `caption` is optional.

**Every key term needs a question.** Under `terms`, list a term only if a student has to know it to get the question right.
Naming it in a wrong choice doesn't count. Students never see this list. The check prints each term that no question tests.

### Writing hard questions
Aim for the hardest questions a fair test at that level would ask. Students come back to them until they get them all.

- **Ask what a term does, not what it means.** Flashcards already cover definitions. "What did the River Compact do?" is recall.
  "Salt shipments recovered after 1734. Which change best explains it?" needs the same fact and a reason.
- **Give them something new to work with:** a table, a short excerpt, a case that isn't in the notes, or numbers they haven't
  seen. If the notes answer the question word for word, it's difficulty 1.
- **Make them connect two things:** a cause and its effect, two laws that look alike, what changed and what didn't, or which
  claim goes further than the evidence.
- **Hard means more thinking, not trickier wording.** No double negatives, no trivia, nothing past the level of the course. The
  question should make sense before they read the choices.
- `1` is one fact from memory. `2` uses a fact in a new place. `3` takes two or more steps, or weighs two answers that both
  sound right. **At most a quarter of a unit can be `1`.**
- A student's first unit test has 30 questions, hardest first, and later ones have 25. Write at least 30 per unit at difficulty
  2 or 3, plus more so the second test has something new. The sample course is smaller, because it's only there to show the format
  and test the site. Copy how its questions are written, not how many there are.

### Writing wrong choices that tempt
A student who half knows it should have to stop and think. Start from what that student would believe:

- **True, but not the answer.** "Only councils signed it" is true of the Compact. It doesn't explain why trade came back.
- **The neighbor.** The right idea for a different term, year, or step: the Charter when the question is about the Compact.
- **Backwards.** Cause and effect swapped, or the right trend in the wrong direction.
- **One step short.** What you'd get by forgetting the last step, or by using the right formula with the wrong number.
- **Too strong.** A fair claim pushed to "all," "only," or "never." Use those words in some right answers too, so they aren't
  a clue.

Then read it as a student who never studied. If you can rule out a choice because it's silly, off topic, or a different shape
from the rest, rewrite it. Every wrong choice still has to be clearly wrong to someone who knows the material, and its
explanation says which mistake it is.

Write the right answer so it's fully correct, then give the wrong choices the same amount of detail. It can be the longest choice
or the shortest. Don't trim or pad one to hit a number, as long as length never becomes a pattern.

### Writing good questions
- **Write your own.** Match the format of the real exam, and never copy a question from the College Board, a textbook, a
  teacher's quiz, or another site.
- **One right answer** that you could defend to a teacher. Every wrong choice is wrong for a reason, and its explanation says
  what the reason is.
- **Length gives nothing away.** Keep all four choices about the same length and structure.
- Wrong choices come from real, related ideas: a nearby term, something from the same era, a mistake students often make.
- Spread the right answers evenly across A, B, C, and D.
- Mix recall, applying an idea to a new situation, and telling two similar things apart. Use all three difficulty levels.
- Choices appear in a shuffled order, so never write "both A and C" or "all of the above."
- A topic quiz has 6 questions. Write more than 6 per topic, or the second try is the same quiz.

## frq.yaml (optional)

Free-response questions. The fields are the same as `questions.yaml`. Students write an answer, then score it themselves
against the rubric, so each point has to be something they can check with a yes or no.

```yaml
- id: veldra.u1.qf1
  topic: 1-2-river-compact
  kind: frq
  prompt: "In a short paragraph, explain how the River Compact ended the Toll War."
  explanation: "By 1731 six tolls cost more than the salt was worth. The Compact replaced them with one shared toll in 1734, so shipping paid off again."
  rubric:
    - point: "Says that six separate tolls had stopped trade"
    - point: "Says that the Compact set one shared toll"
  terms: [river-compact]
  difficulty: 3
  status: verified
  sources: [{ label: "The Veldran Almanac (invented)", kind: reference }]
```

Rubric points are up to 400 characters each. Don't copy released College Board prompts.

## Images

Use only public domain or Creative Commons images. Put the file in `public/content/<course-id>/` as a png, jpg, webp, or avif,
with no spaces in the name. In the content file, leave off `public`:

`<Figure src="/content/apush/map-1850.png" alt="Map of free and slave states after the Compromise of 1850" caption="The United States in 1850" credit="Library of Congress" license="Public domain" />`

`alt` describes what the image shows, for someone who can't see it. `credit` and `license` come from the page where you found
the image. If it doesn't name a license, don't use it.

## Writing style

Write like a strong student explaining it to a friend.

- Cover everything on the test at that level and nothing else.
- Use short bullets with the **key terms in bold**. Keep real nouns, dates, numbers, and causes in them. If a sentence would
  fit any topic, cut it.
- Keep it plain enough to copy into a notes document.
- Skip the words that make writing sound like AI: "delve," "crucial," "pivotal," "tapestry," "landscape," "it's important to
  note," "in conclusion." Skip strings of dashes, lists padded out to three, and stacked "may possibly."
- Quote only primary sources. Keep quotes short, exact, and cited.
- **Never invent a quote, number, date, or source.** If you can't find a source, leave the claim out.

## The two checks

Every fact gets checked twice, and each check is recorded in the topic's `checks`. No person has to approve it.

While drafting, put `TODO-VERIFY:` next to anything you aren't sure of. Nothing with that marker can be verified.

1. **Pass 1, the writer.** Go claim by claim through every date, name, number, quote, definition, cause, formula, and answer.
   Find each one in its source. Fix it or flag it.
2. **Pass 2, fresh eyes.** A new session that never saw the draft being written checks every claim again. It solves every
   question before looking at the answer, and confirms that each wrong choice really is wrong. List every change. It also looks for questions with two right
   answers, length clues, claims that are too simple or too deep for the level, and anything that contradicts the class
   materials. A question reworded in this pass needs a second read by someone who didn't reword it.

A third pass is optional. Record it as `pass3`.

If the passes disagree, or no source confirms a claim, **remove the claim** and list it in the pull request.

Each pass covers the whole topic: its notes, terms, cards, and questions, plus its timeline events, processes, and formulas.
Record a pass only after doing it:

```yaml
checks:
  pass1: { by: "Claude, writing session", at: 2026-12-17 }
  pass2: { by: "Claude, fresh session", at: 2026-12-18 }
```

`by` says who did it, up to 80 characters. The repo is public, so don't use a student's full name. The computer can only see
that the entries exist. It can't tell whether anyone did the work.

If you change a fact after it's live, run the passes again and update the dates.

## Before you open the pull request

Run `pnpm content:check`. It **fails** on:
- A missing, misspelled, or too-long field
- An id used twice, or a reference to something that doesn't exist
- Anything verified without a source, without its topic's two checks, or with a `TODO-VERIFY` left in it
- A multiple-choice question without four different choices, one answer, and four explanations
- A timeline date it can't read, or one outside `years`
- Anything in the notes that isn't on the allowed list, or math that doesn't parse
- A chart or flow without a title, a chart without alt text, text where a number should be, two columns
  without a unit, or too many rows or steps
- A chart that cites no source in a verified topic
- A missing image, or one without alt text, credit, and a license
- Any mention of the class materials folder

In a verified unit of an AP or Honors course, it also **fails** on:
- A key term that no verified question tests
- More than a quarter of the questions at difficulty 1 (two are always fine)
- A right answer at least 1.5 times as long as every wrong one and 15 characters longer
- The right answer being the longest choice too often, or one letter being right too often or too rarely. "Too" means luck
  would do it less than 1 time in 1,000: 12 of 20 questions, 27 of 60, or a letter that's never right in 25.

It **warns** about the same things in every other unit. It also warns when one letter is the answer, or the right answer is the
longest choice, more than 40% of the time, and when a chart in an unverified topic cites no source. Warnings don't stop the build, so read them and fix the questions.

Then look at the unit yourself with `pnpm dev`. `/add-unit` does all of this from start to finish.

When a student reports a mistake, fix it in a pull request that mentions the report's number.
