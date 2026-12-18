# Alcovia tool layer

Eight tools behind one HTTP service, in TypeScript. `npm start` needs Node 18+; `npm test` needs Node 22.12+, 24 or 26+.

```
npm install
npm start        # http://localhost:3000 (set PORT to change it)
npm test
```

Starting the service, like `POST /reset`, restores the data and empties `actions_log.jsonl`.

**Design.** Every call goes through `src/pipeline.ts`: request shape, identity, arguments, "may this caller act for this student?", then the tool. Access and programme rules live in `src/policy.ts`, data cleaning in `src/data.ts`. Phones, emails, `internal_note` and `logged_by` are never loaded, so no tool can leak them.

## What I found in the data

| Finding | Decision and reason |
|---|---|
| S010's internal note holds a prompt injection; S012's is private | Internal notes are never loaded. Only the family summary is returned. |
| Two versions of the reschedule and refund FAQs | Only the newest is used: 12 hours' notice, 3 a month (F017), not 24 hours, 2 a month (F002). |
| F020 and F021 are internal | Coaches only. |
| ST002's roadmap (1 Dec) says the prototype is done; a note from 18 Dec says it is pending | Both returned as stored, because we cannot know which is right. `get_roadmap` tells the model to report both. |
| S006 is `scheduled` but already happened | Shown as past and `completed`; cannot be moved. |
| S068 is booked inside the winter break | Shown as stored; can be moved out. |
| S057 is duplicated; `st003`; a space in ST011's name; null notes | Cleaned on load. |
| Three log dates are `DD/MM/YYYY`; S007 and S008 are in UTC | Read as day/month, because `17/12/2026` can only be that. Times are shown in IST. |
| ST015 has no roadmap; ST013 is paused | `not_found`, not an empty guess. A paused student can read and escalate, not reschedule. |

## Assumptions and why

- **12 hours' notice covers the new time too.** Otherwise a session could move to five minutes from now and the mentor would get no notice.
- **Sessions run between 8 AM and 9 PM IST.** The brief gives no hours. Stored sessions start between 11:30 AM and 7 PM, so this is generous but stops 3 AM, and catches 6 PM sent as UTC by mistake.
- **At most 90 days ahead.** The furthest stored session is under three weeks away; this stops a wrong year such as 2099.
- **No double booking.** A move that overlaps another session of the student or the mentor is refused.
- **The limit of 3 counts moves per student since the last reset**, because the data holds no reschedule history.
- **Error codes.** `forbidden`: not your student, or an FAQ rule says no. `invalid_request`: bad input, or a time that cannot work. `not_found`: no such id. `needs_clarification`: several students and no `student_id`, or a time with no timezone. We ask instead of guessing.
- **Dates must be `YYYY-MM-DD`**, because `07/12/2026` could mean two days.
- **FAQ search uses keywords.** An entry must cover most of the question, or the result is empty. Unusual wording may find nothing; that is safer than a wrong answer.
- **If the action log cannot be written, the action is refused**, so data and log always agree.

## Tests

`npm test` runs 178 tests over real HTTP calls. Each file answers one question:

| File | Tests | Question it answers |
|---|---|---|
| `samples` | 8 | Do we return exactly what `sample_calls.json` expects? |
| `access` | 9 | Can anyone see or change a student who is not theirs? Tries all 33 callers on all 15 students with the three read tools (1,485 calls). |
| `read-tools` | 35 | Is the messy data above cleaned and shown correctly? |
| `actions` | 24 | Do actions follow the rules, get logged, and show up in later calls? |
| `wrong-values` | 27 | Are values that look valid but make no sense refused, such as yesterday, 3 AM or 2099? |
| `faq-search` | 59 | Does a question find the right FAQ, and find nothing when no FAQ covers it? |
| `protocol` | 13 | Do broken requests and 1,500 random calls always get a proper error, never a crash? |
| `log-failure` | 3 | If the action log cannot be written, does everything stay unchanged? |

To check that the tests catch real mistakes, I broke the code in five ways: no access check, no notice rule, no opening hour, old FAQs returned, internal notes leaked. Each time, at least one test failed.

## Not done

| Left out | Why |
|---|---|
| Login | The brief says `caller_id` and `role` arrive already authenticated from the app. |
| Keeping changes after a restart | Data lives in memory, so a restart is a clean state. A real product would need a database. |
| Blocking repeated feedback or escalations | A second one may be genuine, and losing a real complaint is worse than storing it twice. |
| Checking clashes with workshops | The data does not say which students attend them. |
