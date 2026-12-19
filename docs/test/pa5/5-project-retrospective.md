# 5 Project Retrospective

CampusBorrow · Team T09 TetraBo · [Issue #129](https://github.com/JuliaTrang/T09-CampusBorrow/issues/129) · Written by Trang (Team Lead / PM) from the PA1 plan, the weekly reports, GitHub and the PA5 sections. State on 18/12/2026.

## 5.1 Plan vs. actual

### Schedule

The [PA1 plan](../../../pa/PA1/T09-PA1.pdf) (§4.1 phase gates and §4.4 Gantt chart) gave each PA one phase and planned implementation from 29/11 to 13/12, after the PA4 gate. The table compares those dates with the course deadlines on Moodle, the weekly status reports (W03–W10) and the dates on GitHub.

| Milestone / phase                  | Planned (PA1)       | Course deadline (Moodle) | Actual                                                                                                                                                                                                                                         | Weekly report status |
| ---------------------------------- | ------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| PA1 Initiation & planning          | 21/10               | 21/10                    | Submitted 21/10                                                                                                                                                                                                                                | Green                |
| PA2 Requirements                   | 08/11               | 08/11                    | Submitted 07/11                                                                                                                                                                                                                                | Green                |
| PA3 Design                         | 22/11               | 22/11                    | Submitted by the deadline; last PA3 PRs merged 23/11 and the PDF committed to `pa/PA3` on 29/11                                                                                                                                                | Green (W08, W09)     |
| PA4 Test planning                  | 29/11               | 09/12                    | All sections merged by 08/12 (W10)                                                                                                                                                                                                             | Green (W09, W10)     |
| Implementation (WBS 5)             | 29/11–13/12         | –                        | Scaffold [#2](https://github.com/JuliaTrang/T09-CampusBorrow/pull/2) from 18/10; equipment-loan PRs #132–#136 merged 12/12; fixes #141 and #145 by 16/12; handover and return, room booking and request history in PRs #152–#155, merged 17/12 | Green (W10)          |
| Release candidate                  | 13/12               | –                        | 16/12 (`e685959`, equipment loans); production build `8244735` with #152–#155 on 18/12                                                                                                                                                         | –                    |
| PA5 submission                     | 13/12               | 23/12                    | Submitted 19/12                                                                                                                                                                                                                                | –                    |
| Final presentation and release tag | 18/12, tag `v1.0.0` | –                        | Production build `8244735` deployed on 18/12; the `v1.0.0` tag is not created yet ([§2.1](2.1-source-code-structure.md))                                                                                                                       | –                    |

Every PA was submitted by its course deadline, and every weekly report from W03 to W10 was Green. The PA1 dates differ from the actual ones only where the course moved a deadline: PA4 from 29/11 to 09/12 and PA5 from 13/12 to 23/12. The team followed the new deadlines, so implementation runs from 11/12 to 17/12 which left time for review, retesting and the final report: PA5 was submitted on 19/12, four days before the deadline.

### Effort

PA1 estimated 409.5 person-hours (three-point estimates for 124 work packages), against a capacity of 352–440 hours over 11 weeks. The team tracked actual effort on GitHub rather than in timesheets: each task is an issue on the board, each piece of work is a commit and a pull request, and every weekly report recorded the commits and pull requests of that week.

| Indicator (GitHub, 18/12)               | Value                                                                     |
| --------------------------------------- | ------------------------------------------------------------------------- |
| Non-merge commits on `main`             | 212 (Minh 98, Trang 62, Phuc 24, Nhat Anh 28)                             |
| Pull requests by author                 | 77 in total (Minh 35, Trang 17, Phuc 15, Nhat Anh 10); 69 merged, 1 open  |
| Pull request reviews                    | 51 pull requests reviewed by another member; 11 changes-requested reviews |
| Weekly report metrics (W10, cumulative) | 186 commits, 44 pull requests merged or reviewed                          |
| AI usage log entries (PA1–PA5)          | More than 130 across the four members                                     |

Two points stand out. Documentation took more effort than planned: PA4 alone produced 155 test cases, 15 decision tables and 19 full specifications. Development followed the roles in PA1 §4.5: Minh, the developer, built the scaffold, sign-in, the equipment-loan flow, CI and deployment (#2, #132–#136, #141, #145). Trang, the backup developer, implemented equipment handover and return (#153), room booking API and screens (#152, #155) and request history (#154).

### Scope

PA1 committed to F01–F09 as Must-have features for PA5. The [§2.2 feature review](2.2-feature-status.md) of the production build (`8244735`, 18/12) found:

| Priority | Done | Partial | Not done | Total |
| -------- | ---: | ------: | -------: | ----: |
| Must     |   51 |      16 |        9 |    76 |
| Should   |    1 |       3 |        9 |    13 |
| Could    |    0 |       0 |        4 |     4 |

Delivered: sign-in with role-based access, the equipment catalogue, equipment requests from submission through approval, automatic rejection of competing requests, pickup changes, cancellation and pickup expiry, equipment handover, return and overdue loans (F04), room schedule, booking and approval (F05–F07) and the request history screens (F08), deployed on Vercel and Supabase with CI. On the release candidate of 16/12, before #152–#155, the Must count was 12 Done, 25 Partial and 39 Not done. Not delivered: account administration (five F09 requirements), staff management of resources (three F02 requirements: create and edit, visibility, service status) and borrower self-registration (FR-01-04), the nine Must requirements still Not done.

Quality targets from PA1 were partly met. Every business service and guard reaches at least 80% statement coverage ([§3.4](3.4-unit-tests-coverage.md); the database adapter is tested at integration level), and the HTTPS demo with sample data is live ([§4.1](4.1-deployment-environment.md)). 85 of the 155 planned test cases were executed and passed ([§3.1](3.1-test-execution-summary.md)), but none of the PA4 System or Acceptance test cases has been run; the four automated system tests of §3.5 cover other scenarios. Of the three recorded defects ([§3.3](3.3-defect-list.md)), the stale-decision fix (#145) was retested on production, the catalogue expiry fix (#141) still needs a system retest, and one display defect found while recording the 4.3 video is open.

## 5.2 What went well, what did not, what we would do differently

**What went well**

- **Traceability.** Requirement IDs from PA2 (FR, BR, NFR, UC) were reused in the design, the 155 test cases and the feature review. Anyone could follow a rule from the SRS to a test, and §2.2 could state exactly which requirements are partial.
- **Review culture.** Every section went through a pull request, and reviews caught real errors, such as the contradictory decision-table rule in #101 and the missing production scheduler in #136.
- **The hardest rule works.** The concurrency design in ADR-004 was implemented as planned. An integration test with 20 competing approvals gives exactly one reservation, and the live demo shows it.
- **Automation from the start of coding.** CI (lint, type check, unit and integration tests on PostgreSQL, build) and the documentation format check ran on every PR; deployment followed the scripted manual steps in [§4.1](4.1-deployment-environment.md).
- **Progress was visible.** The board, the pull requests and the weekly reports kept every phase on track, and each member's work can be traced to issues and commits.

**What did not go well**

- **Scope was not re-planned during implementation.** The plan kept all 76 Must requirements for one release. The §2.2 review on 16/12 was the first time we recorded which ones were missing, and the remaining features (#152–#155) arrived on 17/12, close to the deadline.
- **Defects surfaced in the final days.** The expired holds shown as reserved (#141) and the staff queue after a decision conflict (#145) were found while preparing the release candidate, not when the features merged.

**What we would do differently**

- Re-plan scope at every gate. When a phase moves, decide right away which Must requirements belong in the first release, instead of finding out in the final feature review.
- Split the Must features between both developers at the start of implementation (equipment loans for Minh, room booking and handover for Trang), so both streams merge and are tested before the release candidate.
- Run the deployed build against the key scenario after each feature merges, not only before the release.
- Size the test plan by risk, and run the highest-priority cases as soon as each feature merges.

## 5.3 Waterfall reflection: what would change with Scrum

The course PAs follow Waterfall phases, and our plan used each PA as a frozen gate. That helped us keep the documents consistent, but it caused most of the problems above:

- **Late feedback.** Design and requirement choices were checked against running code only in the last weeks. For example, the expiry rule was correct on paper (ADR-005), but the catalogue still showed expired holds as reserved (#141).
- **Coding waited for the PA4 gate.** Implementation was planned after test planning, so any change to PA3 or PA4 moved the start of coding with it.
- **A big scope fixed early.** 93 functional requirements were fixed in PA2, before we knew our real development speed.
- **Progress measured in documents.** Until PA5, progress meant finished document sections; no feature could be shown to a user before December.

With Scrum we would plan two-week sprints, each ending with a deployed increment:

- **Sprint 1:** sign-in and one equipment request from submission to approval, deployed with CI. This is the core of the current demo.
- **Next sprints:** the remaining Must features ranked by value, with room booking early, since it shares the conflict logic.
- **Definition of Done:** each story is merged with tests, deployed, and traced to its FR IDs, so the documents grow with the code.
- **Sprint review:** each increment is shown to a Borrower and a manager, which would have tested NFR-12 long before the end.
- **Velocity:** measured velocity would show early how many of the 76 Must requirements fit, so scope would be cut by priority, not by deadline.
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
