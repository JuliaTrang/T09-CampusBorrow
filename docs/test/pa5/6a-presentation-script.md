# 6a Presentation Script

CampusBorrow · Team T09 TetraBo · [Issue #123](https://github.com/JuliaTrang/T09-CampusBorrow/issues/123) · WBS 7.1.1

15 minutes, 19 slides, then up to 10 minutes of questions ([6b slides](https://github.com/JuliaTrang/T09-CampusBorrow/issues/126), [6c speakers](https://github.com/JuliaTrang/T09-CampusBorrow/issues/125)). Each member speaks at least two minutes before the demo. Quoted lines are spoken; the rest are cues.

| Clock       | Slides | Speaker                      | Focus                                           |
| ----------- | ------ | ---------------------------- | ----------------------------------------------- |
| 00:00–02:40 | 1–5    | Trang                        | Problem, position, users, team, plan and risks  |
| 02:40–05:15 | 6–9    | Phuc                         | Use cases, quality targets and delivered scope  |
| 05:15–07:45 | 10–12  | Minh                         | Architecture, concurrent approvals and expiry   |
| 07:45–10:20 | 13–15  | Nhat Anh                     | Test strategy, results, automation and a defect |
| 10:20–11:00 | 16     | Trang                        | Retrospective and AI use                        |
| 11:00–14:35 | 17–18  | Phuc narrates, Minh operates | Two requests, one reservation, cancellation     |
| 14:35–15:00 | 19     | Trang                        | Outcome and next priority                       |

## Problem and project management

### 1. Who gets the laptop? · 00:00–00:30 · Trang

Show the Dell laptop, EQ-003, between two requests for tomorrow morning. Keep the outcome hidden.

> Good morning, we're Team T09. Two student clubs want the same laptop tomorrow at nine. One sends a message. The other fills out a form. Two staff members check the same spreadsheet, see a free laptop and both say yes. So who has the reservation, and what does the other club see?

### 2. CampusBorrow and its users · 00:30–00:55 · Trang

Show a Borrower, a Resource Manager and an Admin around one shared catalog.

> CampusBorrow has three roles around one shared catalog. Borrowers submit requests and track only their own. Resource Managers decide for the whole unit. Admins have the same operational access, and in our design they also manage accounts. Today we follow the laptop from request to release.

### 3. Where CampusBorrow fits · 00:55–01:30 · Trang

Show the product position statement, the market and the stakeholders from the [PA1 plan](../../../pa/PA1/T09-PA1.pdf) (§2.1 – §2.3). These lines are also the slide's speaker notes.

> CampusBorrow is for students, club representatives and the staff who look after shared equipment and classrooms in one university unit. Today those requests arrive through separate forms, messages and spreadsheets, so availability is hard to see and approvals can conflict. Our position is one three-role web app that checks availability at approval and keeps the history. The unit is simulated, so the workflow is a stated assumption rather than survey data.

### 4. How we organized the project · 01:30–02:05 · Trang

Show four names and one artifact for each. Time and effort estimates come from the [PA1 plan](../../../pa/PA1/T09-PA1.pdf).

> We budgeted 409.5 person-hours over eleven weeks. I coordinated milestones and reviews. Phuc traced requirements through the screens and the test plan. Minh led development and deployment. Nhat Anh coordinated testing. We kept the same requirement IDs in every document, so a reviewer can follow a rule all the way to a test.

### 5. Where the plan slipped · 02:05–02:40 · Trang

Show the 13 December release-candidate target, the [15 December expiry fix](https://github.com/JuliaTrang/T09-CampusBorrow/pull/141) and the remaining work. Label the hours on slide 4 as an estimate.

> We planned the release candidate for December thirteenth. On the fifteenth we were still merging a fix: equipment looked reserved after its pickup deadline. Room booking and handover only merged on the seventeenth, four days late.
>
> So we had two risks: a wrong reservation, and a report that promises more than we can show. Phuc will show how we checked both against the requirements.

## Requirements and delivered scope

### 6. Use case model · 02:40–03:10 · Phuc

Show the 22 use cases from [PA2 v2 §6](../../design/traceability/sources/PA2-v2-requirements.pdf) in five areas, with the actor key. These lines are also the slide's speaker notes.

> Our PA2 use case model has 22 use cases in five areas: accounts, catalog, equipment loans, room booking, and history with corrections. Borrowers submit and cancel their own requests, while Resource Managers and Admins decide, hand over and receive items. Only a Resource Manager can change a pickup appointment, and the prospective Borrower appears only in self-registration. All 22 are Must priority.

### 7. From a request to a reservation · 03:10–03:50 · Phuc

Highlight the five steps in order (UC-10, UC-11, UC-15), then the three guardrails.

> A Borrower picks one item, gives a purpose and proposes pickup and return times. The request starts as Pending. Other Borrowers can still ask for that item, but the same Borrower cannot send a second active request.
>
> A Resource Manager or an Admin approves one request. That reserves the item and rejects the competing requests. Only a Resource Manager can change the confirmed pickup, and the Borrower can still cancel before collection.

### 8. Three requirements we can check · 03:50–04:30 · Phuc

Show the targets from [PA2 v2 §5.2](../../design/traceability/sources/PA2-v2-requirements.pdf), labelled NFR-03 (access), NFR-09 (concurrency) and NFR-12 (usability).

> First, a Borrower sees only their own requests, and the server checks this even when someone calls the API directly.
>
> Second, if twenty approvals compete for one item, at most one succeeds. The same goes for overlapping room approvals.
>
> Third, at least four out of five first-time Borrowers should submit a valid request within three minutes without help. That one needs real users, not an API test.

### 9. What is ready to show? · 04:30–05:15 · Phuc

Show the [§2.2 review](2.2-feature-status.md) of `8244735`, the production build. Label the counts **Must requirements** and show the staff queue beside them.

> We reviewed ninety-three functional requirements. Of the seventy-six Must requirements, fifty-one are done, sixteen are partial and nine are not available yet: account administration, borrower self-registration and staff management of resources.
>
> Take two managers on the same Pending request. One approves it, the other tries to reject it. The server keeps the first decision, the second manager sees “Not rejected” and the queue refreshes.
>
> The live demo follows the equipment workflow up to cancellation; the report video also shows rooms, handover and returns. Minh will explain how the system protects that reservation when requests arrive together.

## Design and implementation

### 10. Where the decision happens · 05:15–06:00 · Minh

Trace one approval through the [PA3 container diagram](../../design/diagrams/C4-L2_container.drawio.png). Mark the deployed services from [§4.1](4.1-deployment-environment.md).

> The browser runs our React client. Vercel serves the web app and the NestJS API. Prisma connects the API to PostgreSQL on Supabase.
>
> When a manager clicks Approve, the API checks the session and the current role. The controller passes the request to the equipment service. The service checks the item, saves the decision and writes a history event in one database transaction. If one step fails, none of it is saved.

### 11. Two managers click Approve · 06:00–06:55 · Minh

Show two approval attempts reaching the same resource row. Animate the second one waiting, then show the committed states. Source: [ADR-004](../../design/adr/ADR-004-database-concurrency-control.md).

> Say two managers have different requests open for our laptop. Both screens show Pending. The first transaction locks the laptop's row in the database. The second one waits for the same row, even though it is a different request.
>
> The first transaction checks availability again, reserves the laptop and rejects the competing requests. When the second one continues, it reads the updated request and returns a conflict. A unique index also allows only one active reservation or loan per item. We test this by starting several approvals at once.

### 12. When does the hold end? · 06:55–07:45 · Minh

Show pickup at 09:00, return at 18:00 the same day, and pickup plus 24 hours at 09:00 the next day. Circle the earlier cutoff. Source: [ADR-005](../../design/adr/ADR-005-time-and-pickup-expiry.md).

> Pickup is at nine tomorrow morning. The normal twenty-four-hour window ends at nine the next morning. But the laptop is due back at six tomorrow evening, and the earlier time wins. At six, an uncollected reservation expires.
>
> The server checks the deadline whenever someone acts on the reservation. A scheduled job also sweeps expired records every minute. The catalog has to show the right availability even before that job runs. Nhat Anh will show how we tested these boundaries.

## Testing and evidence

### 13. How we chose the tests · 07:45–08:30 · Nhat Anh

Show the confirmed pickup boundary (TC-49), the expiry cutoff (TC-69) and one Pending to Approved transition from [PA4 §4.1](../4.1-test-case-list.md). Times in UTC+7.

> We linked the requirements to a plan of one hundred and fifty-five test cases. Decision tables combine conditions like role, request state and item availability. State diagrams show which transitions are legal.
>
> At time boundaries, a small change in the input can flip the result. A confirmed pickup just before the return deadline can be valid. At the deadline it must fail. We also test a Borrower cancelling exactly at expiry. The system records one automatic expiry event.

### 14. What the test run tells us · 08:30–09:25 · Nhat Anh

Show the [QA summary](3.1-test-execution-summary.md) for `8244735`: 155 planned, 85 passed (83 Must, 2 Should), 0 failed, 0 blocked, 70 unexecuted (the [case list](3.2-test-case-results.md) counts TC-01 and TC-54 there, as their evidence is partial). [Defects](3.3-defect-list.md): all three fixed; DEF-002 retested on production, DEF-001 awaiting a system retest, DEF-003 awaiting the production redeploy.

> We planned one hundred and fifty-five cases and ran eighty-five. All eighty-five passed. Seventy are not run yet, including every PA4 system and acceptance case.
>
> Our exit criteria say we must run every Must-have case and pass at least ninety percent. We ran eighty-three of the hundred and thirty-four Must-have cases, so we don't meet that yet. We recorded three defects. All three are fixed. One is retested on production, and two still need a retest.

### 15. Automation and a defect we found · 09:25–10:20 · Nhat Anh

Show `8244735` and its [CI run](https://github.com/JuliaTrang/T09-CampusBorrow/actions/runs/50277886713). Keep the 423 automated checks apart from the PA4 cases: 252 API unit, 80 web and 91 integration tests ([§3.4](3.4-unit-tests-coverage.md)), plus the [§3.5 system tests](3.5-automated-system-tests.md) (4 API tests and 4 Playwright browser tests on production). Point to the **DEF-003 fixed on main (#160) · production retest pending** pill. Show the [equipment race test](../../../src/server/test/equipment-request.int-spec.ts), the [room race test](../../../src/server/test/room-booking.int-spec.ts) and [fix #141](https://github.com/JuliaTrang/T09-CampusBorrow/pull/141).

> One planned case can be covered by several automated checks. The deployed build has two hundred and fifty-two API unit tests, eighty web tests and ninety-one integration tests. Two integration tests send twenty competing approvals, one for a laptop and one for overlapping room bookings. Each time, exactly one wins.
>
> One defect showed up in the catalogue. An item could still look reserved after its pickup window closed. Now the catalogue checks the deadline every time it loads. The third is a label. After the expiry job ran, the Borrower saw Cancelled instead of Expired, although the history showed the right reason. The fix is merged and we retest it after the next deploy. Trang will share what we'd change in our process.

## Retrospective and AI use

### 16. What we would test earlier · 10:20–11:00 · Trang

Show one trace from FR-03-06 to the staff queue and its concurrency test. Beside it, show the staff cancellation gap from FR-03-11.

> Waterfall gave us a clear record of what each feature should do, but gaps between screens and services showed up close to the deadline. With short iterations, we'd take one borrowing scenario through the browser, API and database in the first sprint.
>
> AI helped us compare requirements with code, but we still checked the screens ourselves. The API lets staff cancel a request for out-of-service equipment, but the staff screen has no button for it, so we marked it partial. Phuc and Minh will now show the working path.

## Key scenario demo

Accounts and expected results: [§6d](6d-key-scenario-demo.md). Before the talk, check that EQ-003 is in service with no active request, and sign in to three browser profiles (both Borrowers on the catalog, the manager on Equipment requests). Dates are tomorrow, UTC+7. Minh operates; Phuc narrates.

### 17. Two requests for EQ-003 · 11:00–12:35 · Phuc and Minh

**11:00–11:25** · Show `borrower1` in Catalogue. Point out EQ-004 and EQ-003. Open **View equipment and request** for EQ-003.

> These are the two clubs from our opening question. The first Borrower sees a microphone that's out of service, and its request button is disabled. The Dell laptop is available, so we pick that one.

**11:25–12:00** · Enter “Robotics club workshop”, pickup tomorrow at 09:00 and return tomorrow at 18:00. Click **Submit request**, confirm and wait for **Pending** in **My requests**.

> The first club needs the laptop for a workshop. Here are the proposed pickup and the return deadline. The request is Pending, so the club can't count on the laptop yet.

**12:00–12:35** · In `borrower2`, request EQ-003 for “Film club screening” with the same times. Confirm, then reload **Equipment requests** as `manager1`. Point to both request IDs.

> The second club asks for exactly the same item. The manager now sees two request IDs for one laptop. Watch both of them when we make one decision.

### 18. Follow the decision on both screens · 12:35–14:35 · Phuc and Minh

**12:35–13:05** · Select **Demo Borrower One**. Keep the 09:00 pickup, click **Approve and reserve** and confirm. Wait for the queue to refresh.

> The manager sees the purpose, service status and current occupancy. We approve the workshop request. The other request leaves the Pending queue. Let's see what the second club got.

**13:05–13:30** · Reload **My requests** for `borrower2`. Show **Rejected** and the reason.

> The second club sees “Equipment has been reserved for another request.” The manager made one decision, and the second club still gets an explanation.

**13:30–14:00** · Reload **My requests** for `borrower1`. Show **Approved**, **Pickup**, **Collect before** and **Return deadline**. Open **Catalogue** and point to **Reserved or on loan**.

> The first club has the reservation. Collect before and Return deadline both say six tomorrow evening, but they mean different things. One is the last time to collect. The other is when the laptop is due back.

**14:00–14:35** · Return to **My requests**. Click **Cancel request**, enter “Workshop moved online” and click **Confirm cancellation**. Show **Cancelled**, then **Not reserved** in Catalogue.

> The workshop moves online before anyone collects the laptop. The Borrower gives a reason and confirms. The laptop is available again. The rejected request stays closed, so the second club can send a new one. Trang, back to you.

### 19. What each club knows · 14:35–15:00 · Trang

Return to the two requests on slide 1. Reveal Approved → Cancelled for the workshop, Rejected for the screening and Not reserved for the laptop.

> Both clubs got an answer, only one held the reservation, and cancelling released the laptop. Next we'd build account administration, self-registration and staff management of resources, then test the full journey with users. Thank you. We're ready for questions.

## Rehearsal checks

- Timing: demo from 11:00, last slide at 14:35. If the network stalls, jump to the same step in the [6d demo](https://github.com/JuliaTrang/T09-CampusBorrow/releases/download/pa5-videos/CampusBorrow-6d-demo.webm) clip; if that fails too, show screenshots and call it a walkthrough. The [§4.3 recording](https://github.com/JuliaTrang/T09-CampusBorrow/releases/download/pa5-videos/CampusBorrow-4.3-working-software.mp4) is for the report only.
- Slides 9 and 15 use `8244735`; check that production still runs it. Must counts come from the [§2.2 review](2.2-feature-status.md).
- Check [§§3.1–3.3](3.1-test-execution-summary.md) and [§3.5](3.5-automated-system-tests.md) for later runs and retests. Keep the [PA4 exit criteria](../2.6-2.7-entry-exit-defects.md) in the speaker notes.
- Q&A (up to 10 minutes): Trang for planning and scope, Phuc for rules and acceptance criteria, Minh for transactions and deployment, Nhat Anh for coverage and test results.
