# 6c Speaker Allocation

CampusBorrow · Team T09 TetraBo · [Issue #125](https://github.com/JuliaTrang/T09-CampusBorrow/issues/125) · WBS 7.1.1

Allocation for the 15-minute presentation and up to 10 minutes of Q&A. It follows the running order and slide numbers in the [6a script](6a-presentation-script.md) (17 slides). When the final [6b slides](https://github.com/JuliaTrang/T09-CampusBorrow/issues/126) are merged, the slide numbers here are checked against them; the speakers and times stay the same unless a rehearsal shows a member below two minutes.

## Speaking time per member

Every member must speak for at least two minutes. Operating the demo does not count as speaking time.

| Member   | Role             | Slides          | Speaking time | Topic                                                          |
| -------- | ---------------- | --------------- | ------------: | -------------------------------------------------------------- |
| Trang    | Team Lead / PM   | 1–4, 14, 17     |          3:50 | Problem, users, team, plan vs. actual, retrospective, closing  |
| Phuc     | Business Analyst | 5–7, demo 15–16 |          6:05 | Use cases, key NFRs, feature status; narrates the demo         |
| Minh     | Developer        | 8–10            |          2:30 | Architecture, concurrent approvals, pickup expiry; runs demo   |
| Nhat Anh | Tester / QA      | 11–13           |          2:35 | Test design, results against exit criteria, automation, defect |
|          |                  | **Total**       |     **15:00** |                                                                |

Minh and Nhat Anh have about 30 seconds above the minimum. If a rehearsal runs long, shorten Trang's or Phuc's lines, never theirs.

## Running order and handovers

The last sentence of each part names the next speaker. The next speaker starts on that cue without a pause.

| Clock       | Slides | Speaker                      | Hands over with                                                       |
| ----------- | ------ | ---------------------------- | --------------------------------------------------------------------- |
| 00:00–02:25 | 1–4    | Trang                        | “Phuc will show how we checked both against the requirements.”        |
| 02:25–04:55 | 5–7    | Phuc                         | “Minh will explain how the system protects that reservation …”        |
| 04:55–07:25 | 8–10   | Minh                         | “Nhat Anh will show how we tested these boundaries.”                  |
| 07:25–10:00 | 11–13  | Nhat Anh                     | “Trang will share what we'd change in our process.”                   |
| 10:00–11:00 | 14     | Trang                        | “Phuc and Minh will now show the working path.”                       |
| 11:00–14:35 | 15–16  | Phuc narrates, Minh operates | “Trang, back to you.”                                                 |
| 14:35–15:00 | 17     | Trang                        | “Thank you. We're ready for questions.” Q&A starts (see table below). |

## Roles during the demo

| Member   | Task                                                                                                                                                                                                                                            |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Minh     | Runs the three browser profiles (`borrower1`, `borrower2`, `manager1`) on the production site, following [§6d](6d-key-scenario-demo.md). Checks before the talk that EQ-003 has no active request.                                              |
| Phuc     | Narrates slides 15–16 and waits for each screen to load before reading its line.                                                                                                                                                                |
| Nhat Anh | Keeps time: signals Phuc at 12:35 (start of slide 16) and at 14:00 (cancellation). Has the [6d video](https://github.com/JuliaTrang/T09-CampusBorrow/releases/download/pa5-videos/CampusBorrow-6d-demo.webm) open on a second laptop as backup. |
| Trang    | Calls the switch to the backup video if a step hangs for more than 15 seconds, then returns to slide 17 at 14:35.                                                                                                                               |

## Q&A allocation (up to 10 minutes)

Trang takes each question, repeats it briefly and names who answers. The lead answers in about one minute; the backup adds only what is missing. For anything not done yet, answer with the status in the report (§2.2 for features, §3.1 for test results) instead of describing planned work as finished.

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

- Run one full timed rehearsal in English with the final slides and the production demo. Record each member's time; any member under 2:15 gets lines moved from Trang or Phuc.
- Each speaker advances their own slides; Minh's screen is shared from slide 15 to slide 16.
- Check that the numbers spoken on slides 7, 12 and 13 match the merged §2.2, §3.1–§3.3 and §3.4.
- Run a practice Q&A of five questions, one from each of the first five groups above.
