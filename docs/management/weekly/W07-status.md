# Introduction to Software Engineering

## Weekly Status Report — Week 07

---

## Report Information

| Item                   | Value                           |
| :--------------------- | :------------------------------ |
| **Team**               | T09 - TetraBo                   |
| **Week**               | W07                             |
| **Date of meeting**    | 14/11/2026                      |
| **Current phase / PA** | PA3 - Software Design (Kickoff) |
| **Prepared by**        | Nguyen Hoang My Trang           |
| **Overall status**     | Green (on track)                |

---

### 1 Task Status

| WBS / task                                                                                      | Owner                 | Planned finish | Status | % done |
| :---------------------------------------------------------------------------------------------- | :-------------------- | :------------: | :----: | :----: |
| 1.3.3: Study PA3 guidelines & rubric; draft PA3 task split and task order                       | Nguyen Hoang My Trang |   11/11/2026   |  Done  |  100%  |
| 1.3.3: Organize PA3 kickoff meeting & assign PA3 sections to members                            | Nguyen Hoang My Trang |   14/11/2026   |  Done  |  100%  |
| 2.3.9: Summarize changes to PA2 requirements as the baseline for PA3                            | Doan Hong Phuc        |   14/11/2026   |  Done  |  100%  |
| PA3 prep: Review PA3 screen design requirements against PA2 mockups                             | Doan Hong Phuc        |   14/11/2026   |  Done  |  100%  |
| 1.2.2: Review & merge pending PRs (#35, #38); check repo folders for PA3                        | Nguyen Tien Minh      |   14/11/2026   |  Done  |  100%  |
| PA3 prep: Review PA3 OOD requirements (class & sequence diagrams); propose drawing tool         | Nguyen Tien Minh      |   14/11/2026   |  Done  |  100%  |
| PA3 prep: Review PA3 data design requirements (ERD, table spec) & draft a consistency checklist | Phan Nhat Anh         |   14/11/2026   |  Done  |  100%  |

---

### 2 Plan for Next Week (Week 08 - PA3: Software Design)

| WBS / task                                                                                                      | Owner                 | Planned finish |
| :-------------------------------------------------------------------------------------------------------------- | :-------------------- | :------------: |
| §2.1, §3.1, §3.2: Design Goals & Constraints, Architectural Style, C4 Context (updated from PA1)                | Nguyen Hoang My Trang |   17/11/2026   |
| §3.6: ADRs (≥3: framework, database, authentication, hosting)                                                   | Nguyen Hoang My Trang |   17/11/2026   |
| §3.5: Deployment Diagram                                                                                        | Nguyen Hoang My Trang |   19/11/2026   |
| Member Contribution & AI Usage Log; merge all sections, export PDF, commit to /pa/PA3 & /docs/design/adr        | Nguyen Hoang My Trang |   22/11/2026   |
| §3.3, §3.4: Container Diagram & Component Diagram                                                               | Nguyen Tien Minh      |   18/11/2026   |
| §4.2: Class Diagram                                                                                             | Nguyen Tien Minh      |   19/11/2026   |
| §4.3, §4.4: Class Specifications (6–8 classes) & Sequence Diagrams (3–5 use cases, ≥1 alt)                      | Nguyen Tien Minh      |   21/11/2026   |
| §4.6: Design Principles & Patterns                                                                              | Nguyen Tien Minh      |   21/11/2026   |
| §4.1: Domain Model (derived from PA2)                                                                           | Doan Hong Phuc        |   17/11/2026   |
| §6.1: Screen List & Screen Flow                                                                                 | Doan Hong Phuc        |   19/11/2026   |
| §6.2: Screen Specifications (5–6 screens, based on PA2 mockups)                                                 | Doan Hong Phuc        |   21/11/2026   |
| §7.1, §7.2: Traceability Update & Changes to Requirements since PA2                                             | Doan Hong Phuc        |   22/11/2026   |
| §5.1: ERD                                                                                                       | Phan Nhat Anh         |   19/11/2026   |
| §5.2, §5.3: Table Specification, Normalisation & Indexes                                                        | Phan Nhat Anh         |   21/11/2026   |
| §4.5: State Machine Diagrams                                                                                    | Phan Nhat Anh         |   21/11/2026   |
| §6.3: Accessibility Checklist                                                                                   | Phan Nhat Anh         |   21/11/2026   |
| Cross-review consistency of the whole PA3 document (names, operations, states, constraints, traceability chain) | Phan Nhat Anh         |   22/11/2026   |

---

### 3 Issues and Risks

|  ID  | Description                                                                                                                                                              | Impact | Action                                                                                                                                                        |         Owner         |    Due     |
| :--: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----: | :------------------------------------------------------------------------------------------------------------------------------------------------------------ | :-------------------: | :--------: |
| R-01 | PA3 has about one week and sections depend on each other (ADR → Container/Component → Class → ERD → Screen → Traceability); a late foundation part would delay the rest. | Medium | Follow the agreed task order (foundation first, then parallel work); use one shared glossary (entity, status, component & screen codes) and one drawing tool. | Nguyen Hoang My Trang | 22/11/2026 |

---

### 4 Meeting Minutes

| Member                | Present | Done since last meeting                                                                                        | Next                                                                  | Blockers |
| :-------------------- | :-----: | :------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------- | :------: |
| Nguyen Hoang My Trang |   Yes   | Studied PA3 guidelines & rubric; drafted PA3 task split and task order; ran PA3 kickoff and assigned sections. | §2.1, §3.1–3.2, §3.6 ADRs, §3.5 Deployment; merge & submit PA3.       |   None   |
| Doan Hong Phuc        |   Yes   | Summarized PA2 requirement changes as PA3 baseline; reviewed PA3 screen design part against PA2 mockups.       | §4.1 Domain Model, §6.1–6.2 Screens, §7.1–7.2 Traceability & Changes. |   None   |
| Nguyen Tien Minh      |   Yes   | Reviewed & merged PRs #35, #38; checked repo folders for PA3; reviewed PA3 OOD part.                           | §3.3–3.4, §4.2–4.4, §4.6.                                             |   None   |
| Phan Nhat Anh         |   Yes   | Reviewed PA3 data design part; drafted consistency checklist for cross-review.                                 | §5.1–5.3 Data, §4.5 State Machines, §6.3 Accessibility, cross-review. |   None   |

---

### 5 Metrics

| Metric                          | This week | Total |
| :------------------------------ | :-------: | :---: |
| Tasks completed                 |     7     |  40   |
| Commits                         |     2     |  45   |
| Pull requests merged / reviewed |     2     |   9   |
| Open defects (PA5)              |     0     |   0   |
