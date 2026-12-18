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

They cover the sample calls, every caller against every student, each finding and limit above, wrong but well-formed values, and 1,500 random calls. Removing the access check, the notice rule, the hours rule or the newest-FAQ rule, or leaking internal notes, makes them fail.

## Not done

No real login (the app supplies identity). Repeated feedback or escalations are not merged, since a second one may be genuine. Workshop clashes are not checked, because the data does not say who attends.
