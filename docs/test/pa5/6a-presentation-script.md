# 6a Presentation Script

CampusBorrow · Team T09 TetraBo · [Issue #123](https://github.com/JuliaTrang/T09-CampusBorrow/issues/123) · WBS 7.1.1

**15 minutes, 17 slides, then up to 10 minutes for questions.** The running order below is a rehearsal proposal for [6b Slides](https://github.com/JuliaTrang/T09-CampusBorrow/issues/126) and [6c Speaker Allocation](https://github.com/JuliaTrang/T09-CampusBorrow/issues/125). Each member has at least two minutes of speaking time before the demo. Read the quoted lines aloud. The other lines are cues.

| Clock       | Slides | Speaker                      | Focus                                           |
| ----------- | ------ | ---------------------------- | ----------------------------------------------- |
| 00:00–02:25 | 1–4    | Trang                        | Problem, users, team, plan and risks            |
| 02:25–04:55 | 5–7    | Phuc                         | Use cases, quality targets and delivered scope  |
| 04:55–07:25 | 8–10   | Minh                         | Architecture, concurrent approvals and expiry   |
| 07:25–10:00 | 11–13  | Nhat Anh                     | Test strategy, results, automation and a defect |
| 10:00–11:00 | 14     | Trang                        | Retrospective and AI use                        |
| 11:00–14:35 | 15–16  | Phuc narrates, Minh operates | Two requests, one reservation, cancellation     |
| 14:35–15:00 | 17     | Trang                        | Outcome and next priority                       |

## Problem and project management

### 1. Who gets the laptop? · 00:00–00:30 · Trang

Show the Dell laptop, EQ-003, between two requests for tomorrow morning. Keep the outcome hidden.

> Good morning. We're Team T09. Imagine two student clubs asking to borrow the same laptop tomorrow at nine. One sends a message. The other fills out a form. Two staff members check the same spreadsheet, see an available laptop and reply yes. Who has the reservation, and what should the other club see?

### 2. CampusBorrow and its users · 00:30–01:10 · Trang

Show a Borrower, a Resource Manager and an Admin around one shared catalog.

> We designed CampusBorrow for a university unit where students and club representatives share equipment and classrooms. In our simulated setting, checking availability means piecing together three separate records.
>
> CampusBorrow brings requests and decisions into one web application. Borrowers track their own requests. Resource Managers make decisions across the unit. Admins also have operational access, and the design gives them responsibility for accounts. Today we'll follow the laptop from request to release.

### 3. How we organized the project · 01:10–01:45 · Trang

Show four names and one artifact for each. Use the [PA1 plan](../../../pa/PA1/T09-PA1.pdf) for the time and effort estimates.

> We budgeted 409.5 person-hours across eleven weeks. I coordinated milestones and reviews. Phuc traced requirements through the screens and test plan. Minh led development and deployment. Nhat Anh coordinated testing. We used the same requirement identifiers across those documents so a reviewer could follow a rule all the way to a test.

### 4. Where the plan slipped · 01:45–02:25 · Trang

Show the 13 December release-candidate target, the [15 December expiry fix](https://github.com/JuliaTrang/T09-CampusBorrow/pull/141) and the remaining work. Label the hours on slide 3 as an estimate.

> We planned to settle the release candidate by December thirteenth. On the fifteenth we were still merging a fix for equipment that looked reserved after its pickup deadline. We also had working equipment requests while room booking and physical handover were still missing.
>
> That left us with two risks. A reservation could be wrong, and our report could promise more than we could demonstrate. Phuc will show how we checked both against the requirements.

## Requirements and delivered scope

### 5. From a request to a reservation · 02:25–03:15 · Phuc

Show a use-case diagram excerpt with Borrower → UC-10 and UC-15, RM or Admin → UC-11, and RM alone → UC-12. Highlight each step in order.

> A Borrower chooses one item, gives a purpose and proposes a pickup time and a return deadline. The request starts as Pending. Another Borrower can still request that item. A second active request from the same Borrower is blocked.
>
> Either a Resource Manager or an Admin can approve one request. That decision reserves the item and rejects the competing requests. Only a Resource Manager can change the confirmed pickup. The successful Borrower can still cancel before collection. After physical handover, the design requires a recorded return.

### 6. Three requirements we can check · 03:15–04:00 · Phuc

Show the targets from [PA2 v2 §5.2](../../design/traceability/sources/PA2-v2-requirements.pdf). Label the checks NFR-03 (access), NFR-09 (concurrency) and NFR-12 (usability).

> First, a Borrower should only see their own requests. We check that rule on the server even if someone calls the API directly.
>
> Second, if twenty approvals compete for the same item, at most one may succeed. The same limit applies to overlapping room approvals.
>
> Third, at least four out of five first-time Borrowers should be able to submit a valid request within three minutes without help. That last question needs real participants. An API test alone cannot answer it.

### 7. What is ready to show? · 04:00–04:55 · Phuc

Show the [§2.2 review](https://github.com/JuliaTrang/T09-CampusBorrow/blob/856e283ddc0745196bc21d9e4c6a3e0088c83216/docs/test/pa5/2.2-feature-status.md) of `a7f0aa8`. Label the counts **Must requirements** and show the staff queue beside them.

> We reviewed ninety-three functional requirements. Of the seventy-six Must requirements, eleven were complete, twenty-six were partial and thirty-nine were unavailable in the build we reviewed.
>
> Consider two managers looking at the same Pending request. One approves it. The other tries to reject it. In this build, the server protects the first decision, but the second manager has to reload the queue to see what happened. That's why rejection counts as partial.
>
> Our demo follows the equipment workflow up to cancellation. Minh will explain how the system protects that reservation when requests arrive together.

## Design and implementation

### 8. Where the decision happens · 04:55–05:40 · Minh

Trace one approval through the [PA3 container diagram](../../design/diagrams/C4-L2_container.drawio.png). Mark the deployed services using [§4.1](4.1-deployment-environment.md).

> The browser runs our React client. Vercel serves the web app and the NestJS API. Prisma connects the API to PostgreSQL on Supabase.
>
> When a manager clicks Approve, the API checks the session and reads the current role. The controller passes the request to the equipment service. That service can check the item, save a decision and write a history event within one database transaction. Keeping these operations together simplifies recovery if any step fails.

### 9. Two managers click Approve · 05:40–06:35 · Minh

Show two approval attempts approaching the same resource row. Animate the second reader waiting, then show the committed states. Use [ADR-004](../../design/adr/ADR-004-database-concurrency-control.md).

> Suppose two managers have different requests open for our laptop. Each screen shows Pending. The first transaction locks the laptop's database row. The other transaction waits for that same row, even though the managers selected different requests.
>
> The first transaction checks availability again, reserves the laptop and rejects its competing requests together. When the second transaction resumes, it reads the updated request and returns a conflict. A unique database index also limits the item to one active reservation or loan. We can test that rule by starting several approvals at once.

### 10. When does the hold end? · 06:35–07:25 · Minh

Show pickup at 09:00, return at 18:00 the same day and pickup plus 24 hours at 09:00 the next day. Circle the earlier cutoff. Use [ADR-005](../../design/adr/ADR-005-time-and-pickup-expiry.md).

> With pickup at nine tomorrow morning, the usual twenty-four-hour window ends at nine the following morning. But the laptop is due back at six tomorrow evening. The earlier time wins. At six, an uncollected reservation expires.
>
> The server checks the deadline when someone acts on the reservation. A scheduled job also sweeps expired records every minute. The catalog has to show the correct availability even in the short gap before that job runs. Nhat Anh will show how we tested these boundaries.

## Testing and evidence

### 11. How we chose the tests · 07:25–08:10 · Nhat Anh

Show the confirmed pickup boundary (TC-49), the expiry cutoff (TC-69) and one Pending to Approved transition from [PA4 §4.1](../4.1-test-case-list.md). Keep the times in UTC+7.

> We linked the requirements to a plan of one hundred and fifty-five cases. Decision tables helped us combine conditions such as role, request state and item availability. State diagrams helped us check which transitions were legal.
>
> For time boundaries, a small change in the input can reverse the outcome. A confirmed pickup just before the return deadline can be valid. At the return deadline it must fail. We also check what happens when a Borrower cancels exactly at expiry. The system records a single automatic expiry event.

### 12. What the test run tells us · 08:10–09:05 · Nhat Anh

Label the figures **Provisional**. Of the 38 passes in the [13 December draft](https://github.com/JuliaTrang/T09-CampusBorrow/blob/1ddd152b7dd993e3f543ac36904fcce217b74a10/docs/test/pa5/3.2-test-case-results.md) for `21be843`, [two need more evidence](https://github.com/JuliaTrang/T09-CampusBorrow/pull/140#pullrequestreview-6349545887). Show 36 provisional passes (34 Must, 2 Should), 2 under review (TC-01 and TC-54) and 117 unexecuted.

> We have thirty-six provisional passes. Two more cases need evidence. For sign-in, we need to check for exposed passwords and confirm that all three sessions ended. For rejection, we need to test reasons of one and five hundred characters, verify who rejected the request and when, and confirm that no reservation was created.
>
> A hundred and seventeen cases were still unexecuted, including every system and acceptance case. We have to run every Must-have case and pass at least ninety percent of them. We still have work to do, including repeated concurrency trials for equipment and rooms.

### 13. Automation and a defect we found · 09:05–10:00 · Nhat Anh

Show the [§3.4 automated checks](3.4-unit-tests-coverage.md) on `1bf745f` (107 API unit, 26 web unit, 48 integration). Highlight `EquipmentRequestService` coverage (100% statements, 96.85% branches), then show the [equipment race test](../../../src/server/test/equipment-request.int-spec.ts) and [fix #141](https://github.com/JuliaTrang/T09-CampusBorrow/pull/141).

> Our December fifteenth results include one hundred and seven API unit tests, twenty-six web unit tests and forty-eight integration tests. One integration test sent twenty competing approvals. One succeeded, nineteen returned conflicts, and the database held exactly one approved request.
>
> The pipeline also checks formatting, lint, types and the build. We still found a catalog defect. An expired reservation could look occupied until the sweep ran. We changed the read logic to check the deadline immediately. This is a good example of why we also need to examine what users see. Trang will share what we'd change in our process.

## Retrospective and AI use

### 14. What we would test earlier · 10:00–11:00 · Trang

Show one trace from FR-03-06 to the staff queue and its concurrency test. Beside it, show the staff cancellation gap from FR-03-11.

> Our Waterfall milestones gave us a useful record of what each feature was supposed to do. The cost of waiting until integration was that gaps between screens and services surfaced close to the deadline. With shorter iterations, we'd take one borrowing scenario through the browser, API and database in the first sprint. We'd ask a Borrower and a manager to try it before expanding the scope.
>
> AI helped us compare requirements with code. We still had to check the screens. For example, the API supports staff cancellation for equipment taken out of service, but the staff screen has no cancellation button. We recorded that as partial. Phuc and Minh will now show the working path.

## Key scenario demo

Use [§6d](6d-key-scenario-demo.md) for the accounts and expected results. Before the talk, check that EQ-003 is in service with no active request. Sign in to three separate browser profiles. Keep the two Borrowers on the catalog and the manager on Equipment requests. Use tomorrow's date in UTC+7. Minh controls the three sessions while Phuc narrates what appears.

### 15. Two requests for EQ-003 · 11:00–12:35 · Phuc and Minh

**11:00–11:25** · Show `borrower1` in Catalogue. Point out EQ-004 and EQ-003. Open **View equipment and request** for EQ-003.

> Here are the two clubs from our opening question. The first Borrower can see a microphone that's out of service, and the request button is disabled. The Dell laptop is available, so we'll choose that instead.

**11:25–12:00** · Enter “Robotics club workshop”, pickup tomorrow at 09:00 and return tomorrow at 18:00. Click **Submit request**, confirm and wait for **Pending** in **My requests**.

> The first club needs the laptop for a workshop. We can see the proposed pickup and return deadline. The request is Pending. The club still needs approval before it can count on having the laptop.

**12:00–12:35** · In `borrower2`, request EQ-003 for “Film club screening” with the same times. Confirm, then reload **Equipment requests** as `manager1`. Point to both request IDs.

> The second club can ask for exactly the same item. The manager now sees two different request IDs for one laptop. Watch what happens to both when we make just one decision.

### 16. Follow the decision on both screens · 12:35–14:35 · Phuc and Minh

**12:35–13:05** · Select **Demo Borrower One**. Keep the 09:00 pickup, click **Approve and reserve** and confirm. Wait for the queue to refresh.

> The manager sees the purpose, service status and current occupancy. We'll approve the workshop request. The other request leaves the Pending queue. Let's check what the second club actually received.

**13:05–13:30** · Reload **My requests** for `borrower2`. Show **Rejected** and the reason.

> The second club sees “Equipment has been reserved for another request.” The manager only made one decision, and the second club has an explanation.

**13:30–14:00** · Reload **My requests** for `borrower1`. Show **Approved**, **Pickup**, **Collect before** and **Return deadline**. Open **Catalogue** and point to **Reserved or on loan**.

> The first club now has the reservation. Collect before and Return deadline both show six tomorrow evening. They answer different questions. One limits collection. The other tells the club when the laptop is due back.

**14:00–14:35** · Return to **My requests**. Click **Cancel request**, enter “Workshop moved online” and click **Confirm cancellation**. Show **Cancelled**, then **Not reserved** in Catalogue.

> The workshop moves online before anyone collects the laptop. The Borrower gives a reason and confirms cancellation. The item is available again. The earlier rejection stays closed, so the second club can submit a fresh request. Trang, back to you.

### 17. What each club knows · 14:35–15:00 · Trang

Return to the two requests on slide 1. Reveal Approved → Cancelled for the workshop, Rejected for the screening and Not reserved for the laptop.

> Both clubs got an answer, only one club held the reservation, and cancellation released the laptop. Our next priority is to extend that same accountability through physical handover and return, then test the full journey with users. Thank you. We're ready for questions.

## Rehearsal checks

- **Timing.** Start the demo at 11:00 and return to the final slide at 14:35. If the network stalls, switch to the matching step in the prepared [6d demo](https://github.com/JuliaTrang/T09-CampusBorrow/issues/127) clip. If the clip is unavailable, use captured screens and identify them as a walkthrough. Keep the separate [§4.3 recording](https://github.com/JuliaTrang/T09-CampusBorrow/issues/128) for the report.
- **Release build.** If the [staff queue fix](https://github.com/JuliaTrang/T09-CampusBorrow/pull/145) ships, check the 409 response on screen, refresh the example and Must counts on slide 7 from [§2.2](https://github.com/JuliaTrang/T09-CampusBorrow/pull/143) and check the web test count on slide 13 against [§3.4](3.4-unit-tests-coverage.md).
- **QA results.** Before presenting, replace the provisional breakdown on slide 12 with the [reviewed §3.1–3.3 results](https://github.com/JuliaTrang/T09-CampusBorrow/pull/140). Check the evidence for TC-01 and TC-54, the build, the execution totals and the defect list. Check [§3.5](https://github.com/JuliaTrang/T09-CampusBorrow/issues/121) for browser automation results. Keep the [PA4 exit criteria](../2.6-2.7-entry-exit-defects.md) in the speaker notes.
- **Q&A, up to 10 minutes.** Suggested leads are Trang for planning and scope, Phuc for rules and acceptance criteria, Minh for transactions and deployment, and Nhat Anh for coverage and test results.
