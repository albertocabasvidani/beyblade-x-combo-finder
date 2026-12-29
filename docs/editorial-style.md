# Editorial style guide

How the written pages of beybladexcombos.com should read. It is given to the writing, editing,
fact-checking and SEO agents of the editorial workflow (`docs/editorial-workflow.md`) together with the
fact sheet of the page and three published pages as examples of the voice:
`src/content/parts/shark-scale.mdx`, `src/content/parts/cobalt-dragoon.mdx`,
`src/content/parts/wizard-rod.mdx`.

## Who reads the page

A player who searched for the best combo for a part they own or are about to buy. They want to know
what to build, why that build wins, which parts it needs, what beats it and where the part is sold.
Most of them are not native English speakers: short sentences and plain words.

## The point goes first

The opening paragraph has no heading. Its first two sentences say what the part is and give the
answer the reader came for: the build that places most, or the one fact that explains how the part is
played. A reader who stops after the opening still leaves with the answer.

Every section opens with its conclusion and then gives the reason. A paragraph that builds up to its
point gets turned around.

## One angle per page

Each page has one angle, taken from the fact sheet, and the title and the sections follow from it.
The angle is whatever is true of this part and not of the others. Examples of angles found in the
data: the part is settled on a single bit; two ratchets split the results; it is the left-spin option;
its Hasbro release has a different stock combo; it is a recent release with few results yet; it placed
a lot in spring and almost never since.

Section headings are written for this part ("Why 9-60 and not 1-60", "What Elevate does for a left-spin
blade"). A heading that could sit unchanged on another part's page is rewritten. Two pages never share
the same sequence of headings.

A page covers, in the order that suits its angle:

- the builds that place most and why they work, from the parts they use;
- the alternatives, including what to use when the key bit or ratchet is missing;
- what the part struggles against, only where the fact sheet supports it (its stats, its type, the
  parts it is paired with);
- where the part is sold: set codes, the Takara Tomy and the Hasbro name, the stock combo, and what a
  tournament build still needs from other sets;
- optionally a closing "Quick answers" section with two or three questions people type into a search
  box, each answered in one or two sentences.

## Facts

Every fact comes from the fact sheet. Nothing comes from memory: not a weight, not a release date, not a
tournament result, not a matchup. A sentence the fact sheet cannot support is cut, and the page is
shorter.

Numbers that change do not appear in the text: placements, wins, events, shares, scores, ranking
positions, "this month". The tables on the page show them, recalculated at every build, and the text
can point at them ("the last-30-days column below shows which of the two is placing more"). What stays
true goes in the text: the three stats of the part, the names of ratchets and bits, set codes, which
build is the most played, a named result at a named event.

Wiki extracts in the fact sheet are a source of facts (shape, weight, gimmick, spin direction). They
are never copied or closely paraphrased.

When a part has few results, the page says so in plain words and describes what is known: what the
part is, its stats next to similar blades, the builds seen so far. It does not predict.

No prices, in any form.

## Voice

Plain and specific, the way a player who has read every result would explain it at a tournament
table. Calm: the data carries the weight, the adjectives do not.

- Short sentences. One idea each.
- Concrete nouns: the name of the bit, the ratchet, the set. "Low Rush" and not "this bit" when it is
  the first mention in a paragraph.
- Takara Tomy names first. The Hasbro name once, in the opening, when it differs ("sold by Hasbro as
  Scale Shark"). Ratchets as `1-60`. Bit names capitalised (Low Rush, Free Ball).
- Present tense for how a part plays, past tense for results.
- "You" is fine when the sentence is about what the reader should build or buy.

## What the text does not do

The mechanical part of this list lives in `scripts/lib/editorial-blacklist.json` and is enforced by
`npm run editorial:lint`. The moves behind it:

- **Telling the reader that something matters** instead of saying the thing. If deleting a phrase
  loses no fact, number, mechanism or instruction, the phrase goes.
- **Knocking down a claim nobody made**: "it isn't just an attack blade", "more than a stamina part".
  Say what it is.
- **Teasing a point** before making it: "here is where it gets interesting", a question that the next
  sentence answers.
- **Closing by summarising**. The page ends on its last useful fact.
- **Lists of three by habit**. A list has as many items as there are things.
- **Hedging**: "arguably", "generally", "it could be said". Either the fact sheet supports the
  sentence or the sentence goes.
- **Unnamed authority**: "players agree", "experts say". Name the event or the result, or cut.
- **Hype**: "dominant", "insane", "must-have", "top-tier monster". The tables say how good it is.

## Format

- Markdown, no H1 (the layout prints the title). Sections with `##`. No `###` unless a section really
  has parts.
- Paragraphs carry the page. At most two lists, used for parallel items such as the main builds.
- Bold only for a build or a part on its first mention in a section, as on the example pages. No bold
  phrase followed by a colon at the start of a list item.
- No em dash, no exclamation mark, no emoji.
- 400 to 650 words. The page stops when the reader has what they came for.

## Links

At least three internal links to published pages listed in the fact sheet, where the linked page is
what the sentence is about. Anchors are descriptive and all different ("the Wizard Rod page", "its
9-60 Kick build"). No external links.

Up to two Amazon links inside the text, where the reader is told which set to buy:
`<AmazonLink part="shark-scale">UX-15 SharkScale Deck Set</AmazonLink>`. `part` is the id of the part
the sentence sends the reader to buy (the blade, or the bit or ratchet a build needs). The component
adds the affiliate tag, the visitor's Amazon store and the `sponsored` attributes. An Amazon URL is
never written by hand. The "Where to buy" box under the article is added by the page, not by the text.

## Title and description

- Blade and Main Blade pages: the title starts with "Best <Name> Combos" and continues with the angle
  of the page, 50 to 60 characters, different from every other title. It is also the H1. When the Hasbro
  name differs, it goes in brackets right after "Combos": "Best Wizard Rod Combos (Wand Wizard): Why
  1-60 Hexa Rules". Many searches use the Hasbro name ("hover wyvern", "soar phoenix", "rock golem").
- Description: 120 to 155 characters, with the Hasbro name when it differs, and no number that ages.
- The description uses the words of the search ("best <Name> combos") and gives a reason to open the
  page. It does not name the combo that answers the search: the answer is in the opening of the page.
- Ratchet and bit pages: the title starts with the name and what the part is ("Low Rush Bit: ...").
