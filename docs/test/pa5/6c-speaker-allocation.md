# 6c Speaker Allocation

CampusBorrow · Team T09 TetraBo · [Issue #125](https://github.com/JuliaTrang/T09-CampusBorrow/issues/125) · WBS 7.1.1

Allocation for the 15-minute talk and up to 10 minutes of Q&A, using the slide numbers and running order of the [6a script](6a-presentation-script.md) (19 slides).

## Speaking time per member

Every member speaks for at least two minutes. Operating the demo does not count.

| Member   | Role           | Slides          | Speaking time | Topic                                                           |
| -------- | -------------- | --------------- | ------------: | --------------------------------------------------------------- |
| Trang    | Team Lead / PM | 1–5, 16, 19     |          3:45 | Problem, position, users, team, plan vs. actual, retro, closing |
| Phuc     | BA / Designer  | 6–9, demo 17–18 |          6:10 | Use case model, key NFRs, feature status; narrates the demo     |
| Minh     | Developer      | 10–12           |          2:30 | Architecture, concurrent approvals, pickup expiry; runs demo    |
| Nhat Anh | Tester / QA    | 13–15           |          2:35 | Test design, results against exit criteria, automation, defect  |
|          |                | **Total**       |     **15:00** |                                                                 |

Minh and Nhat Anh are only about 30 seconds above the minimum. If a rehearsal runs long, cut Trang's or Phuc's lines, not theirs.

## Running order and handovers

Each part ends with a line naming the next speaker, who starts straight away.

| Clock       | Slides | Speaker                      | Hands over with                                                       |
| ----------- | ------ | ---------------------------- | --------------------------------------------------------------------- |
| 00:00–02:40 | 1–5    | Trang                        | “Phuc will show how we checked both against the requirements.”        |
| 02:40–05:15 | 6–9    | Phuc                         | “Minh will explain how the system protects that reservation …”        |
| 05:15–07:45 | 10–12  | Minh                         | “Nhat Anh will show how we tested these boundaries.”                  |
| 07:45–10:20 | 13–15  | Nhat Anh                     | “Trang will share what we'd change in our process.”                   |
| 10:20–11:00 | 16     | Trang                        | “Phuc and Minh will now show the working path.”                       |
| 11:00–14:35 | 17–18  | Phuc narrates, Minh operates | “Trang, back to you.”                                                 |
| 14:35–15:00 | 19     | Trang                        | “Thank you. We're ready for questions.” Q&A starts (see table below). |

## Roles during the demo

| Member   | Task                                                                                                                                                                                                                                         |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Minh     | Runs the three browser profiles (`borrower1`, `borrower2`, `manager1`) on production, following [§6d](6d-key-scenario-demo.md). Checks before the talk that EQ-003 has no active request.                                                    |
| Phuc     | Narrates slides 17–18, reading each line only after the screen has loaded.                                                                                                                                                                   |
| Nhat Anh | Keeps time: signals Phuc at 12:35 (start of slide 18) and 14:00 (cancellation). Has the [6d video](https://github.com/JuliaTrang/T09-CampusBorrow/releases/download/pa5-videos/CampusBorrow-6d-demo.webm) open on a second laptop as backup. |
| Trang    | Switches to the backup video if a step hangs for more than 15 seconds, then returns to slide 19 at 14:35.                                                                                                                                    |

## Q&A allocation (up to 10 minutes)

Trang takes each question, repeats it briefly and names who answers. The lead answers in about one minute; the backup only adds what is missing. For unfinished work, give the status from the report (§2.2 for features, §3.1 for test results) and don't present plans as done.

| Question group                                                          | Lead     | Backup   | Report sections to point to |
| ----------------------------------------------------------------------- | -------- | -------- | --------------------------- |
| Planning, schedule and effort, scope cuts, team roles, contribution     | Trang    | Phuc     | 1, 5                        |
| Waterfall vs. Scrum, retrospective, AI tool use                         | Trang    | Nhat Anh | 5, 7                        |
| Use cases, business rules, acceptance criteria, NFRs, feature status    | Phuc     | Trang    | 2.2, 2.5                    |
| Architecture, transactions and locking, expiry job, technology choices  | Minh     | Phuc     | 2.1, 2.5                    |
| Deployment, CI, static analysis, security of the API                    | Minh     | Nhat Anh | 2.4, 3.6, 4.1, 4.2          |
| Test plan, executed cases, exit criteria, coverage, automation, defects | Nhat Anh | Minh     | 3.1–3.5                     |
| Questions about the live demo                                           | Minh     | Phuc     | 4.3, 6d                     |

## Rehearsal checks

- One full timed rehearsal in English with the final slides and the production demo. Anyone under 2:15 gets lines moved from Trang or Phuc.
- Each speaker advances their own slides; Minh's screen is shared for slides 17–18.
- The numbers on slides 9, 14 and 15 match §2.2, §3.1–§3.3 and §3.4.
- A practice Q&A of five questions, one from each of the first five groups above.
