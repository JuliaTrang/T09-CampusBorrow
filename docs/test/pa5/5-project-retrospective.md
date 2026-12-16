# 5 Project Retrospective

CampusBorrow · Team T09 TetraBo · [Issue #129](https://github.com/JuliaTrang/T09-CampusBorrow/issues/129) · Written by Trang (Team Lead / PM) from the PA1 plan, the weekly reports, GitHub and the PA5 sections. State on 16/12/2026.

## 5.1 Plan vs. actual

### Schedule

The [PA1 plan](../../../pa/PA1/T09-PA1.pdf) (§4.1 phase gates and §4.4 Gantt chart) gave each PA one phase and planned implementation from 29/11 to 13/12, after the PA4 gate. Actual dates are when the final report reached `pa/PAx` or, for code, when the pull requests were opened and merged.

| Milestone / phase         | Planned (PA1)                 | Actual                                                                                                                                                                  | Variance                                                     |
| ------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| PA1 Initiation & planning | 21/10                         | 21/10                                                                                                                                                                   | On time                                                      |
| PA2 Requirements          | 08/11                         | 07/11                                                                                                                                                                   | On time                                                      |
| PA3 Design                | 22/11                         | Late PA3 PRs merged until 23/11; final PDF committed 29/11 (weekly report W09)                                                                                          | About 1 week late                                            |
| PA4 Test planning         | 29/11                         | All sections merged 08/12; final report assembled after that (weekly report W10)                                                                                        | About 9 days late                                            |
| Implementation (WBS 5)    | 29/11–13/12 (2 weeks)         | Scaffold [#2](https://github.com/JuliaTrang/T09-CampusBorrow/pull/2) open from 18/10; feature PRs #132–#136 opened 11/12 and merged 12/12; fixes #141, #145 until 16/12 | Started about 12 days late                                   |
| Release candidate         | 13/12                         | 16/12 (`e685959`, after the staff queue fix)                                                                                                                            | 3 days late                                                  |
| PA5 submission            | 13/12 (course deadline 23/12) | 16/12                                                                                                                                                                   | 3 days after the PA1 date, 7 days before the course deadline |

The slips added up. PA3 and PA4 each ran into the next phase, and because each PA was a gate, coding only started once PA4 was done. The two weeks planned for implementation shrank to about five days. The team still submitted PA5 on 16/12, a week before the course deadline of 23/12, by keeping the scope to what was working and reporting the rest as partial or not done.

### Effort

PA1 estimated 409.5 person-hours (three-point estimates for 124 work packages), against a capacity of 352–440 hours over 11 weeks. The team did not record actual hours per task, so actual effort cannot be compared with the estimate in hours. This is a gap in our tracking, not a sign that the estimate was met. The records we do have:

| Indicator (on `main`, 16/12)   | Value                                                                    |
| ------------------------------ | ------------------------------------------------------------------------ |
| Non-merge commits              | 176 (Minh 96, Trang 40, Phuc 24, Nhat Anh 16)                            |
| Pull requests                  | 67 (59 merged); 41 received a formal review, 5 changes-requested reviews |
| AI usage log entries (PA1–PA5) | More than 130 across the four members                                    |

Two points stand out. Documentation took more effort than planned: PA4 alone produced 155 test cases, 15 decision tables and 19 full specifications. Implementation effort fell on one person: Minh wrote all feature code, although PA1 §4.5 named Trang as second developer and Phuc and Nhat Anh as development backups.

### Scope

PA1 committed to F01–F09 as Must-have features for PA5. The [§2.2 feature review](2.2-feature-status.md) of the deployed build (`e685959`) found:

| Priority | Done | Partial | Not done | Total |
| -------- | ---: | ------: | -------: | ----: |
| Must     |   12 |      25 |       39 |    76 |
| Should   |    0 |       1 |       12 |    13 |
| Could    |    0 |       0 |        4 |     4 |

Delivered: sign-in with role-based access, the equipment catalogue, equipment requests from submission through approval, automatic rejection of competing requests, pickup changes, cancellation and pickup expiry, deployed on Vercel and Supabase with CI. Not delivered: room booking (F05–F07, WBS 5.3), physical handover and return, account administration and the history viewer.

Quality targets from PA1 were partly met. Every API service reaches at least 80% statement coverage ([§3.4](3.4-unit-tests-coverage.md)), and the HTTPS demo with sample data is live ([§4.1](4.1-deployment-environment.md)). Only 36 of the 155 planned test cases were executed ([§3.1](3.1-test-execution-summary.md)), and the two defects found late (#141, #145) still need a recorded retest.

## 5.2 What went well, what did not, what we would do differently

**What went well**

- **Traceability.** Requirement IDs from PA2 (FR, BR, NFR, UC) were reused in the design, the 155 test cases and the feature review. Anyone could follow a rule from the SRS to a test, and §2.2 could state exactly which requirements are partial.
- **Review culture.** Every section went through a pull request, and reviews caught real errors, such as the contradictory decision-table rule in #101 and the missing production scheduler in #136.
- **The hardest rule works.** The concurrency design in ADR-004 was implemented as planned. An integration test with 20 competing approvals gives exactly one reservation, and the live demo shows it.
- **Automation from the start of coding.** CI (lint, type check, unit and integration tests on PostgreSQL, build) and the documentation format check ran on every PR, and deployment was automated.

**What did not go well**

- **Coding started too late.** The scaffold PR stayed open for eight weeks, and the first PR with feature code was opened on 11/12. Defects in the read views (#141) and in the staff queue after a conflict (#145) were found in the last three days.
- **Planned scope did not match the time left.** The plan kept all 76 Must requirements while the implementation window shrank. We did not formally cut scope until the §2.2 review recorded it.
- **Test planning was much larger than test execution.** We specified 155 cases but executed 36. No System or Acceptance case was run, so usability (NFR-12) is still untested with users.
- **Work was concentrated on one developer.** The backup roles in PA1 were not used for coding, so room booking (WBS 5.3) was never started.
- **No time tracking.** Weekly reports counted tasks, commits and PRs but not hours, so the effort estimate could not be checked.

**What we would do differently**

- Build one thin end-to-end slice (sign-in, one equipment request, one approval, deployed) during PA2–PA3, and grow it with each PA.
- Re-plan scope at every gate. When a phase slips, decide right away which Must requirements move out, instead of discovering it in the final feature review.
- Assign each Must feature to a developer pair from the start (for example, room booking to Trang and Phuc) and track it on the board like the document sections.
- Log hours per task on the board each week so effort can be compared with the PA1 estimate.
- Size the test plan by risk, and run the highest-priority cases as soon as each feature merges.

## 5.3 Waterfall reflection: what would change with Scrum

The course PAs follow Waterfall phases, and our plan used each PA as a frozen gate. That helped us keep the documents consistent, but it caused most of the problems above:

- **Late feedback.** Design and requirement choices were checked against running code only in the last week. For example, the expiry rule was correct on paper (ADR-005), but the catalogue still showed expired holds as reserved (#141).
- **Slips pushed implementation into the last phase.** A delay in PA3 or PA4 reduced the coding time directly, because coding had to wait for the PA4 gate.
- **A big scope fixed early.** 93 functional requirements were fixed in PA2, before we knew our real development speed.
- **Documents counted as progress.** The weekly reports stayed "Green" because document tasks were on track, while no feature was usable yet.

With Scrum we would plan two-week sprints, each ending with a deployed increment:

- **Sprint 1:** sign-in and one equipment request from submission to approval, deployed with CI. This is the core of the current demo.
- **Next sprints:** the remaining Must features ranked by value, with room booking early, since it shares the conflict logic.
- **Definition of Done:** each story is merged with tests, deployed, and traced to its FR IDs, so the documents grow with the code.
- **Sprint review:** each increment is shown to a Borrower and a manager, which would have tested NFR-12 long before the end.
- **Velocity:** measured velocity would show early that 76 Must requirements did not fit, so scope would be cut by priority, not by deadline.
- **Retrospective every sprint:** the lessons in this section would have come in week 4, not week 11.

## 5.4 AI tools: how they helped and hurt

All four members used AI tools (mainly Claude Code, OpenAI Codex and ChatGPT) and recorded each significant use in `docs/ai-usage/<Name>/`.

**How AI helped**

- **Consistency checks.** AI compared drafts with the PA2 SRS, the ADRs and the code, and found wrong requirement citations, outdated test counts and contradictions between sections before review.
- **Drafting structured content.** Test cases, decision tables, issue bodies and status reports were drafted faster, so members spent their time checking them.
- **Code and tests.** Implementation used AI for code and unit tests. These were run through lint, type checks, the test suites and CI before merging.

**How AI hurt**

- **Invented or wrong rules.** AI added a sign-in lockout rule that no requirement asked for, and a first session design that revoked all sessions at logout, against BR-10 and FR-01-02. Both were caught only by checking against the SRS.
- **Wrong statements in reviews and comments.** One review point and one progress comment generated with AI were wrong and had to be removed or rewritten.
- **More output than we could check.** Because drafting became cheap, our documents grew faster than the working software. The 155 test cases are an example: they were easy to write, but we did not have the time or the features to execute them.

**What we learned**

- Every AI output must be checked against a named source (an FR, BR or ADR ID, a test run or a commit), and the member who owns the section stays responsible for it.
- AI is most useful for checking work against sources, and less useful for adding scope.
- Recording each use in the log as we go makes the checking steps visible, and the log also helps us review how the work was actually done.
