# 6d Key Scenario Demo

Issue [#127](https://github.com/JuliaTrang/T09-CampusBorrow/issues/127). This video does not replace the 4.3 video.

**Video:** [CampusBorrow-6d-demo.webm](https://github.com/JuliaTrang/T09-CampusBorrow/releases/download/pa5-videos/CampusBorrow-6d-demo.webm) (4:30, WebM, attached to the [pa5-videos](https://github.com/JuliaTrang/T09-CampusBorrow/releases/tag/pa5-videos) pre-release because the docs check does not allow video files in `docs/`), recorded on production on 16/12/2026 with the UI of `main` at `e685959`.

## Scenario

**Two Borrowers request the same equipment; the Resource Manager approves one request.** The approval reserves the item and rejects the other Pending request in the same transaction (FR-03-06). The approved Borrower then sees the Collect before time and cancels the reservation before handover.

- **Environment:** production, <https://campusborrow-web.vercel.app>. All times are shown in UTC+7.
- **Accounts:** `borrower1`, `borrower2` (Borrower) and `manager1` (Resource Manager). The passwords are in `T09-PA5-test-accounts.txt` of the Moodle submission ([4.1](4.1-deployment-environment.md#test-accounts)), never in the repository.
- **Data:** EQ-001 to EQ-003 in service and EQ-004 Out of service (“Broken cable”), all in Store A.

## Preparing the data

Run once against the production database, with the production values in `src/server/.env` and the demo password in `DEMO_PASSWORD`:

```bash
npm run seed:demo -w src/server
```

The script skips accounts and items that already exist. Before recording, check that EQ-003 has no Pending or Approved request: otherwise use another in-service item.

## Steps and expected outcomes

Use a pickup time tomorrow at 09:00 and a return deadline tomorrow at 18:00.

| #   | Account     | Action                                                                                                                    | Expected outcome                                                                                                                                        |
| --- | ----------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `borrower1` | Sign in. Open Catalogue.                                                                                                  | EQ-001 to EQ-004 are listed. EQ-004 shows Out of service and cannot be requested.                                                                       |
| 2   | `borrower1` | Open EQ-003, enter the purpose, pickup and return deadline, press **Submit request**, confirm.                            | “Request submitted”. My requests shows the request as Pending with its pickup and return deadline. The Collect before time appears only after approval. |
| 3   | `borrower2` | Sign in in a second browser. Request EQ-003 for the same times.                                                           | “Request submitted”; the request is Pending. Both Pending requests may exist at the same time.                                                          |
| 4   | `manager1`  | Sign in. Open Equipment requests.                                                                                         | The queue shows both Pending requests for EQ-003.                                                                                                       |
| 5   | `manager1`  | Select the request of Demo Borrower One (`borrower1`), keep the confirmed pickup, press **Approve and reserve**, confirm. | The request becomes Approved. The `borrower2` request leaves the Pending queue.                                                                         |
| 6   | `borrower2` | Reload My requests.                                                                                                       | The request is Rejected with the reason “Equipment has been reserved for another request”.                                                              |
| 7   | `borrower1` | Reload My requests.                                                                                                       | The request is Approved and shows Pickup, Collect before and Return deadline. Catalogue shows EQ-003 as Reserved or on loan.                            |
| 8   | `borrower1` | Press **Cancel request**, enter a reason, press **Confirm cancellation**.                                                 | “Request cancelled”; the status is Cancelled. EQ-003 is Not reserved again in the Catalogue.                                                            |

## Checks before recording

- `https://campusborrow-web.vercel.app/api/health` returns `{"status":"ok"}`.
- All three demo accounts can sign in.
- After each action, wait until the list has reloaded (about 2 – 3 seconds on production) before moving on.
- The browser window is 1366 × 768 or larger, so each screen fits without scrolling.
