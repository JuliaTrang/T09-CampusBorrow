# Introduction to Software Engineering

## Weekly Status Report — Week 10

---

## Report Information

| Item                   | Value                                |
| :--------------------- | :----------------------------------- |
| **Team**               | T09 - TetraBo                        |
| **Week**               | W10                                  |
| **Date of meeting**    | 08/12/2026                           |
| **Current phase / PA** | PA4 - Test Plan & Test Cases         |
| **Prepared by**        | Nguyen Hoang My Trang                |
| **Overall status**     | Green (on track)                     |

---

### 1 Task Status

| WBS / task                                                                                                              | Owner                 | Planned finish |   Status    | % done |
| :---------------------------------------------------------------------------------------------------------------------- | :-------------------- | :------------: | :---------: | :----: |
| §2.1 Objectives and Scope (#79) & §2.4 Test Design Techniques (#81) (PR #99)                                            | Phan Nhat Anh         |   30/11/2026   |    Done     |  100%  |
| §2.5 Test Environment and Test Data (#82) (PR #97)                                                                      | Nguyen Hoang My Trang |   30/11/2026   |    Done     |  100%  |
| §2.2 Test Levels (#80) (PR #95, aligned with §2.5 in PR #98)                                                            | Nguyen Tien Minh      |   30/11/2026   |    Done     |  100%  |
| §3.2 Decision Tables — 15 tables, 86 rule columns (#84) (PR #101)                                                       | Doan Hong Phuc        |   02/12/2026   |    Done     |  100%  |
| §3.1 Equivalence Partitions and Boundary Values — 44 EP/BVA IDs (#83) & §2.3 Test Types (#85) (PR #103)                 | Phan Nhat Anh         |   03/12/2026   |    Done     |  100%  |
| §2.6–2.7 Entry/Exit Criteria, Defect Management & `.github/ISSUE_TEMPLATE/defect-report.md` (#87) (PR #105)               | Phan Nhat Anh         |   03/12/2026   |    Done     |  100%  |
| §2.9 Test Risks — 8 PA5 test risks & mitigations (#88) (PR #104)                                                        | Doan Hong Phuc        |   03/12/2026   |    Done     |  100%  |
| §4.1 List of Test Cases — 155 cases covering 76 Must FRs, 12 NFRs, 86 DT rules & 26 BVAs (#86) (PR #100, #108)          | Nguyen Tien Minh      |   04/12/2026   |    Done     |  100%  |
| §2.8 Schedule, Responsibilities and Tools for PA5 (#89) (PR #106)                                                       | Nguyen Hoang My Trang |   04/12/2026   |    Done     |  100%  |
| §4.2 Test Case Specifications — 19 specified test cases (#90) (PR #106)                                                 | Nguyen Hoang My Trang |   05/12/2026   |    Done     |  100%  |
| Close remaining PA3 open points in §4.3–4.4 & sync PA3 draft PR (#96, #102)                                             | Minh & Trang          |   06/12/2026   |    Done     |  100%  |
| §5 Requirements–Test Traceability for 155 test cases & update `fr-matrix.md` (#91) (PR #109)                             | Doan Hong Phuc        |   08/12/2026   |    Done     |  100%  |
| Cross-review all PA4 PRs (#95, #97–#101, #103–#109) and resolve merge conflicts                                         | Minh & Trang          |   07/12/2026   |    Done     |  100%  |
| §1 Member Contribution, §6 AI Usage Log & individual `ai-log-PA4.md` updates (#92) (PR #107, #110)                      | All members           |   07/12/2026   |    Done     |  100%  |
| Assemble `PA4-TestPlan-TestCases.docx`, export PDF, and commit final PA4 package to `/pa/PA4` (#93)                     | Nguyen Hoang My Trang |   08/12/2026   | In progress |  90%   |

---

### 2 Plan for Next Week (Week 11 - PA5: Implementation, Testing & Deployment)

| WBS / task                                                                                             | Owner                 | Planned finish |
| :----------------------------------------------------------------------------------------------------- | :-------------------- | :------------: |
| §2.1 Source Code and Structure                                                                         | Nguyen Tien Minh      |   09/12/2026   |
| §2.2 Feature Status (draft) & §2.4 Static Analysis                                                     | Doan Hong Phuc & Minh |   09/12/2026   |
| §2.5 Deviations from the Design                                                                        | Doan Hong Phuc        |   10/12/2026   |
| §3.4 Unit Tests and Coverage & §3.6 Continuous Integration                                             | Nguyen Tien Minh      |   10/12/2026   |
| Prepare test execution & §2.3 Coding Standards and Code Review (with Minh)                             | Phan Nhat Anh         |   10/12/2026   |
| §3.1 Test Execution Summary & §3.2 Test Case Results                                                   | Phan Nhat Anh         |   11/12/2026   |
| §3.3 Defect List & §3.5 Automated System Tests (≥ 2 use cases × 2 scenarios)                           | Phan Nhat Anh         |   12/12/2026   |
| Fix defects & link PRs; retest & evaluate exit criteria; finalize release candidate                    | Minh, Anh & All       |   13/12/2026   |
| §4.1 Deployment Environment & §4.2 Release and User Guide (with Minh for technical setup)              | Minh & Doan Hong Phuc |   13/12/2026   |
| §6a Presentation script / outline                                                                      | Doan Hong Phuc        |   13/12/2026   |
| §6c Speaker allocation (15-min presentation, ≥ 2 min/member)                                           | Nguyen Hoang My Trang |   14/12/2026   |
| §6b Presentation slides (15–20 slides)                                                                 | Phan Nhat Anh         |   14/12/2026   |
| §4.3 Working Software Video (≤ 10 min, all Must-have features) & §6d Key-scenario demo video           | Trang & Minh          |   14/12/2026   |
| §5 Project Retrospective (plan vs. actual, Waterfall/Scrum, AI reflection)                             | Nguyen Hoang My Trang |   14/12/2026   |

---

### 3 Issues and Risks

|  ID  | Description                                                                                                                                      | Impact | Action                                                                                                                               |         Owner         |    Due     |
| :--: | :----------------------------------------------------------------------------------------------------------------------------------------------- | :----: | :----------------------------------------------------------------------------------------------------------------------------------- | :-------------------: | :--------: |
| R-02 | Closed — all PA4 sections (#79–#92) were merged via reviewed PRs and cross-checked across §3.1, §3.2, §4.1, §4.2, and §5 (`155` test cases).     |   —    | —                                                                                                                                    | Nguyen Hoang My Trang |     —      |
| I-02 | Minor merge conflicts in `docs/test/README.md` and `4.1-test-case-list.md` during parallel PR merges (#100, #103, #109) due to shared index edits. |  Low   | Coordinated merge order (#100 before #103), restored `4.1` on #103 (`a29679f`), and verified all 155 TCs across §4.1, §5 & `fr-matrix.md`. |   Minh & Nhat Anh     | 07/12/2026 |

---

### 4 Meeting Minutes

| Member                | Present | Done since last meeting                                                                                                                                                          | Next                                                   | Blockers |
| :-------------------- | :-----: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------- | :------: |
| Nguyen Hoang My Trang |   Yes   | Completed §2.5 (#97), §2.8 & §4.2 19 specs (#106), §1 & §6 (#107), and PA3 draft PR (#96); reviewed PRs #100, #103–#105; assembling `PA4-TestPlan-TestCases.docx` on `trang/pa4-draft`. | Export PA4 PDF, submit PA4 (#93), and prepare PA5 kickoff. |   None   |
| Doan Hong Phuc        |   Yes   | Completed §3.2 Decision Tables (15 tables / 86 rules, PR #101), §2.9 Test Risks (#104), and §5 Requirements–Test Traceability for 155 TCs + `fr-matrix.md` (#109).               | Prepare for PA5 implementation & UI/acceptance checks. |   None   |
| Nguyen Tien Minh      |   Yes   | Completed §2.2 (#95, #98), §4.1 List of Test Cases (155 TCs with DT/BVA/SM refs, PR #100, #108), PA3 §4.3–4.4 close (#102), and AI log row 10 (#110); reviewed PRs #97, #99, #101, #104, #107, #109. | Set up CI (`ci.yml`) and start PA5 implementation.     |   None   |
| Phan Nhat Anh         |   Yes   | Completed §2.1 & §2.4 (#99), §2.3 & §3.1 44 EP/BVA IDs (#103), and §2.6–2.7 + defect report template (#105); resolved #103 sync with `main` (`a29679f`).                         | Prepare PA5 E2E suite & staging test execution.        |   None   |

---

### 5 Metrics

| Metric                          | This week | Total |
| :------------------------------ | :-------: | :---: |
| Tasks completed                 |    14     |  80   |
| Commits                         |    60     |  186  |
| Pull requests merged / reviewed |    16     |  44   |
| Open defects (PA5)              |     0     |   0   |
