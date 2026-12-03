# UX/UI audit and redesign · December 2026

How Jote Pap was checked, what was wrong, and what changed.

## How it was checked

- **[axe-core](https://github.com/dequelabs/axe-core)** (WCAG 2.0/2.1/2.2 A and AA rules, plus best practices). It ran on 6 screens (Today, Month, Data, Insights, the Fixed & income chat and Settings) at phone width (390 px) and desktop width (1440 px), with 3 months of sample data.
- **[Lighthouse](https://github.com/GoogleChrome/lighthouse)**: performance, accessibility, best practices and SEO.
- **Screenshots** of every screen at both sizes, reviewed by hand.
- **Scripted tests** with Playwright, covering:
  - sort, filter, search and time range;
  - tap a row to edit, then save, then back to the table;
  - delete;
  - keyboard sorting;
  - CSV export;
  - the opening screen and sign-in.

## Results

| Check | Before | After |
|---|---|---|
| axe violations (12 screen × size runs) | 5 rule types on every screen: colour contrast, unnamed charts, empty table headers, no `h1`, unlabelled selects | **0** |
| Lighthouse accessibility | 95 | **100** |
| Lighthouse performance | 92 | 93 |
| Lighthouse best practices · SEO | 96 · 100 | 96 · 100 |

The best-practices score is held back by console errors from Firebase, which is blocked in the test setup. It doesn't happen on the live site.

## What was wrong

**Bugs**
1. On phones the whole Insights desk always showed under the Today list. A later `.desk { display: grid }` rule overrode the rule that hides inactive tabs.
2. The hidden toast was not fully off screen. A small dark blob peeked out at the bottom middle of every screen.

**Layout and navigation**

3. The section tabs sat in the middle of the page, under the add form. On a phone you had to scroll past the summary and the form to change section, then scroll again to reach the content.
4. On a computer there was no way to switch sections. Month sat under Today on the left, and Insights was always on the right.
5. There was no single place to see every entry, sort or filter it, or total a selection.
6. The only way to delete an entry was the small ×. There was no Delete while editing.

**Accessibility**

7. White text on the brand red `#ff3b3b` was 3.5:1. The minimum is 4.5:1. This affected the Add button, the active Food chip and the Spent today card.
8. The active Fixed cost and Saving chips had white text on yellow and on sky blue.
9. Grey helper text `#8a8daa` was 3.2:1. Green numbers `#12a66a` were 3.1:1. Faded table rows were 1.8:1.
10. The "Over pace" badge was red on yellow (3.1:1). The landing page link was yellow on blue (3.6:1).
11. The charts were images with no name, two table columns had empty headers, the Settings template fields had no labels, and the page had no `h1` and no `main` landmark.

## What changed

**Navigation (research: thumb reach, 3–5 top-level sections)**
- On phones, a bottom bar holds **Today · Month · Data · Insights**, with an icon and a label each. Taps are at least 48 px tall, and the bar sits above the iPhone home indicator.
- Today owns the summary and the add form. The other sections open straight to their content, at the top.
- On a computer, Today stays on the left. A switch above the right side picks **Month · Data · Insights**, and Insights is the default.
- The chat-head button and the toast moved up above the bottom bar. The chat head is hidden on Data so it doesn't cover the Amount column.

**Data tab (research: sortable headers that show their direction, filters in one row above the table, sticky column titles, row actions on tap)**
- Columns: Date, Name, Category, Amount.
- Sorting:
  - Tapping a column title sorts by it, and tapping it again reverses the order.
  - Text columns start A to Z; date and amount start with the newest or largest first.
  - Blank amounts always sort last.
  - Each column title is a real button, and `aria-sort` tells screen readers the order.
- Filters:
  - search by name;
  - category chips (on or off);
  - **Blank only**;
  - time range: the month in the top bar, the last 3 months, that year, or all time;
  - **Clear filters** appears when any filter is on.
  - Filters and sort are remembered on the device.
- A summary line totals what's shown: rows, spent, income, fixed, saving, and how many are blank. Screen readers announce it.
- Behaviour:
  - Column titles stay visible under the top bar while you scroll.
  - 200 rows show at first, then "Show more".
  - On narrow phones the Category column shrinks to a coloured dot, to make room for the name.
- Tapping a row, or pressing Enter on it, opens it for editing. On a phone that goes to Today and back to Data after saving. While editing, the form has a **Delete** button with undo.
- **Export CSV** downloads exactly the filtered rows, in the current sort order.
- Older months load live, and only when a longer time range needs them.

**Colour (same red, blue and yellow theme, adjusted so text is readable)**
- Red `#ff3b3b` → `#e5242b` (white text 4.55:1). Dark red for text → `#c4141b`.
- Green → `#0b7f50` (5.0:1). Grey text → `#6b6f8e` (4.9:1 on white).
- The active Fixed cost and Saving chips use dark text.
- Status badges are solid colour with white text.
- The landing page link is white with a yellow underline.

**Markup**
- The app name is the `h1`, and the opening, sign-in and landing screens are each a `main`.
- Each chart is named from its panel title, for example "Daily spend chart".
- Empty column headers have hidden text, and the Settings template fields have labels.

## Sources

- [Nielsen Norman Group: Mobile tables](https://www.nngroup.com/articles/mobile-tables/)
- [LogRocket: Data table design best practices](https://blog.logrocket.com/ux-design/data-table-design-best-practices/)
- [Smart Interface Design Patterns: Complex data tables](https://smart-interface-design-patterns.com/articles/complex-tables/)
- [uxdesign.cc: How to design data tables for phones](https://uxdesign.cc/how-to-design-data-tables-for-phones-7ed6b04da10)
- [onething.design: Budget app design](https://www.onething.design/post/budget-app-design)
- [Ninja Tables: Sticky headers vs fixed columns on mobile](https://ninjatables.com/sticky-headers-vs-fixed-columns/)
