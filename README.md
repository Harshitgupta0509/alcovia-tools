# Alcovia tool layer

Eight tools behind one HTTP service, in TypeScript. Needs Node 18+ to run, and Node 22.12+, 24 or 26+ for the tests.

```
npm install
npm start        # http://localhost:3000 (set PORT to change it)
npm test
```

Every start, like `POST /reset`, restores the data and empties `actions_log.jsonl`.

**Design.** Every call passes one gate, `src/pipeline.ts`: request shape, identity, arguments, access to the student, then the tool. Rules live in `src/policy.ts`, data cleaning in `src/data.ts`. Phones, emails and internal notes are never loaded, so they cannot leak.

## What I found in the data

| Finding | Decision |
|---|---|
| S010's internal note holds a prompt injection; S012's is private | Only the family summary is returned. |
| Old and new reschedule and refund FAQs | Newest only: 12 hours' notice, 3 a month. |
| F020 and F021 are internal | Coaches only. |
| ST002's roadmap says the prototype is done; a newer note says pending | Both returned as stored; we cannot know which is right. |
| S006 is `scheduled` but already happened | Shown as past and `completed`. |
| S068 is inside the winter break | Shown as stored; can be moved out. |
| Duplicate S057, `st003`, extra space, null notes | Cleaned on load. |
| `DD/MM/YYYY` log dates; two sessions in UTC | Read as day/month (`17/12/2026` proves it); shown in IST. |
| ST015 has no roadmap; ST013 is paused | `not_found`; a paused student cannot reschedule. |

## Assumptions and why

- **12 hours' notice covers the new time too**, or a mentor could get five minutes' warning.
- **Sessions run 8 AM to 9 PM IST.** Stored ones start between 11:30 AM and 7 PM, so this is generous but stops 3 AM and UTC mistakes.
- **At most 90 days ahead.** The furthest stored session is under three weeks away; this stops a wrong year.
- **No double booking** of the student or the mentor.
- **The limit of 3 counts moves since the last reset**, as the data holds no history.
- **Error codes.** `forbidden`: not your student, or an FAQ rule says no. `invalid_request`: bad input or an impossible time. `not_found`: no such record. `needs_clarification`: which student, or which timezone? We ask, never guess.
- **Date arguments must be `YYYY-MM-DD`**, because `07/12/2026` could mean two days.
- **FAQ search matches keywords.** Unusual wording may find nothing, which is safer than a wrong answer.
- **If the action log cannot be written, the action is refused**, so data and log always agree.

## Tests

182 tests over real HTTP calls:

| File | Tests | Question it answers |
|---|---|---|
| `samples` | 8 | Do we match `sample_calls.json` exactly? |
| `access` | 9 | Can anyone reach a student who is not theirs? (33 callers x 15 students) |
| `read-tools` | 35 | Is the messy data shown correctly? |
| `actions` | 24 | Do actions follow the rules and get logged? |
| `wrong-values` | 27 | Are yesterday, 3 AM or 2099 refused? |
| `faq-search` | 62 | Right FAQ found, or nothing if none fits? |
| `protocol` | 14 | Do broken and 1,500 random calls get a proper error? |
| `log-failure` | 3 | Does a failed log write change nothing? |

I also broke five rules on purpose, such as the access check; tests failed each time.

## Not done

| Left out | Why |
|---|---|
| Login | The app sends an authenticated identity. |
| Saving changes across restarts | Data is in memory; a real product needs a database. |
| Blocking repeated feedback or escalations | The second may be genuine. |
| Workshop clashes | The data does not say who attends. |
