# 5 Project Retrospective

CampusBorrow · Team T09 TetraBo · [Issue #129](https://github.com/JuliaTrang/T09-CampusBorrow/issues/129) · Written by Trang (Team Lead / PM) from the PA1 plan, the weekly reports, GitHub and the PA5 sections. State on 18/12/2026.

## 5.1 Plan vs. actual

### Schedule

The [PA1 plan](../../../pa/PA1/T09-PA1.pdf) (§4.1 phase gates, §4.4 Gantt chart) gave each PA one phase and put implementation from 29/11 to 13/12, after the PA4 gate. Actual dates come from Moodle, the weekly reports (W03–W10) and GitHub.

| Milestone / phase                  | Planned (PA1)       | Course deadline (Moodle) | Actual                                                                                                                                                                     | Weekly report status |
| ---------------------------------- | ------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| PA1 Initiation & planning          | 21/10               | 21/10                    | Submitted 21/10                                                                                                                                                            | Green                |
| PA2 Requirements                   | 08/11               | 08/11                    | Submitted 07/11                                                                                                                                                            | Green                |
| PA3 Design                         | 22/11               | 22/11                    | Submitted by the deadline; last PRs merged 23/11, PDF committed to `pa/PA3` on 29/11                                                                                       | Green (W08, W09)     |
| PA4 Test planning                  | 29/11               | 09/12                    | All sections merged by 08/12 (W10)                                                                                                                                         | Green (W09, W10)     |
| Implementation (WBS 5)             | 29/11–13/12         | –                        | Scaffold [#2](https://github.com/JuliaTrang/T09-CampusBorrow/pull/2) from 18/10; equipment loans #132–#136 merged 12/12; fixes #141, #145 by 16/12; #152–#155 merged 17/12 | Green (W10)          |
| Release candidate                  | 13/12               | –                        | 16/12 (`e685959`, equipment loans); production build `8244735` with #152–#155 on 18/12                                                                                     | –                    |
| PA5 submission                     | 13/12               | 23/12                    | Submitted 20/12                                                                                                                                                            | –                    |
| Final presentation and release tag | 18/12, tag `v1.0.0` | –                        | `8244735` deployed 18/12; tag `v1.0.0` created on 19/12 ([§4.2](4.2-release-and-user-guide.md))                                                                            | –                    |

Every PA met its course deadline and every weekly report was Green. Our dates only moved when the course moved a deadline (PA4 to 09/12, PA5 to 23/12). Most of the implementation ran from 11/12 to 17/12, and PA5 went in on 20/12, three days early. Looking back, Green only meant the documents were on time. On 16/12 most Must requirements were still not working (see Scope).

### Effort

PA1 estimated 409.5 person-hours (three-point estimates for 124 work packages) against a capacity of 352–440 hours over 11 weeks. We did not keep timesheets, so the table uses GitHub: one issue per task, and commits and PRs for the work, which the weekly reports also counted.

| Indicator (GitHub, 18/12)               | Value                                                                     |
| --------------------------------------- | ------------------------------------------------------------------------- |
| Non-merge commits on `main`             | 212 (Minh 98, Trang 62, Phuc 24, Nhat Anh 28)                             |
| Pull requests by author                 | 80 in total (Minh 36, Trang 19, Phuc 15, Nhat Anh 10); 73 merged, 1 open  |
| Pull request reviews                    | 51 pull requests reviewed by another member; 11 changes-requested reviews |
| Weekly report metrics (W10, cumulative) | 186 commits, 44 pull requests merged or reviewed                          |
| AI usage log entries (PA1–PA5)          | More than 130 across the four members                                     |

Documents took more effort than planned: PA4 alone has 155 test cases, 15 decision tables and 19 full specifications. Coding followed the PA1 §4.5 roles. Minh (developer) built the scaffold, sign-in, the equipment-loan flow, CI and deployment (#2, #132–#136, #141, #145). Trang (backup developer) built handover and return (#153), room booking (#152, #155) and request history (#154).

### Scope

PA1 committed to F01–F09 as Must-have features for PA5. The [§2.2 feature review](2.2-feature-status.md) of the production build (`8244735`, 18/12):

| Priority | Done | Partial | Not done | Total |
| -------- | ---: | ------: | -------: | ----: |
| Must     |   51 |      16 |        9 |    76 |
| Should   |    1 |       3 |        9 |    13 |
| Could    |    0 |       0 |        4 |     4 |

Delivered: sign-in with role-based access, the equipment catalogue, equipment requests from submission to approval (with automatic rejection of competing requests, pickup changes, cancellation and pickup expiry), handover, return and overdue loans (F04), rooms (F05–F07) and request history (F08), deployed on Vercel and Supabase with CI. On the 16/12 release candidate, before #152–#155, Must stood at only 12 Done, 25 Partial and 39 Not done. The nine Must requirements still Not done are account administration (five F09 requirements), staff management of resources (three F02: create and edit, visibility, service status) and borrower self-registration (FR-01-04).

Quality targets were partly met. Every business service and guard has at least 80% statement coverage ([§3.4](3.4-unit-tests-coverage.md); the database adapter is covered by integration tests), and the HTTPS demo with sample data is live ([§4.1](4.1-deployment-environment.md)). But only 85 of the 155 planned test cases were executed and passed ([§3.1](3.1-test-execution-summary.md)), and no PA4 System or Acceptance case has been run; the §3.5 system tests (four API tests re-running TC-40, TC-43, TC-47 and TC-52, and four Playwright browser tests on production) do not close any of those cases. Of the three defects ([§3.3](3.3-defect-list.md)), #145 was retested on production, #141 still needs a system retest, and the display defect found while recording the 4.3 video (DEF-003) is fixed on `main` (#160) and waits for a production retest.

## 5.2 What went well, what did not, what we would do differently

### What went well

- Traceability. The PA2 IDs (FR, BR, NFR, UC) were reused in the design, the 155 test cases and the feature review, so §2.2 can say exactly which requirements are partial.
- Reviews caught real mistakes, such as a contradictory decision-table rule in #101 and the missing production scheduler in #136.
- The hardest rule works. The ADR-004 concurrency design was built as planned: 20 competing approvals in an integration test give exactly one reservation, and the live demo shows it.
- CI ran on every PR from the start of coding (lint, type check, unit and integration tests on PostgreSQL, build, docs format check). Deployment followed the scripted steps in [§4.1](4.1-deployment-environment.md).
- Each member's work can be traced to issues, PRs and the weekly reports.

### What did not go well

- We never re-planned scope during implementation. The plan kept all 76 Must requirements for one release. We first wrote down what was missing in the §2.2 review on 16/12, and #152–#155 arrived the next day.
- Defects showed up at the end. #141 (expired holds shown as reserved) and #145 (staff queue after a decision conflict) were found while preparing the release candidate, not when the features were merged.

### What we would do differently

- Re-plan scope at every gate: when a deadline moves, decide right away which Must requirements go into the first release.
- Split the Must features between both developers when coding starts (equipment loans for Minh, rooms and handover for Trang), so both are merged and tested before the release candidate.
- Run the key scenario on the deployed build after every feature merge.
- Size the test plan by risk and run the top cases as soon as each feature is merged.

## 5.3 Waterfall reflection: what would change with Scrum

The course PAs follow Waterfall phases, and we treated each PA as a frozen gate. That kept the documents consistent but caused most of the problems above:

- Late feedback. The expiry rule was right on paper (ADR-005), but the catalogue still showed expired holds as reserved (#141). We only saw it once the code ran.
- Coding waited for the PA4 gate, so any change to PA3 or PA4 pushed it back.
- 93 functional requirements were fixed in PA2, before we knew how fast we could build.
- Progress meant finished document sections. No user saw a working feature before December.

With Scrum we would run two-week sprints, each ending with a deployed increment:

- Sprint 1: sign-in and one equipment request from submission to approval, deployed with CI (the core of the current demo).
- Later sprints: the other Must features by value, with room booking early because it reuses the conflict logic.
- Definition of Done: merged with tests, deployed and traced to FR IDs, so the documents grow with the code.
- Sprint review with a Borrower and a manager, which would have tested NFR-12 long before the end.
- Velocity would show early how many of the 76 Must requirements fit, so we would cut by priority, not by deadline.
- A retrospective every sprint: we would have learned these lessons in week 4, not week 11.

## 5.4 AI tools: how they helped and hurt

All four of us used AI tools (mainly Claude Code, OpenAI Codex and ChatGPT) and logged each significant use in `docs/ai-usage/<Name>/`.

### How AI helped

- It compared drafts with the PA2 SRS, the ADRs and the code, and found wrong requirement citations, outdated test counts and contradictions between sections before review.
- It drafted test cases, decision tables, issue bodies and status reports quickly, so we spent our time checking them.
- It wrote code and unit tests, which still had to pass lint, type checks, the test suites and CI before merging.

### How AI hurt

- It invented rules: a sign-in lockout that no requirement asked for, and a first session design that revoked all sessions at logout, against BR-10 and FR-01-02. We caught both only by checking the SRS.
- One review point and one progress comment written with AI were wrong and had to be removed or rewritten.
- Drafting became cheap, so the documents grew faster than the software. The 155 test cases were easy to write, but we had neither the time nor the features to run them.

### What we learned

- Check every AI output against a named source (an FR, BR or ADR ID, a test run or a commit). The section owner is responsible for it, not the tool.
- AI was most useful for checking work against sources and least useful when it added scope.
- Logging each use as we went made our checks visible and later showed how the work was really done.
